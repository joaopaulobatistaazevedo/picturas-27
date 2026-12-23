const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./composition-fixture");
const { plan } = require("../utils/concatenation");


test("full cost, stable replay and stale project", () => {
  const p = fixture(3);
  p.tools[0].params.sourceIds.pop();
  p.tools.unshift({ procedure: "brightness", params: { brightness: 1 } });
  p.tools.push({ procedure: "rotate", params: { angle: 90 } });
  const batch = plan(p, "free", true);
  assert.deepEqual(
    batch.outputs.map((x) => x.cost),
    [4, 2],
  );
  assert.equal(batch.cost,6);
  assert.equal(plan(p,"free").planFingerprint,batch.planFingerprint);
  p.tools.reverse();
  assert.throws(() => plan(p, "free"), { status: 409 });
});
