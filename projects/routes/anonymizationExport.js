const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const FormData = require("form-data");
const mime = require("mime-types");
const Batch = require("../models/anonymizationBatch");
const Run = require("../models/anonymizationRun");
const Project = require("../controllers/project");
const {
  exportPlan,
  requireConfirmation,
  problem,
  validAnonymizationOutcome,
} = require("../utils/anonymizationExport");
const { downloadSource } = require("../utils/videoSource");
const { sendConfirmedMessage } = require("../utils/rabbit_mq");
const { updateRunQuota } = require("../utils/quota");
const { post_image, delete_image } = require("../utils/imageStorage");
const { frameFiles } = require("../utils/frameResults");
const { modelHashes, modelsApproved } = require("../utils/anonymizationApproval");

const { reviewMasks } = require("../utils/manualReview");
const { probeVideoFile } = require("../utils/video");
const prefix = "anonymization-export-";
const root = path.resolve(__dirname, "../images/.anonymization-exports");
const running = ["validated", "reserved", "queued", "processing", "uploading", "review"];
const finished = ["succeeded", "no-targets", "failed", "cancelled", "expired"];
const timeoutMs =
  Math.max(60, Math.min(3600, Number(process.env.ANONYMIZATION_EXPORT_TIMEOUT_SECONDS) || 900)) * 1000;
const exportEnabled = () => modelsApproved() && process.env.ANONYMIZATION_EXPORT_ENABLED === "1";

function directory(run) {
  return path.join(root, run.runId);
}
function inputFile(run) {
  return path.join(directory(run), "source" + run.metadata.extension);
}
function outputFile(run) {
  return path.join(directory(run), run.video ? "out.mp4" : "effect-" + run.step + run.metadata.extension);
}
function quotaBatch(batch) {
  return { caller: String(batch.caller), day: batch.day, id: batch.id };
}
function runScope(project, account) {
  return { owner: project.user_id, project: project._id, caller: account._id };
}

async function state(batch) {
  const runs = await Run.find({ batchId: batch.id }).sort({ _id: 1 }).lean();
  return {
    id: batch.id,
    requestId: batch.requestId,
    deadline: batch.deadline,
    status: batch.status,
    done: runs.length > 0 && runs.every((run) => finished.includes(run.status)),
    results: runs.map((run) => ({
      sourceId: run.sourceId,
      status: run.status,
      progress: run.progress,
      warningSentAt: run.warningSentAt,
      error: run.error,
      outcome: run.metadata?.outcome,
      counts: run.metadata?.counts,
      ...(run.status === "review"
        ? { revision: run.metadata.revision, masks: run.metadata.masks, duration: run.metadata.duration }
        : {}),
      outputAvailable: Boolean(run.outputReference),
    })),
  };
}

async function inspect(project, account, requestId) {
  const batch = await Batch.findOne({ ...runScope(project, account), requestId });
  if (!batch) throw problem(404, "Anonymization export not found");
  // Workers can go silent mid-stage. A status poll can record the same
  // one-time warning even when no new progress message arrives.
  const now = new Date();
  await Run.updateMany({
    batchId: batch.id,
    status: "processing",
    deadline: { $gt: now },
    startedAt: { $lte: new Date(+now - 60_000) },
    stageFinishedAt: null,
    warningSentAt: null,
  }, { warningSentAt: now });
  return state(batch);
}

async function publishJob(run, sourceFile) {
  const messageId = prefix + run.runId + "-" + run.step;
  const queued = await Run.findOneAndUpdate(
    {
      _id: run.id,
      step: run.step,
      deadline: { $gt: new Date() },
      status: run.step === 0 ? "reserved" : "processing",
    },
    { status: "queued", messageId },
    { new: true },
  );
  if (!queued) return;
  const tool = run.tools[run.step];
  await sendConfirmedMessage(
    {
      messageId,
      timestamp: new Date().toISOString(),
      procedure: run.video ? "video" : tool.procedure,
      parameters: {
        inputImageURI: sourceFile,
        outputImageURI: outputFile(run),
        ...(run.video
          ? {
              mode: "render",
              tools: run.tools.filter((t) => t.procedure !== "extract_frames"),
              deadlineMs: +run.deadline,
              progress: {
                user: String(run.caller),
                projectId: String(run.project),
                imgId: String(run.sourceId),
              },
            }
          : tool.params),
      },
    },
    run.video ? "video_queue" : tool.procedure === "resize" ? "resize_queue" : tool.procedure + "_queue",
  );
}

