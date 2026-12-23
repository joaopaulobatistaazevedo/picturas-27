const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const Run = require("../models/compositionRun");
const { receive, reconcile } = require("../routes/composition");

async function main() {
  await mongoose.connect("mongodb://projects_mongoDB:27018/project");
  const runId = randomUUID(),
    messageId = "join-" + runId + ":composition:0";
  const user = String(new mongoose.Types.ObjectId());
  try {
    await Run.create({
      runId,
      ownerId: user,
      runnerId: user,
      projectId: user,
      projectVersion: 0,
      planFingerprint: "test",
      state: "running",
      deadline: new Date(Date.now() - 1000),
      quotaReservation: { paid: false },
      outputs: [
        {
          outputId: "composition",
          sourceIds: ["a", "b"],
          sourceSnapshots: [{}, {}],
          kind: "composition",
          state: "running",
          messageId,
          cost: 1,
        },
      ],
    });
    await reconcile({ runId });
    await receive({ correlationId: messageId, status: "success", output: { type: "video" } });
    await reconcile({ runId });
    const run = await Run.findOne({ runId });
    assert.equal(run.state, "expired");
    assert.equal(run.outputs[0].quotaSettlement, "released");
    assert.equal(run.outputs[0].resultKey, null);
    assert.ok(run.outputs[0].cleaned);
    console.log("Expired output ignored late success and cleaned once");
  } finally {
    await Run.deleteOne({ runId });
    await mongoose.disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
