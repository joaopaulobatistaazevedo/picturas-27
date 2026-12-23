const { test } = require("node:test");
const assert = require("node:assert/strict");
const { updateQuota } = require("../utils/runQuota");
test("join quota refusal and independent release on replay", () => {
  const batch={outputs:[{sourceIds:["0","1"],cost:4},{sourceIds:["2"],cost:2}]};
  const now = new Date();
  const request = {
    id: "test",
    day: now.toISOString().slice(0, 10),
    action: "reserve",
    deadline: new Date(+now + 30000),
    units: batch.outputs.map((x) => ({ source: x.sourceIds[0], cost: x.cost })),
  };
  const account = { type: "free" };
  assert.throws(() => updateQuota(account, request, now, 5), { status: 403 });
  const reserved = updateQuota(account, request, now, 6);
  account.runReservations = reserved.reservations;
  account.operations = reserved.operations;
  assert.equal(updateQuota(account, request, now, 6).operations, undefined);
  const release = { ...request, action: "settle", source: "0", used: 0 };
  const settled = updateQuota(account, release, now, 6);
  assert.equal(settled.operations[0].processed, 2);
  assert.equal(
    updateQuota({ ...account, runReservations: settled.reservations }, release, now, 6).operations,
    undefined,
  );
});
