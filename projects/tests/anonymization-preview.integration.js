const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const Module = require("node:module");
const mongoose = require("mongoose");

const sent = [];
const notifications = [];
let project;
const requireModule = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent?.filename.endsWith("/routes/anonymization.js")) {
    if (request === "../controllers/project") return { getOne: async () => project };
    if (request === "../utils/videoSource") return {
      downloadSource: async (_owner, _project, _source, destination) => fs.writeFile(destination, "source"),
    };
    if (request === "../utils/rabbit_mq") return { sendConfirmedMessage: async (msg, queue) => sent.push({ msg, queue }) };
    if (request === "../utils/project_msg") return {
      send_msg_client_preview: (...args) => { notifications.push(args); },
      send_msg_client_preview_error: () => assert.fail("Unexpected preview error"),
    };
    if (request === "../utils/imageStorage") return {
      async post_image(_owner, _project, stage, form) {
        assert.equal(stage, "preview");
        await new Promise((resolve, reject) => {
          form.on("error", reject);
          form.on("end", resolve);
          form.resume();
        });
        return { data: { data: { imageKey: "preview/temporary-key" } } };
      },
      get_image_public_url: async () => ({ data: { url: "https://preview.invalid/temporary-key" } }),
    };
  }
  return requireModule.call(this, request, parent, isMain);
};
const Preview = require("../controllers/preview");
const Run = require("../models/anonymizationRun");
const { startPreview, receivePreview } = require("../routes/anonymization");
Module._load = requireModule;

async function main() {
  await mongoose.connect("mongodb://projects_mongoDB:27018/project");
  const owner = new mongoose.Types.ObjectId();
  const id = new mongoose.Types.ObjectId();
  const source = { _id: new mongoose.Types.ObjectId(), og_img_key: "source", og_sha256: "hash",
    og_uri: "upload.mp4", media_type: "video" };
  project = { _id: id, user_id: owner, version: 1, imgs: [source], tools: [
    { position: 0, procedure: "anonymize_video",
      params: { classes: ["faces"], method: "gaussian", intensity: "high" } },
  ] };
  process.env.ANONYMIZATION_EVALUATION_PREVIEW = "1";
  try {
    await assert.rejects(() => startPreview(project, source, { _id: owner, type: "anonymous" }), { status: 403 });
    assert.equal(sent.length, 0);
    const runId = await startPreview(project, source, { _id: owner, type: "free" });
    assert.equal(sent.length, 1);
    const { msg, queue } = sent[0];
    assert.equal(queue, "video_queue");
    assert.equal(msg.messageId, runId);
    assert.equal(msg.parameters.preview, true);
    assert.ok(msg.parameters.deadlineMs > Date.now());

    const folder = path.join(path.dirname(msg.parameters.outputImageURI), ".anonymize-test");
    await fs.mkdir(folder);
    const file = path.join(folder, "preview.mp4");
    await fs.writeFile(file, "preview");
    const reply = { correlationId: runId, status: "success",
      output: { type: "video", imageURI: file }, metadata: { anonymization: { outcome: "preview", counts: { faces: 0 } } } };
    await receivePreview(reply);
    await receivePreview(reply);
    const completed = await Run.findOne({ runId }).lean();
    assert.equal(completed.status, "succeeded");
    assert.equal(completed.quotaReservation, null);
    assert.equal(completed.cleanupState, "complete");
    assert.equal(notifications.length, 1);
    assert.equal(JSON.parse(notifications[0][3]).mediaType, "video");
    assert.equal((await Preview.getAll(owner, id)).length, 1);
    await assert.rejects(() => fs.stat(file), { code: "ENOENT" });
    console.log("Preview dispatch, typed callback, no quota and replay passed");
  } finally {
    await Run.deleteMany({ owner, project: id });
    await Preview.delete(owner, id, source._id);
    await mongoose.disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
