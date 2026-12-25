const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const Module = require("node:module");
const mongoose = require("mongoose");

const sent = [];
const ledger = new Map();
const stored = new Set();
let reserveCount = 0;
let loseSettlementReply = false;
let project;
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent?.filename.endsWith("/routes/anonymizationExport.js")) {
    if (request === "../utils/anonymizationApproval") return {
      modelsApproved: () => true, modelHashes: () => ({ faces: "test-face-pin" }),
    };
    if (request === "../controllers/project") return { getOne: async () => project };
    if (request === "../utils/video") return {probeVideoFile: async () => ({duration:4, video_codec:"h264"})};
    if (request === "../utils/videoSource") return {
      downloadSource: async (_owner, _project, _source, destination) => fs.writeFile(destination, "source"),
    };
    if (request === "../utils/rabbit_mq") return { sendConfirmedMessage: async (message) => sent.push(message) };
    if (request === "../utils/quota") return {
      async updateRunQuota(batch, action, changes) {
        if (action === "reserve") {
          reserveCount++;
          if (!ledger.has(batch.id)) ledger.set(batch.id, new Map(changes.units.map(unit => [unit.source, null])));
          return;
        }
        const entries = ledger.get(batch.id);
        assert.ok(entries?.has(changes.source));
        const prior = entries.get(changes.source);
        if (prior !== null) assert.equal(prior, changes.used);
        entries.set(changes.source, changes.used);
        if (loseSettlementReply) {
          loseSettlementReply = false;
          throw new Error("Quota response lost after settlement");
        }
      },
    };
    if (request === "../utils/imageStorage") return {
      async post_image(_owner, _project, stage, form) {
        assert.equal(stage, "out");
        await new Promise((resolve, reject) => {
          form.on("end", resolve);
          form.on("error", reject);
          form.resume();
        });
        const key = randomUUID();
        stored.add(key);
        return { data: { data: { imageKey: "out/" + key } } };
      },
      async delete_image(_owner, _project, _stage, key) { stored.delete(key); },
    };
  }
  return load.call(this, request, parent, isMain);
};
const Run = require("../models/anonymizationRun");
const Batch = require("../models/anonymizationBatch");
const Result = require("../controllers/result");
const worker = require("../routes/anonymizationExport");
const { exportPlan } = require("../utils/anonymizationExport");
Module._load = load;