async function start(project, account, requestId, confirmation, validateTools) {
  if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/i.test(requestId))
    throw problem(422, "Invalid export request ID");
  const scope = runScope(project, account);
  const existing = await Batch.findOne({ ...scope, requestId });
  if (existing) {
    if (existing.confirmation !== confirmation)
      throw problem(409, "This export request already has a confirmation");
    return state(existing);
  }
  const plan = exportPlan(project, account.type);
  requireConfirmation(plan, confirmation);
  if (!exportEnabled())
    throw problem(503, "Video anonymization export is unavailable until models pass evaluation");
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const deadline = new Date(+now + timeoutMs);
  let batch;
  try {
    await Batch.init();
    batch = await Batch.create({
      ...scope,
      _id: "anon-batch-" + randomUUID(),
      requestId,
      confirmation,
      day,
      deadline,
      units: plan.units,
    });
  } catch (error) {
    if (error.code === 11000) return start(project, account, requestId, confirmation, validateTools);
    throw error;
  }
  let reserving = false;
  try {
    for (const item of plan.items) {
      const extension = path.extname(item.source.og_uri);
      if (!/^\.[a-z0-9]{1,8}$/i.test(extension)) throw problem(422, "Unsupported input file");
      const classes = item.tools.find((tool) => tool.procedure === "anonymize_video")?.params?.classes;
      const expectedModels = item.video ? modelHashes(classes) : null;
      if (item.video && !expectedModels) throw problem(503, "Anonymization model approval is unavailable");
      const run = await Run.create({
        ...scope,
        runId: randomUUID(),
        batchId: batch.id,
        mode: "render",
        deadline,
        sourceId: item.sourceId,
        ...item.snapshot,
        projectVersion: project.version,
        baselineToken: project.committedToken || 0,
        tools: item.tools,
        cost: item.cost,
        video: item.video,
        metadata: { extension, expectedModels },
      });
      await fs.promises.mkdir(directory(run), { recursive: true });
      await downloadSource(String(run.owner), String(run.project), item.source, inputFile(run), account.type);
    }
    const current = await Project.getOne(project.user_id, project._id);
    if (!current) throw problem(409, "The project changed. Review and confirm again.");
    requireConfirmation(exportPlan(current, account.type), confirmation);
    if (validateTools) {
      const error = await validateTools(current, current.tools);
      if (error) throw problem(422, error);
    }
    const next = await Batch.updateOne(
      { _id: batch.id, status: "preparing", deadline: { $gt: new Date() } },
      { status: "reserving" },
    );
    if (!next.modifiedCount) throw problem(409, "Export was cancelled or expired");
    reserving = true;
    await updateRunQuota(quotaBatch(batch), "reserve", { units: batch.units, deadline });
    // Cancellation may have occurred while the users service was handling reserve.
    const reserved = await Batch.updateOne({ _id: batch.id, status: "reserving" }, { status: "reserved" });
    if (!reserved.modifiedCount) throw problem(409, "Export was cancelled");
    await Run.updateMany(
      { batchId: batch.id, status: "validated" },
      { status: "reserved", quotaReservation: batch.id },
    );
    const runs = await Run.find({ batchId: batch.id, status: "reserved" });
    for (const run of runs) {
      try {
        await publishJob(run, inputFile(run));
      } catch (_) {
        await fail(run, "failed", "Could not dispatch result");
      }
    }
    return state(await Batch.findById(batch.id));
  } catch (error) {
    // Definite quota rejections never created a reservation. Unknown outcomes
    // are settled by retrying the same reservation identity after its deadline.
    const definite = !reserving || [403, 422].includes(error.response?.status);
    await Batch.updateOne(
      { _id: batch.id, status: { $ne: "cancelled" } },
      { status: definite ? "failed" : "reserving" },
    );
    if (definite) await failBatch(batch, "failed", "Could not start export", true);
    if (error.response?.status === 403) throw problem(403, "No more daily operations available");
    throw error;
  }
}

