const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const FormData = require("form-data");
const mime = require("mime-types");
const Run = require("../models/compositionRun");
const Project = require("../controllers/project");
const { plan, problem } = require("../utils/concatenation");
const { validateSilenceTools } = require("../utils/review");
const { VIDEO_LIMITS, probeVideoFile, validateVideo } = require("../utils/video");
const { downloadSource } = require("../utils/videoSource");
const { sendConfirmedMessage } = require("../utils/rabbit_mq");
const { updateRunQuota } = require("../utils/quota");
const { post_image, delete_image, get_image_public_url } = require("../utils/imageStorage");
const { frameFiles } = require("../utils/frameResults");
const { send_msg_client_preview, send_msg_client_preview_error } = require("../utils/project_msg");

const active = ["validating", "reserved", "running"];
const dir = (run, out) => path.resolve(__dirname, "../images/.joins", run.runId, out.outputId);
const scope = (p, user) => ({ ownerId: String(p.user_id), projectId: String(p._id), runnerId: String(user) });
const stage = (run) => (run.preview ? "preview" : "out");
const prefix = "join-";

function state(run) {
  return {
    runId: run.runId,
    state: run.state,
    done: !active.includes(run.state),
    outputs: run.outputs.map(
      ({ outputId, sourceIds, state, progress, error, timing, quotaSettlement, cost }) => ({
        outputId,
        sourceIds,
        state,
        progress,
        error,
        timing,
        quotaSettlement,
        cost,
      }),
    ),
  };
}
async function inspect(project, caller, runId) {
  const run = await Run.findOne({ ...scope(project, caller), runId });
  if (!run) throw problem(404, "Join not found");
  return state(run);
}

async function clean(run, out) {
  if (out.state !== "succeeded")
    for (const item of out.artifacts) {
      try {
        await delete_image(run.ownerId, run.projectId, stage(run), item.img_key);
      } catch (e) {
        if (e.response?.status !== 404) throw e;
      }
    }
  await fs.promises.rm(dir(run, out), { recursive: true, force: true });
  await Run.updateOne(
    { _id: run.id, "outputs.outputId": out.outputId },
    { $set: { "outputs.$.cleaned": true } },
  );
}

async function finish(run) {
  const current = await Run.findById(run.id);
  if (current.outputs.some((o) => o.quotaSettlement === "pending")) return;
  const terminal =
    ["cancelled", "expired", "failed"].find((t) => current.outputs.some((o) => o.state === t)) || "succeeded";
  await Run.updateOne({ _id: run.id, state: { $in: active } }, { $set: { state: terminal } });
  await fs.promises.rm(path.dirname(dir(run, current.outputs[0])), { recursive: true, force: true });
}

// Claim settlement before calling users. An ambiguous timeout is replayed with
// the same output identity and cost, even if cancellation arrives meanwhile.
async function settle(run, out) {
  let target = out.settling;
  const quota = run.quotaReservation;
  if (out.cost && quota.paid) {
    const source = out.sourceIds[0];
    try {
      await updateRunQuota(quota, "settle", { source, used: target === "succeeded" ? out.cost : 0 });
    } catch (e) {
      if (e.response?.status !== 409 || Date.now() < +run.deadline || target !== "succeeded") throw e;
      await updateRunQuota(quota, "settle", { source, used: 0 });
      target = "expired";
    }
  }
  const ok = target === "succeeded";
  const updated = await Run.findOneAndUpdate(
    {
      _id: run.id,
      outputs: { $elemMatch: { outputId: out.outputId, settling: out.settling, quotaSettlement: "pending" } },
    },
    {
      $set: {
        "outputs.$.state": target,
        "outputs.$.quotaSettlement": ok ? "consumed" : "released",
        "outputs.$.resultKey": ok ? out.artifacts[0].img_key : null,
        "outputs.$.progress": ok ? 100 : out.progress,
      },
    },
    { new: true },
  );
  if (!updated) return;
  const done = updated.outputs.find((o) => o.outputId === out.outputId);
  await clean(updated, done);
  await finish(updated);
  if (run.preview) {
    const args = ["update-client-preview-" + randomUUID(), new Date().toISOString(), run.runnerId];
    if (!ok) return send_msg_client_preview_error(...args, "30000", "Could not preview joined video");
    const { data } = await get_image_public_url(run.ownerId, run.projectId, "preview", done.resultKey);
    send_msg_client_preview(
      ...args,
      JSON.stringify({ imageUrl: data.url, textResults: [], mediaType: done.artifacts[0].type }),
    );
  }
}

