const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const Analysis = require("../models/silenceAnalysis");
const Project = require("../controllers/project");
const { requireProjectVersion } = require("../middleware/projectVersion");
const { checkSharePermission, requireEditPermission } = require("../middleware/shareAuth");
const { requireAccount, updateSilenceQuota } = require("../utils/quota");
const rabbitMq = require("../utils/rabbit_mq");
const { makeToolsFingerprint } = require("../utils/cacheKey");
const { isVideoMedia, unsupportedVideoTools } = require("../utils/video");
const videoSource = require("../utils/videoSource");
const { normalizeOptions, analysisPrefix, matchesTimeline } = require("../utils/review");

const route = "/:user/:project/silence-analysis";
const timeout = Math.min(3600, Math.max(1, Number(process.env.SILENCE_TIMEOUT_SECONDS) || 900)) * 1000;

async function settle(analysis) {
  if (!analysis || analysis.status === "pending") return;
  if (!analysis.cleaned) {
    await fs.rm(analysis.directory, { recursive: true, force: true });
    await Analysis.updateOne({ _id: analysis.id }, { cleaned: true });
  }
  if (analysis.quotaSettled) return;
  // The intent survives a restart and an ambiguous HTTP response. Ready is
  // visible only after users has acknowledged the idempotent completion.
  if (analysis.status === "finishing") {
    try {
      await updateSilenceQuota(analysis, "complete");
      await Analysis.updateOne({ _id: analysis.id, status: "finishing" },
        { status: "ready", quotaSettled: true });
      return;
    } catch (error) {
      if (error.response?.status !== 409) throw error;
      await Analysis.updateOne({ _id: analysis.id, status: "finishing" },
        { status: "failed", error: "Analysis reservation expired" });
    }
  }
  await updateSilenceQuota(analysis, "release");
  await Analysis.updateOne({ _id: analysis.id, status: { $in: ["failed", "cancelled"] } },
    { quotaSettled: true });
}

async function stop(id, error, status = "failed") {
  const change = await Analysis.findOneAndUpdate({ _id: id, status: "pending" },
    { status, error }, { new: true });
  if (change) await settle(change);
  return change;
}

async function receiveAnalysis(message) {
  const id = message.correlationId;
  const result = message.output;
  const valid = message.status === "success" && result?.type === "silence_analysis"
    && Array.isArray(result.cuts) && Number.isSafeInteger(result.durationMs) && result.durationMs > 0;
  const change = valid ? { status: "finishing", result, metrics: message.metadata } :
    { status: "failed", error: message.error?.msg || "Silence analysis failed" };
  const accepted = await Analysis.findOneAndUpdate(
    { _id: id, status: "pending", deadline: { $gt: new Date() } }, change, { new: true });
  if (accepted) await settle(accepted);
  else await stop(id, "Silence analysis expired");
}

async function reconcileAnalyses() {
  const outstanding = await Analysis.find({ $or: [
    { status: "pending", deadline: { $lte: new Date() } },
    { quotaSettled: false, status: { $in: ["finishing", "failed", "cancelled"] } },
  ] }).select("-result").limit(100);
  for (const analysis of outstanding) {
    try {
      if (analysis.status === "pending") await stop(analysis.id, "Silence analysis expired");
      else await settle(analysis);
    } catch (error) {
      console.error("Analysis reconciliation will retry", analysis.id, error.code);
    }
  }
}

function state(analysis) {
  const { id, status, result, error, options, metrics } = analysis;
  return { id, status: status === "finishing" ? "pending" : status, options, error,
    ...(status === "ready" ? { result, metrics } : {}) };
}