async function main() {
  await mongoose.connect("mongodb://projects_mongoDB:27018/project");
  const owner = new mongoose.Types.ObjectId();
  const id = new mongoose.Types.ObjectId();
  const makeSource = () => ({ _id: new mongoose.Types.ObjectId(), og_img_key: randomUUID(),
    og_sha256: "hash", og_uri: "upload.mp4", media_type: "video" });
  const a = makeSource();
  const b = makeSource();
  const account = { _id: owner, type: "free" };
  project = { _id: id, user_id: owner, version: 1, committedToken: 1, imgs: [a, b], tools: [
    { position: 0, procedure: "brightness", params: { brightness: 1.1 } },
    { position: 1, procedure: "anonymize_video", params: { classes: ["faces"], method: "mosaic", intensity: "high" } },
  ] };
  process.env.ANONYMIZATION_EXPORT_ENABLED = "1";
  async function videoReply(message, outcome) {
    await fs.writeFile(message.parameters.outputImageURI, "simulated worker output");
    return { status: "success", correlationId: message.messageId,
      output: { type: "video", imageURI: message.parameters.outputImageURI },
      metadata: { anonymization: { outcome, counts: { faces: outcome === "masked" ? 1 : 0 },
        models: { faces: "test-face-pin" } } } };
  }
  try {
    await Result.create({ user_id: owner, project_id: id, token: 1,
      img_id: b._id, file_name: "prior.mp4", img_key: "prior", type: "video" });
    const plan = exportPlan(project, "free");
    await assert.rejects(() => worker.start(project, account, randomUUID(), "stale"), { status: 409 });
    await assert.rejects(() => worker.start(project, { ...account, type: "anonymous" }, randomUUID(), plan.confirmation),
      { status: 403 });
    assert.equal(reserveCount, 0);
    assert.equal((await Result.getVisible(project, 1))[0].img_key, "prior");
    const requestId = randomUUID();
    const [started, duplicate] = await Promise.all([
      worker.start(project, account, requestId, plan.confirmation),
      worker.start(project, account, requestId, plan.confirmation),
    ]);
    assert.equal(started.id, duplicate.id);
    assert.equal(reserveCount, 1);
    assert.equal(sent.length, 2);
    assert.ok(sent.every(job => job.parameters.deadlineMs > Date.now()));
    await assert.rejects(() => worker.inspect(project, { _id: new mongoose.Types.ObjectId() }, requestId), { status: 404 });

    const first = sent[0].messageId;
    await Run.updateOne({ messageId: first }, { startedAt: new Date(Date.now() - 59_000) });
    await worker.receive({ correlationId: first, status: "progress", anonymizationStage: "started", percent: 5 });
    const beforeWarning = await worker.inspect(project, account, requestId);
    assert.ok(beforeWarning.results.every(result => !result.warningSentAt));
    assert.equal((await Run.findOne({ messageId: first })).warningSentAt, null);
    await Run.updateOne({ messageId: first }, { startedAt: new Date(Date.now() - 61_000) });
    const duringWarning = await worker.inspect(project, account, requestId);
    assert.equal(duringWarning.results.filter(result => result.warningSentAt).length, 1);
    const warnedAt = (await Run.findOne({ messageId: first })).warningSentAt;
    await worker.receive({ correlationId: first, status: "progress", percent: 25 });
    assert.ok(warnedAt);
    assert.equal(+(await Run.findOne({ messageId: first })).warningSentAt, +warnedAt);

    const zero = await videoReply(sent[0], "no_targets");
    await worker.receive(zero);
    const review = (await worker.inspect(project,account,requestId)).results[0];
    assert.equal(review.status,"review");
    assert.equal(stored.size,0);
    const outsider = { _id: new mongoose.Types.ObjectId() };
    await assert.rejects(() => worker.draft(project, outsider, requestId,
      String(review.sourceId), review.revision), { status: 404 });
    await assert.rejects(() => worker.decide(project, outsider, requestId, String(review.sourceId),
      { action: "approve", reviewed: true, revision: review.revision }), { status: 404 });
    const approve = revision => worker.decide(project,account,requestId,String(review.sourceId),
      {action:"approve",reviewed:true,revision});
    await assert.rejects(()=>approve("wrong"),{status:409});
    loseSettlementReply = true;
    await assert.rejects(() => approve(review.revision), /Quota response lost/);
    assert.equal((await Run.findOne({ messageId: first })).status, "settling");
    assert.deepEqual((await Result.getVisible(project, 1)).map(result => result.img_key), ["prior"]);
    await worker.reconcile();
    await worker.receive(zero);
    await worker.receive({ correlationId: sent[1].messageId, status: "error" });
    const final = await worker.inspect(project, account, requestId);
    assert.equal(final.done, true);
    assert.deepEqual(final.results.map(result => result.status), ["no-targets", "failed"]);
    assert.deepEqual([...ledger.get(started.id).values()], [1, 0]);
    assert.equal(stored.size, 1);
    const visible = await Result.getVisible(project, 1);
    assert.ok(visible.some(result => result.file_name === "prior.mp4"));
    assert.equal(visible.length, 2);

    const cancelId = randomUUID();
    const next = await worker.start(project, account, cancelId, plan.confirmation);
    const late = await videoReply(sent[2], "masked");
    await worker.cancel(project, account, cancelId);
    await worker.receive(late);
    assert.deepEqual([...ledger.get(next.id).values()], [0, 0]);
    assert.deepEqual((await worker.inspect(project, account, cancelId)).results.map(result => result.status),
      ["cancelled", "cancelled"]);
    assert.equal(stored.size, 1);

    const expiresId = randomUUID();
    const expiring = await worker.start(project, account, expiresId, plan.confirmation);
    await Batch.updateOne({ _id: expiring.id }, { deadline: new Date(Date.now() - 1) });
    await Run.updateMany({ batchId: expiring.id }, { deadline: new Date(Date.now() - 1) });
    await worker.reconcile();
    assert.deepEqual((await worker.inspect(project, account, expiresId)).results.map(result => result.status),
      ["expired", "expired"]);
    assert.deepEqual([...ledger.get(expiring.id).values()], [0, 0]);

    const invalidId = randomUUID();
    const invalid = await worker.start(project, account, invalidId, plan.confirmation);
    const wrongModel = await videoReply(sent.at(-2), "masked");
    wrongModel.metadata.anonymization.models.faces = "unapproved-pin";
    await worker.receive(wrongModel);
    await worker.receive({ correlationId: sent.at(-1).messageId, status: "error" });
    assert.deepEqual((await worker.inspect(project, account, invalidId)).results.map(result => result.status),
      ["failed", "failed"]);
    assert.deepEqual([...ledger.get(invalid.id).values()], [0, 0]);
    assert.equal(stored.size, 1);
    console.log("Confirmation, idempotency, progress, partial failure, quota, cancellation and expiration passed");
  } finally {
    await Run.deleteMany({ owner, project: id });
    await Batch.deleteMany({ owner, project: id });
    await Result.deleteByToken(owner, id, 1);
    await mongoose.disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
