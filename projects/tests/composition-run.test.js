const test = require("node:test");
const assert = require("node:assert/strict");
const Run = require("../models/compositionRun");
const { resultSources } = require("../utils/processBatch");

test("run identity, distinct output IDs and terminal settlement", () => {
  const output = {
    outputId: "a",
    sourceIds: ["a", "b"],
    kind: "composition",
    cost: 1,
    sourceSnapshots: [{ sourceId: "a" }, { sourceId: "b" }],
  };
  const run = new Run({
    runId: "id",
    ownerId: "o",
    projectId: "p",
    runnerId: "r",
    projectVersion: 0,
    planFingerprint: "hash",
    deadline: new Date(),
    quotaReservation: { id: "q" },
    outputs: [output],
  });
  assert.equal(run.validateSync(), undefined);
  assert.equal(run.outputs[0].quotaSettlement, "pending");
  assert.deepEqual(resultSources(run.outputs[0]), ["a", "b"]);
  assert.deepEqual(resultSources({ img_id: 42 }), ["42"]);
  run.outputs.push(output);
  assert.ok(run.validateSync());
  run.outputs.pop();
  run.state = "succeeded";
  assert.ok(run.validateSync());
  Object.assign(run.outputs[0], { state: "succeeded", resultKey: "key", quotaSettlement: "consumed" });
  assert.equal(run.validateSync(), undefined);
  run.outputs[0].quotaSettlement = "released";
  assert.ok(run.validateSync());
});