async function clean(run) {
  await fs.promises.rm(directory(run), { recursive: true, force: true });
  await Run.updateOne({ _id: run.id }, { cleanupState: "complete" });
}

async function settle(run, batch) {
  if (!run || run.status !== "settling") return;
  const used = run.finalCost;
  if (run.cost && run.quotaReservation) {
    try {
      await updateRunQuota(quotaBatch(batch), "settle", { source: String(run.sourceId), used });
    } catch (error) {
      if (!(used > 0 && error.response?.status === 409 && Date.now() >= +run.deadline)) throw error;
      // Try releasing before discarding the output. If a positive settlement
      // actually went through, its replay above succeeds instead.
      await updateRunQuota(quotaBatch(batch), "settle", { source: String(run.sourceId), used: 0 });
      await removeArtifacts(run, run.artifacts);
      await Run.updateOne(
        { _id: run.id, status: "settling" },
        { status: "expired", error: "Export expired", quotaSettled: true, artifacts: [] },
      );
      await clean(run);
      return;
    }
  }
  const publish = ["succeeded", "no-targets"].includes(run.terminalStatus);
  if (!publish) await removeArtifacts(run, run.artifacts);
  await Run.updateOne(
    { _id: run.id, status: "settling" },
    {
      status: run.terminalStatus,
      quotaSettled: true,
      ...(publish
        ? { progress: 100, outputReference: run.artifacts[0]?.img_key || null }
        : { artifacts: [] }),
    },
  );
  await clean(run);
}

async function fail(run, status, message, skipQuota = false) {
  const changed = await Run.findOneAndUpdate(
    { _id: run.id, status: { $in: running } },
    {
      status: "settling",
      terminalStatus: status,
      finalCost: 0,
      error: message,
      ...(skipQuota ? { quotaReservation: null } : {}),
    },
    { new: true },
  );
  if (changed) await settle(changed, await Batch.findById(changed.batchId));
}

async function failBatch(batch, status, message, skipQuota = false) {
  const runs = await Run.find({ batchId: batch.id, status: { $in: running } });
  const outcomes = await Promise.allSettled(runs.map((run) => fail(run, status, message, skipQuota)));
  const failure = outcomes.find((item) => item.status === "rejected");
  if (failure) throw failure.reason;
}

async function cancel(project, account, requestId) {
  const before = await Batch.findOne({ ...runScope(project, account), requestId });
  if (!before) throw problem(404, "Anonymization export not found");
  const batch = await Batch.findOneAndUpdate(
    {
      ...runScope(project, account),
      requestId,
      status: { $in: ["preparing", "reserving", "reserved"] },
    },
    { status: "cancelled" },
    { new: true },
  );
  if (!batch) return inspect(project, account, requestId);
  // A reserve may be in flight, or may have committed just before cancellation.
  // Leave unpaid rows for reconciliation. Reserved rows can release immediately.
  if (before.status === "reserved") {
    await Run.updateMany(
      { batchId: batch.id, status: { $in: running }, cost: { $gt: 0 } },
      { quotaReservation: batch.id },
    );
  }
  for (const run of await Run.find({
    batchId: batch.id,
    $or: [{ quotaReservation: batch.id }, { cost: 0 }],
  })) {
    await fail(run, "cancelled", "Export cancelled");
  }
  return state(batch);
}

async function checkedArtifact(run, filename) {
  if (typeof filename !== "string") throw new Error("Missing export artifact");
  const file = await fs.promises.realpath(path.resolve(__dirname, "..", filename));
  if (!file.startsWith(directory(run) + path.sep) || !(await fs.promises.stat(file)).isFile()) {
    throw new Error("Invalid export artifact");
  }
  return file;
}