async function complete(run, out, target, error) {
  const success = target === "succeeded";
  const updated = await Run.findOneAndUpdate(
    {
      _id: run.id,
      ...(success ? { state: "running", deadline: { $gt: new Date() }, cancelToken: run.cancelToken } : {}),
      outputs: { $elemMatch: { outputId: out.outputId, settling: null, quotaSettlement: "pending" } },
    },
    { $set: { "outputs.$.settling": target, "outputs.$.error": error || null } },
    { new: true },
  );
  if (updated)
    await settle(
      updated,
      updated.outputs.find((o) => o.outputId === out.outputId),
    );
  return Boolean(updated);
}

async function stop(run, target) {
  for (const out of run.outputs)
    if (out.quotaSettlement === "pending" && !out.settling)
      await complete(run, out, target, { code: target, stage: target, message: "Processing " + target });
  await finish(run);
}

async function cancel(project, caller, runId) {
  const run = await Run.findOneAndUpdate(
    { ...scope(project, caller), runId, state: { $in: active }, cancelToken: 0 },
    { $inc: { cancelToken: 1 } },
    { new: true },
  );
  if (run && run.state !== "validating") await stop(run, "cancelled");
  return inspect(project, caller, runId);
}

async function dispatch(run, out, input) {
  const messageId = prefix + run.runId + ":" + out.outputId + ":" + out.step;
  const updated = await Run.updateOne(
    {
      _id: run.id,
      cancelToken: 0,
      state: "running",
      deadline: { $gt: new Date() },
      outputs: { $elemMatch: { outputId: out.outputId, settling: null, step: out.step } },
    },
    { $set: { "outputs.$.state": "running", "outputs.$.messageId": messageId } },
  );
  if (!updated.modifiedCount) return;
  const sources = out.sourceSnapshots;
  const image = out.kind === "image";
  const tool = image ? sources[0].tools[out.step] : null;
  const filename = image ? "effect-" + out.step + path.extname(sources[0].file) : "out.mp4";
  const parameters = {
    ...(tool?.params || {}),
    inputImageURI: input || sources[0].file,
    outputImageURI: path.join(dir(run, out), filename),
  };
  if (!image)
    Object.assign(parameters, { mode: "render", tools: sources[0].tools, deadlineMs: +run.deadline });
  if (sources.length > 1)
    Object.assign(parameters, {
      contractVersion: 1,
      mode: "composition",
      runId: run.runId,
      outputId: out.outputId,
      cancelToken: run.cancelToken,
      profile: run.profile,
      limits: VIDEO_LIMITS[run.profile],
      preview: run.preview,
      sources: sources.map((s) => ({ sourceId: s.sourceId, inputImageURI: s.file, tools: s.tools })),
      suffixTools: out.suffixSteps,
    });
  const procedure = tool?.procedure || "video";
  await sendConfirmedMessage(
    { messageId, procedure, parameters, timestamp: new Date().toISOString() },
    procedure + "_queue",
  );
}

