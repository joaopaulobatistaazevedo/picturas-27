const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const FormData = require("form-data");
const Run = require("../models/anonymizationRun");
const Project = require("../controllers/project");
const Preview = require("../controllers/preview");
const { downloadSource } = require("../utils/videoSource");
const { sendConfirmedMessage } = require("../utils/rabbit_mq");
const { post_image, delete_image, get_image_public_url } = require("../utils/imageStorage");
const { send_msg_client_preview, send_msg_client_preview_error } = require("../utils/project_msg");
const { previewSnapshot, previewOutput } = require("../utils/anonymizationPreview");
const { modelsApproved } = require("../utils/anonymizationApproval");

const prefix = "anonymization-preview-";
const root = path.resolve(__dirname, "../images/.anonymization-previews");
const timeout = 5 * 60_000;
const previewEnabled = () => process.env.ANONYMIZATION_EVALUATION_PREVIEW === "1"
  || (modelsApproved() && process.env.ANONYMIZATION_EXPORT_ENABLED === "1");

function reportError(run, message, code = 2006) {
  send_msg_client_preview_error("update-client-preview-" + randomUUID(), new Date().toISOString(),
    String(run.caller), code, message);
}

async function clean(run) {
  await fs.promises.rm(path.join(root, run.runId), { recursive: true, force: true });
  await Run.updateOne({ _id: run.id }, { cleanupState: "complete" });
}

async function startPreview(project, source, account) {
  if (!previewEnabled()) throw Object.assign(new Error("Video anonymization is currently unavailable"), { status: 503 });
  const snapshot = previewSnapshot(project, source, account.type);
  const runId = prefix + randomUUID();
  const directory = path.join(root, runId);
  const input = path.join(directory, "source" + path.extname(source.og_uri));
  const deadline = new Date(Date.now() + timeout);
  const run = await Run.create({
    runId, caller: account._id, owner: project.user_id, project: project._id, sourceId: source._id,
    sourceKey: snapshot.sourceKey, sourceHash: snapshot.sourceHash,
    prefixFingerprint: snapshot.prefixFingerprint, optionsFingerprint: snapshot.optionsFingerprint,
    projectVersion: project.version, deadline, mode: "preview",
    metadata: { pipelineFingerprint: snapshot.pipelineFingerprint, profile: account.type },
  });
  let attemptedDispatch = false;
  try {
    await fs.promises.mkdir(directory, { recursive: true });
    await downloadSource(String(project.user_id), String(project._id), source, input, account.type);
    const queued = await Run.updateOne({ _id: run.id, status: "validated", deadline: { $gt: new Date() } },
      { status: "queued" });
    if (!queued.modifiedCount) throw Object.assign(new Error("Preview expired"), { status: 409 });
    attemptedDispatch = true;
    await sendConfirmedMessage({
      messageId: runId, timestamp: new Date().toISOString(), procedure: "video",
      parameters: {
        inputImageURI: input, outputImageURI: path.join(directory, "preview.mp4"),
        deadlineMs: +deadline, tools: snapshot.tools, preview: true,
        progress: { user: String(account._id), projectId: String(project._id), imgId: String(source._id) },
      },
    }, "video_queue");
    return runId;
  } catch (error) {
    await Run.updateOne({ _id: run.id, status: { $in: ["validated", "queued"] } },
      { status: "failed", error: "Could not start preview" });
    // The broker may have accepted a message before the publisher disconnected.
    if (!attemptedDispatch) await clean(run);
    throw error;
  }
}

async function receivePreview(message) {
  const output = previewOutput(message);
  const run = await Run.findOneAndUpdate({
    runId: message.correlationId, mode: "preview", status: "queued", deadline: { $gt: new Date() },
  }, { status: "processing" }, { new: true });
  if (!run) return;
  let key;
  let storedPreview;
  let published = false;
  try {
    if (!output) throw new Error("Anonymization preview failed");
    const directory = path.join(root, run.runId);
    const artifact = await fs.promises.realpath(path.resolve(__dirname, "..", output.imageURI));
    if (!artifact.startsWith(directory + path.sep) || !(await fs.promises.stat(artifact)).isFile()) {
      throw new Error("Invalid preview artifact");
    }
    const project = await Project.getOne(run.owner, run.project);
    const source = project?.imgs.find(img => String(img._id) === String(run.sourceId));
    if (!project?.tools.some(tool => tool.procedure === "anonymize_video")) throw new Error("Preview changed. Try again.");
    const fresh = previewSnapshot(project, source, run.metadata.profile);
    if (fresh.pipelineFingerprint !== run.metadata.pipelineFingerprint || fresh.sourceHash !== run.sourceHash
      || fresh.sourceKey !== run.sourceKey) throw new Error("Preview changed. Try again.");

    const filename = run.runId + (output.type === "video" ? ".mp4" : ".png");
    const data = new FormData();
    data.append("file", fs.createReadStream(artifact), { filename, contentType: output.type === "video" ? "video/mp4" : "image/png" });
    const saved = await post_image(run.owner, run.project, "preview", data);
    key = saved.data.data.imageKey.split("/").pop();
    const url = await get_image_public_url(run.owner, run.project, "preview", key);
    storedPreview = await Preview.create({
      user_id: run.owner, project_id: run.project, img_id: run.sourceId,
      type: output.type, file_name: filename, img_key: key,
    });
    const accepted = await Run.updateOne({ _id: run.id, status: "processing", deadline: { $gt: new Date() } },
      { status: "succeeded", progress: 100, outputReference: key });
    if (!accepted.modifiedCount) throw new Error("Preview expired");
    published = true;
    send_msg_client_preview("update-client-preview-" + randomUUID(), new Date().toISOString(),
      String(run.caller), JSON.stringify({ imageUrl: url.data.url, textResults: [], mediaType: output.type }));
  } catch (error) {
    if (!published && key) await delete_image(run.owner, run.project, "preview", key);
    if (!published && storedPreview) await Preview.deleteById(storedPreview._id);
    const failed = await Run.updateOne({ _id: run.id, status: "processing" },
      { status: "failed", error: "Could not complete anonymization preview" });
    if (failed.modifiedCount) reportError(run, "Could not complete anonymization preview");
  } finally {
    await clean(run);
  }
}

async function reconcilePreviews() {
  const runs = await Run.find({ mode: "preview", cleanupState: "pending",
    deadline: { $lte: new Date() } }).limit(100);
  for (const run of runs) {
    const expired = await Run.updateOne({ _id: run.id, status: { $in: ["validated", "queued", "processing"] } },
      { status: "expired", error: "Anonymization preview expired" });
    if (expired.modifiedCount) reportError(run, "Anonymization preview expired", 2007);
    await clean(run);
  }
}

module.exports = { prefix, previewEnabled, startPreview, receivePreview, reconcilePreviews };