async function upload(run, file, name, type) {
  const form = new FormData();
  form.append("file", fs.createReadStream(file), {
    filename: run.runId + "-" + name,
    contentType: mime.lookup(name),
  });
  const reply = await post_image(run.owner, run.project, "out", form);
  return { img_key: reply.data.data.imageKey.split("/").pop(), file_name: name, type };
}

async function removeArtifacts(run, artifacts) {
  for (const item of artifacts || []) {
    try {
      await delete_image(run.owner, run.project, "out", item.img_key);
    } catch (error) {
      if (error.response?.status !== 404) throw error;
    }
  }
}

async function receive(message) {
  const id =
    typeof message.correlationId === "string" && message.correlationId.startsWith(prefix)
      ? message.correlationId
      : message.messageId;
  if (message.status === "progress") {
    const now = new Date();
    const filter = { messageId: id, status: { $in: ["queued", "processing"] }, deadline: { $gt: now } };
    const progress = message.percent;
    if (message.anonymizationStage === "started") {
      await Run.updateOne({ ...filter, startedAt: null }, { status: "processing", startedAt: now });
    }
    if (message.anonymizationStage === "finished") {
      await Run.updateOne({ ...filter, stageFinishedAt: null }, { stageFinishedAt: now });
    }
    if (Number.isFinite(progress) && progress >= 0 && progress <= 100) {
      await Run.updateOne(filter, { $max: { progress }, $set: { status: "processing" } });
    }
    await Run.updateOne(
      {
        ...filter,
        startedAt: { $lte: new Date(+now - 60_000) },
        $or: [{ stageFinishedAt: null }, { stageFinishedAt: now }],
        warningSentAt: null,
      },
      { warningSentAt: now },
    );
    return;
  }
  const run = await Run.findOneAndUpdate(
    {
      messageId: id,
      status: { $in: ["queued", "processing"] },
      deadline: { $gt: new Date() },
    },
    { status: "uploading" },
    { new: true },
  );
  if (!run) {
    const late = await Run.findOne({ messageId: id, status: { $in: ["failed", "cancelled", "expired"] } });
    if (late) await clean(late);
    return;
  }
  const batch = await Batch.findById(run.batchId);
  const action = run.metadata?.action;
  const report = action ? run.metadata.report : message.metadata?.anonymization;
  const outcome = report?.outcome;
  const classes = run.tools.find((tool) => tool.procedure === "anonymize_video")?.params?.classes;
  if (
    batch?.status !== "reserved" ||
    message.status !== "success" ||
    (run.video &&
      (!run.metadata?.expectedModels ||
        !validAnonymizationOutcome(report, classes, run.metadata.expectedModels)))
  ) {
    const terminal =
      batch?.status === "cancelled" ? "cancelled" : outcome === "expired" ? "expired" : "failed";
    return fail(run, terminal, "Anonymization result could not be completed");
  }
  const project = await Project.getOne(run.owner, run.project);
  if (
    !project ||
    (project.committedToken || 0) !== run.baselineToken ||
    !project.imgs.some((image) => String(image._id) === String(run.sourceId))
  ) {
    return fail(run, "cancelled", "The project or its media is no longer available for this export");
  }
  if (run.video && action !== "extract") {
    try {
      if (message.output?.type !== "video") throw new Error("Missing video");
      const file = await checkedArtifact(run, message.output.imageURI);
      const info = await probeVideoFile(file, true);
      if (info.video_codec !== "h264" || !Number.isFinite(info.duration) || info.duration <= 0)
        throw new Error("Invalid draft");
      const old = run.metadata.draft;
      const updated = await Run.updateOne(
        { _id: run.id, status: "uploading", deadline: { $gt: new Date() } },
        {
          $set: {
            status: "review",
            progress: 100,
            "metadata.report": report,
            "metadata.outcome": report.outcome,
            "metadata.counts": report.counts,
            "metadata.duration": info.duration,
            "metadata.draft": file,
            "metadata.base": run.metadata.base || file,
            "metadata.masks": run.metadata.masks || [],
            "metadata.revision": randomUUID(),
            "metadata.action": null,
          },
        },
      );
      if (updated.modifiedCount && old && old !== run.metadata.base && old !== file)
        await fs.promises.unlink(old).catch(() => {});
      return;
    } catch {
      return fail(run, "failed", "Could not prepare the private review");
    }
  }
  if (action === "extract" && message.output?.type !== "frames")
    return fail(run, "failed", "Could not extract reviewed frames");
  return publish(run, batch, message);
}