async function start(project, account, runId, preview = false) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId)) throw problem(400, "Supply a run UUID");
  const existing = await Run.findOne({ runId });
  if (existing) return inspect(project, account._id, runId);
  const data = plan(project, account.type);
  const outputs = preview ? data.outputs.slice(0, 1) : data.outputs;
  const quota = {
    id: "join-" + runId,
    caller: String(account._id),
    day: new Date().toISOString().slice(0, 10),
    units: outputs.filter((o) => o.cost).map((o) => ({ source: o.sourceIds[0], cost: o.cost })),
    paid: false,
  };
  const deadline = new Date(
    Date.now() + Math.min(3600, Math.max(1, Number(process.env.COMPOSITION_TIMEOUT_SECONDS) || 900)) * 1000,
  );
  const inputs = [];
  for (const out of outputs)
    for (const [i, snap] of out.sourceSnapshots.entries()) {
      const item = project.imgs.find((m) => String(m._id) === snap.sourceId);
      const ext = path.extname(item.og_uri);
      if (!/^\.[a-z0-9]{1,8}$/i.test(ext)) throw problem(422, "Unsupported source");
      snap.file = path.join(dir({ runId }, out), "source-" + i + ext);
      inputs.push({ item, file: snap.file });
    }
  await Run.init();
  let run;
  try {
    run = await Run.create({
      ...scope(project, account._id),
      runId,
      preview,
      profile: account.type,
      projectVersion: project.version,
      planFingerprint: data.planFingerprint,
      baselineToken: project.committedToken || 0,
      outputs,
      deadline,
      quotaReservation: quota,
    });
  } catch (e) {
    if (e.code === 11000) return inspect(project, account._id, runId);
    throw e;
  }
  let reserving = false;
  try {
    for (const { item, file } of inputs) {
      if (Date.now() >= +deadline) throw problem(409, "The join expired");
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await downloadSource(run.ownerId, run.projectId, item, file, account.type);
    }
    const current = await Project.getOne(run.ownerId, run.projectId);
    if (!current || plan(current, account.type).planFingerprint !== data.planFingerprint)
      throw problem(409, "The project changed. Review the join again.");
    const invalid = await validateSilenceTools(current, current.tools);
    if (invalid) throw problem(422, invalid);
    if (
      !(await Run.exists({ _id: run.id, cancelToken: 0, state: "validating", deadline: { $gt: new Date() } }))
    )
      throw problem(409, "Join expired or cancelled");
    if (!preview) {
      reserving = true;
      await updateRunQuota(quota, "reserve", { units: quota.units, deadline });
      quota.paid = true;
    }
    const reserved = await Run.findOneAndUpdate(
      { _id: run.id, state: "validating" },
      { $set: { state: "reserved", quotaReservation: quota } },
      { new: true },
    );
    reserving = false;
    const running = await Run.findOneAndUpdate(
      { _id: run.id, state: "reserved", cancelToken: 0 },
      { $set: { state: "running" } },
      { new: true },
    );
    if (!running) {
      if (reserved) await stop(reserved, "cancelled");
      throw problem(409, "Join cancelled");
    }
    run = running;
  } catch (e) {
    if (!reserving || [403, 422].includes(e.response?.status)) {
      const current = await Run.findById(run.id);
      await stop(current, current.cancelToken ? "cancelled" : Date.now() >= +deadline ? "expired" : "failed");
    }
    if (e.response?.status === 403) throw problem(403, "Daily quota exceeded");
    throw e;
  }
  for (const out of run.outputs) {
    try {
      await dispatch(run, out);
    } catch {
      await complete(run, out, "failed", {
        code: "dispatch",
        stage: "dispatch",
        message: "Could not start output",
      });
    }
  }
  return inspect(project, account._id, runId);
}

async function receive(msg) {
  const id = [msg.correlationId, msg.messageId].find((x) => typeof x === "string" && x.startsWith(prefix));
  if (!id) return;
  const filter = {
    state: "running",
    deadline: { $gt: new Date() },
    cancelToken: 0,
    outputs: { $elemMatch: { messageId: id, settling: null, state: "running" } },
  };
  if (msg.status === "progress") {
    if (Number.isFinite(msg.percent))
      await Run.updateOne(filter, { $max: { "outputs.$.progress": Math.min(99, msg.percent) } });
    return;
  }
  const run = await Run.findOneAndUpdate(filter, {
    $unset: { "outputs.$.messageId": 1 },
    $set: {
      "outputs.$.timing": { queueMs: msg.metadata?.queueTime, workerMs: msg.metadata?.processingTime },
    },
  });
  if (!run) {
    // A worker can finish writing after cancellation removed the directory.
    const late = await Run.findOne({
      outputs: { $elemMatch: { messageId: id, quotaSettlement: "released" } },
    });
    if (late)
      await clean(
        late,
        late.outputs.find((o) => o.messageId === id),
      );
    return;
  }
  const out = run.outputs.find((o) => o.messageId === id);
  if (msg.status !== "success")
    return complete(run, out, "failed", {
      code: "worker",
      stage: msg.error?.stage || "processing",
      message: "Could not process this output",
    });
  const data = msg.output;
  const folder = dir(run, out);
  const joined = out.sourceIds.length > 1;
  try {
    if (
      joined &&
      (data.runId !== run.runId ||
        data.outputId !== out.outputId ||
        data.cancelToken !== run.cancelToken ||
        JSON.stringify(data.sourceIds) !== JSON.stringify(out.sourceIds))
    )
      throw Error("Unexpected reply");
    const project = await Project.getOne(run.ownerId, run.projectId);
    if (!project || !out.sourceIds.every((id) => project.imgs.some((item) => String(item._id) === id)))
      throw Error("Removed source");
    const files = [];
    const name = joined ? "composition" : out.outputId;
    if (out.kind === "frames" && !run.preview) {
      if (data.type !== "frames") throw Error("Missing frame manifest");
      files.push(...frameFiles(data, { img_id: name, new_img_uri: path.join(folder, "out.mp4") }));
      for (const { file } of files) if (!(await fs.promises.stat(file)).size) throw Error("Empty frame");
    } else {
      const file = await fs.promises.realpath(data.imageURI);
      if (path.dirname(file) !== folder || !(await fs.promises.stat(file)).size)
        throw Error("Invalid output");
      if (out.kind === "image" && out.step + 1 < out.sourceSnapshots[0].tools.length) {
        const next = await Run.findOneAndUpdate(
          { _id: run.id, cancelToken: 0, "outputs.outputId": out.outputId },
          { $inc: { "outputs.$.step": 1 } },
          { new: true },
        );
        if (next)
          await dispatch(
            next,
            next.outputs.find((o) => o.outputId === out.outputId),
            file,
          );
        return;
      }
      if (out.kind !== "image" && out.kind !== "frames") {
        const meta = await probeVideoFile(file);
        if (
          joined &&
          (data.width !== meta.width ||
            data.height !== meta.height ||
            data.audioCodec !== meta.audio_codec ||
            data.videoCodec !== meta.video_codec ||
            !(Math.abs(data.durationMs - meta.duration * 1000) <= 41))
        )
          throw Error("Invalid composition metadata");
        if (
          data.type !== "video" ||
          meta.video_codec !== "h264" ||
          (meta.audio_codec && meta.audio_codec !== "aac") ||
          validateVideo(meta, file, "", run.profile)
        )
          throw Error("Invalid video");
      }
      files.push({ file, name: name + path.extname(file) });
    }
    for (const { file, name } of files) {
      const form = new FormData();
      form.append("file", fs.createReadStream(file), {
        filename: run.runId + "-" + name,
        contentType: mime.lookup(name),
      });
      const reply = await post_image(run.ownerId, run.projectId, stage(run), form);
      const key = reply.data.data.imageKey.split("/").pop();
      const saved = await Run.updateOne(
        { _id: run.id, cancelToken: 0, outputs: { $elemMatch: { outputId: out.outputId, settling: null } } },
        {
          $push: {
            "outputs.$.artifacts": {
              img_key: key,
              file_name: name,
              type: name.endsWith(".mp4") ? "video" : "image",
            },
          },
        },
      );
      if (!saved.modifiedCount) {
        await delete_image(run.ownerId, run.projectId, stage(run), key);
        return;
      }
    }
  } catch {
    return complete(run, out, "failed", {
      code: "invalid_output",
      stage: "output_validation",
      message: "Could not publish output",
    });
  }
  if (!(await complete(run, out, "succeeded")))
    await complete(run, out, "expired", { code: "expired", message: "Deadline exceeded" });
}

