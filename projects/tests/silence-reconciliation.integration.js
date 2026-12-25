const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { randomUUID, randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const Analysis = require("../models/silenceAnalysis");
const Project = require("../controllers/project");
const { updateSilenceQuota } = require("../utils/quota");
const rabbitMq = require("../utils/rabbit_mq");
const videoSource = require("../utils/videoSource");
const { start, inspect, receiveAnalysis, reconcileAnalyses } = require("../routes/silence");

async function main() {
  assert.ok(process.env.INTERNAL_QUOTA_TOKEN, "Start projects with INTERNAL_QUOTA_TOKEN configured");
  const owner = randomBytes(12).toString("hex");
  const caller = randomBytes(12).toString("hex");
  const quotaDay = new Date().toISOString().slice(0, 10);
  const ids = [];
  const directories = [];
  const originalGetOne = Project.getOne;
  const originalDownloadSource = videoSource.downloadSource;
  const originalSendConfirmedMessage = rabbitMq.sendConfirmedMessage;
  await mongoose.connect("mongodb://projects_mongoDB:27018/project");

  const usersDb = mongoose.createConnection("mongodb://users_mongoDB:27019/user");
  const Quota = usersDb.model("silenceQuota", new mongoose.Schema({
    _id: String,
    requests: [{ id: String, expiresAt: Date, completed: Boolean }],
  }, { collection: "silencequotas" }));

  const makeAnalysis = async (status, deadline) => {
    const id = `silence-analysis-${randomUUID()}`;
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "silence-reconcile-"));
    ids.push(id);
    directories.push(directory);
    const record = {
      _id: id, id, owner, caller, project: randomBytes(12).toString("hex"),
      video: randomBytes(12).toString("hex"), sourceKey: `src/${randomUUID()}`,
      options: { profile: "balanced" }, prefix: `prefix-${randomUUID()}`,
      directory, status, deadline, quotaDay, quotaSettled: false, cleaned: false,
    };
    await updateSilenceQuota(record, "reserve");
    await Analysis.create(record);
    return record;
  };

  try {
    const operation = randomUUID();
    const video = randomBytes(12).toString("hex");
    const projectId = randomBytes(12).toString("hex");
    const sourcePath = path.join(os.tmpdir(), "silence-reconcile-source", randomUUID(), "src", "source.mp4");
    directories.push(path.dirname(path.dirname(sourcePath)));
    const project = {
      _id: projectId,
      user_id: owner,
      version: 1,
      imgs: [{ _id: video, media_type: "video", og_uri: sourcePath,
        og_img_key: `src/${randomUUID()}` }],
      tools: [],
    };
    Project.getOne = async () => project;
    videoSource.downloadSource = async (_owner, _project, _source, destination) => {
      await fs.writeFile(destination, "simulated video source");
      return { audio_codec: "aac" };
    };
    rabbitMq.sendConfirmedMessage = async () => {
      throw new Error("Simulated RabbitMQ publish failure");
    };
    let responseStatus;
    let body;
    const response = {
      status(value) { responseStatus = value; return this; },
      json(value) { body = value; return this; },
      sendStatus(value) { responseStatus = value; return this; },
    };
    await start({
      params: { user: owner, project: projectId },
      projectDoc: project,
      account: { _id: caller, type: "free" },
      expectedVersion: 1,
      body: { video, options: { profile: "balanced" } },
      get: (name) => name === "X-Op-Id" ? operation : undefined,
    }, response);
    const brokerFailureId = `silence-analysis-${operation}`;
    ids.push(brokerFailureId);
    const brokerFailureState = await Analysis.findById(brokerFailureId);
    assert.equal(responseStatus, 503);
    assert.equal(brokerFailureState.status, "failed");
    assert.equal(brokerFailureState.quotaSettled, true);
    assert.equal(brokerFailureState.cleaned, true);
    assert.equal((await Quota.findById(`${caller}:${quotaDay}`))?.requests.some(
      (request) => request.id === brokerFailureId), false);

    const failedWorker = await makeAnalysis("pending", new Date(Date.now() + 60_000));
    await receiveAnalysis({
      correlationId: failedWorker._id,
      status: "error",
      error: { msg: "Simulated video worker failure" },
    });
    const failedState = await Analysis.findById(failedWorker._id);
    assert.equal(failedState.status, "failed");
    assert.equal(failedState.quotaSettled, true);
    assert.equal(failedState.cleaned, true);
    assert.equal((await Quota.findById(`${caller}:${quotaDay}`))?.requests.some(
      (request) => request.id === failedWorker._id), false);

    const pending = await makeAnalysis("pending", new Date(Date.now() + 60_000));
    const request = {
      params: { user: owner, project: pending.project, analysis: pending.id },
      account: { _id: caller, type: "free" },
      method: "DELETE",
    };
    // A project editor may inspect a saved review but only the submitter
    // may cancel this analysis. Check isolation before exercising cleanup.
    await inspect({ ...request, account: { _id: owner, type: "free" } }, response);
    assert.equal(responseStatus, 404);
    await inspect(request, response);
    assert.equal(body.status, "cancelled");
    await receiveAnalysis({
      correlationId: pending.id,
      status: "success",
      output: { type: "silence_analysis", cuts: [[1000, 2000]], durationMs: 4000 },
    });
    await inspect(request, response);
    assert.equal(body.status, "cancelled");
    const cancelled = await Analysis.findById(pending.id);
    assert.equal(cancelled.quotaSettled, true);
    assert.equal(cancelled.cleaned, true);
    assert.equal((await Quota.findById(`${caller}:${quotaDay}`))?.requests.some(
      (reservation) => reservation.id === pending.id), false);

    const expiredReservation = await makeAnalysis("finishing", new Date(Date.now() + 1500));
    await new Promise((resolve) => setTimeout(resolve, 1800));
    await reconcileAnalyses();
    const expiredState = await Analysis.findById(expiredReservation._id);
    assert.equal(expiredState.status, "failed");
    assert.equal(expiredState.quotaSettled, true);
    assert.equal(expiredState.cleaned, true);
    assert.equal((await Quota.findById(`${caller}:${quotaDay}`))?.requests.some(
      (request) => request.id === expiredReservation._id), false);

    console.log("Silence reconciliation: worker failure, cancellation, late response and expired reservation passed");
  } finally {
    Project.getOne = originalGetOne;
    videoSource.downloadSource = originalDownloadSource;
    rabbitMq.sendConfirmedMessage = originalSendConfirmedMessage;
    await Analysis.deleteMany({ _id: { $in: ids } });
    await Quota.deleteOne({ _id: `${caller}:${quotaDay}` });
    await usersDb.close();
    await mongoose.disconnect();
    await Promise.all(directories.map((directory) => fs.rm(directory, { recursive: true, force: true })));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