async function reviewRun(project, account, requestId, sourceId, revision) {
  if (!/^[a-f0-9]{24}$/i.test(sourceId) || typeof revision !== "string")
    throw problem(400, "Invalid review identity");
  const batch = await Batch.findOne({ ...runScope(project, account), requestId, status: "reserved" });
  if (!batch) throw problem(404, "Review unavailable");
  const run = await Run.findOne({
    batchId: batch.id,
    sourceId,
    status: "review",
    "metadata.revision": revision,
    deadline: { $gt: new Date() },
  });
  if (!run) throw problem(409, "This review changed or expired");
  if (
    !project.imgs.some((item) => String(item._id) === sourceId) ||
    (project.committedToken || 0) !== run.baselineToken
  )
    throw problem(409, "Project results changed");
  return { run, batch };
}

async function draft(project, account, requestId, sourceId, revision) {
  const { run } = await reviewRun(project, account, requestId, sourceId, revision);
  return checkedArtifact(run, run.metadata.draft);
}

async function decide(project, account, requestId, sourceId, body) {
  const { action, revision } = body || {};
  const { run, batch } = await reviewRun(project, account, requestId, sourceId, revision);
  const guard = {
    _id: run.id,
    status: "review",
    "metadata.revision": revision,
    deadline: { $gt: new Date() },
  };
  const approve = action === "approve";
  if (!approve && action !== "correct") throw problem(400, "Invalid review action");
  if (approve && body.reviewed !== true) throw problem(422, "Confirm you reviewed the complete video");
  const masks = approve ? run.metadata.masks : reviewMasks(body.masks, run.metadata.duration);
  const extract = approve && run.tools.at(-1)?.procedure === "extract_frames";
  const send = extract || (!approve && masks.length > 0);
  const jobId = prefix + run.runId + "-" + randomUUID();
  const changes = send
    ? {
        status: "queued",
        progress: 0,
        messageId: jobId,
        "metadata.action": extract ? "extract" : "correct",
        "metadata.masks": masks,
      }
    : approve
      ? { status: "uploading" }
      : { "metadata.draft": run.metadata.base, "metadata.masks": [], "metadata.revision": randomUUID() };
  const claimed = await Run.findOneAndUpdate(guard, { $set: changes }, { new: true });
  if (!claimed) throw problem(409, "Review already handled");
  if (send) {
    try {
      const file = await checkedArtifact(run, extract ? run.metadata.draft : run.metadata.base);
      await sendConfirmedMessage(
        {
          messageId: jobId,
          timestamp: new Date().toISOString(),
          procedure: "video",
          parameters: {
            inputImageURI: file,
            outputImageURI: path.join(directory(run), randomUUID() + ".mp4"),
            deadlineMs: +run.deadline,
            ...(extract ? { mode: "render", tools: [run.tools.at(-1)] } : { mode: "manual_review", masks }),
          },
        },
        "video_queue",
      );
    } catch {
      await fail(claimed, "failed", "Could not process the review");
    }
  } else if (approve) {
    await publish(claimed, batch, { output: { type: "video", imageURI: run.metadata.draft } });
  } else if (run.metadata.draft !== run.metadata.base) {
    await fs.promises.unlink(run.metadata.draft).catch(() => {});
  }
  return state(batch);
}