async function reconcile(scopeFilter = {}) {
  const pending = await Run.find({
    ...scopeFilter,
    $or: [
      { state: { $in: active } },
      { outputs: { $elemMatch: { cleaned: { $ne: true }, quotaSettlement: { $ne: "pending" } } } },
    ],
  });
  for (const run of pending) {
    try {
      for (const out of run.outputs) {
        if (out.quotaSettlement !== "pending") {
          if (!out.cleaned) await clean(run, out);
        } else if (out.settling) await settle(run, out);
      }
      if (Date.now() >= +run.deadline || (run.cancelToken && run.state !== "validating")) {
        if (run.state === "validating" && !run.preview) {
          const q = run.quotaReservation;
          try {
            await updateRunQuota(q, "reserve", { units: q.units, deadline: run.deadline });
            await Run.updateOne({ _id: run.id }, { $set: { "quotaReservation.paid": true } });
          } catch (e) {
            if (e.response?.status !== 409) throw e;
          }
        }
        await stop(await Run.findById(run.id), run.cancelToken ? "cancelled" : "expired");
      } else await finish(run);
    } catch (e) {
      console.error("Could not reconcile join", run.id, e.code);
    }
  }
}

// Project deletion and explicit clear are the only operations that discard
// published history. Keep run identities to prevent a replay charging twice.
async function discard(owner, project, previewsOnly = false) {
  const filter = {
    ownerId: String(owner),
    projectId: String(project),
    discarded: { $ne: true },
    ...(previewsOnly ? { preview: true } : {}),
  };
  for (const run of await Run.find(filter)) {
    if (active.includes(run.state)) {
      await cancel({ _id: project, user_id: owner }, run.runnerId, run.runId);
      continue;
    }
    for (const out of run.outputs)
      if (out.state === "succeeded")
        for (const item of out.artifacts) {
          try {
            await delete_image(owner, project, stage(run), item.img_key);
          } catch (e) {
            if (e.response?.status !== 404) throw e;
          }
        }
    await Run.updateOne({ _id: run.id }, { $set: { discarded: true, "outputs.$[].artifacts": [] } });
  }
}
module.exports = { prefix, start, inspect, cancel, receive, reconcile, discard };