async function start(req, res) {
  const { user: owner, project: projectId } = req.params;
  const project = req.projectDoc;
  const { _id: caller, type } = req.account;
  const operation = req.get("X-Op-Id") || randomUUID();
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(operation)) return res.sendStatus(422);
  const id = "silence-analysis-" + operation;
  let directory;
  let created;
  try {
    const options = normalizeOptions(req.body.options);
    const video = req.body.video;
    const existing = await Analysis.findById(id);
    if (existing) {
      if (existing.caller !== caller || existing.owner !== owner || existing.project !== projectId
          || existing.video !== video || existing.requestVersion !== req.expectedVersion
          || !isDeepStrictEqual(existing.options, options)) return res.sendStatus(409);
      return res.status(202).json(state(existing));
    }
    if (project.version !== req.expectedVersion) return res.sendStatus(409);
    const source = project.imgs.find(item => String(item._id) === video && isVideoMedia(item));
    if (!source) return res.status(422).json({ message: "Select a video in this project" });
    const tools = analysisPrefix(project, video);
    if (unsupportedVideoTools({ tools }).length) return res.sendStatus(422);
    const root = path.join(path.dirname(path.dirname(source.og_uri)), "analysis");
    await fs.mkdir(root, { recursive: true });
    directory = await fs.mkdtemp(path.join(root, "silence-"));
    const input = path.join(directory, "source" + path.extname(source.og_uri));
    const meta = await videoSource.downloadSource(owner, projectId, source, input, type);
    if (!meta.audio_codec) throw Object.assign(new Error("Silence analysis requires an audio track"), { status: 422 });
    created = await Analysis.create({
      _id: id, owner, caller, directory, project: projectId, video, options,
      sourceKey: source.og_img_key, sourceHash: source.og_sha256,
      prefix: makeToolsFingerprint(tools), requestVersion: req.expectedVersion, status: "pending",
      deadline: new Date(Date.now() + timeout), quotaSettled: false, cleaned: false,
      quotaDay: type === "free" ? new Date().toISOString().slice(0, 10) : undefined,
    });
    await updateSilenceQuota(created, "reserve");
    const fresh = await Project.getOne(owner, projectId);
    if (!fresh || fresh.version !== req.expectedVersion || !matchesTimeline(fresh, created)) {
      throw Object.assign(new Error("The project changed. Reload and try again."), { status: 409 });
    }
    await rabbitMq.sendConfirmedMessage({
      messageId: id, timestamp: new Date().toISOString(), procedure: "video",
      parameters: { inputImageURI: input, mode: "silence_analysis", tools, options,
        progress: { user: caller, projectId, imgId: video }, deadlineMs: created.deadline.getTime() },
    }, "video_queue");
    return res.status(202).json(state(created));
  } catch (error) {
    if (created) {
      await stop(id, "Could not start silence analysis").catch(() =>
        console.error("Pending analysis settlement", id));
    } else if (directory) {
      await fs.rm(directory, { recursive: true, force: true });
    }
    if (error.code === 11000) return start(req, res);
    if (error.status === 422 || error.status === 409) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.response?.status === 403) {
      return res.status(403).json({ message: "Daily limit of 15 silence analyses reached" });
    }
    console.error("Analysis unavailable", id, error.code);
    return res.status(503).json({ message: "Could not start silence analysis" });
  }
}

async function inspect(req, res) {
  const { user: owner, project: projectId, analysis: id } = req.params;
  const project = await Project.getOne(owner, projectId);
  if (!project) return res.sendStatus(404);
  const saved = project.tools.some(t => t.procedure === "remove_silence" && t.params.analysisId === id);
  const filter = { _id: id, owner, project: projectId };
  if (!saved || req.method === "DELETE") filter.caller = req.account._id;
  let analysis = await Analysis.findOne(filter);
  if (!analysis) return res.sendStatus(404);
  if (req.method === "DELETE") {
    await stop(id, "Analysis cancelled", "cancelled");
    analysis = await Analysis.findById(id);
  } else if (analysis.status === "pending" && analysis.deadline <= new Date()) {
    await stop(id, "Silence analysis expired");
    analysis = await Analysis.findById(id);
  }
  if (analysis.status === "ready" && !matchesTimeline(project, analysis)) {
    return res.status(409).json({ message: "The video timeline changed. Analyze its pauses again." });
  }
  return res.json(state(analysis));
}

function installAnalysis(router) {
  const account = [checkSharePermission, requireEditPermission, requireAccount,
    (req, res, next) => ["free", "premium"].includes(req.account.type) ? next() : res.sendStatus(403)];
  const handle = fn => (req, res) => fn(req, res).catch(error => {
    console.error("Silence analysis failed", error.code);
    res.sendStatus(503);
  });
  router.post(route, ...account, requireProjectVersion, handle(start));
  router.get(route + "/:analysis", ...account, handle(inspect));
  router.delete(route + "/:analysis", ...account, handle(inspect));
}

module.exports = { installAnalysis, start, inspect, receiveAnalysis, reconcileAnalyses };