async function publish(run, batch, message) {
  const outcome = run.video && run.metadata.masks?.length ? "masked" : run.metadata?.report?.outcome;
  const artifacts = [];
  async function store(file, name, type) {
    const artifact = await upload(run, file, name, type);
    artifacts.push(artifact);
    const saved = await Run.updateOne(
      { _id: run.id, status: "uploading" },
      { $push: { artifacts: artifact } },
    );
    if (!saved.modifiedCount) throw new Error("Export ended before artifact storage");
  }
  try {
    const output = message.output;
    if (!run.video && run.step + 1 < run.tools.length) {
      const sourceFile = await checkedArtifact(run, output?.imageURI);
      const next = await Run.findOneAndUpdate(
        { _id: run.id, status: "uploading" },
        { $inc: { step: 1 }, $set: { status: "processing" }, $unset: { messageId: 1 } },
        { new: true },
      );
      if (next) await publishJob(next, sourceFile);
      return;
    }
    if (run.video && outcome === "no_targets" && run.cost === 1) {
      // No masks and no other work to publish.
    } else if (run.video && output?.type === "frames") {
      const files = frameFiles(output, { img_id: run.sourceId, new_img_uri: outputFile(run) });
      for (const { file, name } of files) await store(file, name, "image");
    } else {
      const file = await checkedArtifact(run, output?.imageURI);
      if (run.video && output.type !== "video") throw new Error("Unexpected video output");
      await store(
        file,
        String(run.sourceId) + (run.video ? ".mp4" : run.metadata.extension),
        run.video ? "video" : "image",
      );
    }
    const complete = await Run.findOneAndUpdate(
      { _id: run.id, status: "uploading", deadline: { $gt: new Date() } },
      {
        status: "settling",
        finalCost: run.cost - (outcome === "no_targets" ? 1 : 0),
        terminalStatus: outcome === "no_targets" ? "no-targets" : "succeeded",
        ...(run.video
          ? {
              "metadata.outcome": outcome,
              "metadata.counts": run.metadata.report.counts,
              "metadata.video": message.metadata?.video,
            }
          : {}),
      },
      { new: true },
    );
    if (!complete) {
      await removeArtifacts(run, artifacts);
      return;
    }
  } catch (_) {
    await removeArtifacts(run, artifacts);
    await fail(run, "failed", "Could not store anonymization result");
    return;
  }
  // An ambiguous quota response must be retried, never translated into a failed export.
  await settle(await Run.findById(run.id), batch);
}

async function reconcile() {
  const now = new Date();
  const recovering = await Run.find({
    mode: "render",
    $or: [{ status: "settling" }, { status: { $in: finished }, cleanupState: "pending" }],
  }).limit(100);
  for (const run of recovering) {
    try {
      if (run.status === "settling") await settle(run, await Batch.findById(run.batchId));
      else await clean(run);
    } catch (error) {
      console.error("Could not reconcile anonymization result", run.id, error.code);
    }
  }
  for (const batch of await Batch.find({ deadline: { $lte: now }, finalizedAt: null }).limit(100)) {
    if (!(await Run.exists({ batchId: batch.id, status: { $in: running } }))) {
      await Batch.updateOne({ _id: batch.id }, { finalizedAt: now });
      continue;
    }
    try {
      let paid = batch.status === "reserved";
      if (!paid && ["cancelled", "reserving"].includes(batch.status)) {
        try {
          await updateRunQuota(quotaBatch(batch), "reserve", {
            units: batch.units,
            deadline: batch.deadline,
          });
          paid = true;
        } catch (error) {
          if (error.response?.status !== 409) throw error;
        }
      }
      if (paid)
        await Run.updateMany(
          { batchId: batch.id, cost: { $gt: 0 }, status: { $in: running } },
          { quotaReservation: batch.id },
        );
      await failBatch(
        batch,
        batch.status === "cancelled" ? "cancelled" : "expired",
        "Export did not finish before its deadline",
        !paid,
      );
    } catch (error) {
      console.error("Could not reconcile anonymization export", batch.id, error.code);
    }
  }
}

module.exports = { draft, decide, prefix, exportEnabled, start, inspect, cancel, receive, reconcile };
