const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "uuid") return { v4: () => "unused" };
  return load.call(this, request, parent, isMain);
};
const { exportPlan, requireConfirmation, validAnonymizationOutcome } = require("../utils/anonymizationExport");
Module._load = load;

const source = { _id: "a", media_type: "video", og_img_key: "source", og_sha256: "hash" };
const brightness = { position: 0, procedure: "brightness", params: { brightness: 1.2 } };
const mask = { position: 1, procedure: "anonymize_video", params: { classes: ["faces"], method: "gaussian", intensity: "high" } };
const project = { imgs: [source, { ...source, _id: "b", media_type: "image" }], tools: [brightness, mask] };

test("confirmation compares video inputs, policy and order, ignoring unrelated project edits", () => {
  const prior = exportPlan(project, "free").confirmation;
  assert.doesNotThrow(() => requireConfirmation(exportPlan({ ...project, version: 44, name: "new" }, "free"), prior));
  const edits = [
    { ...project, imgs: [{ ...source, og_sha256: "new" }] },
    { ...project, imgs: [{ ...source, og_img_key: "replaced" }] },
    { ...project, tools: [{ ...brightness, params: { brightness: 2 } }, mask] },
    { ...project, tools: [{ ...brightness, position: 1 }, { ...mask, position: 0 }] },
  ];
  for (const edit of edits) assert.throws(() => requireConfirmation(exportPlan(edit, "free"), prior), { status: 409 });
});

test("plan keeps ordinary image effects in a mixed batch and charges only video effects", () => {
  const plan = exportPlan(project, "free");
  assert.deepEqual(plan.units, [{ source: "a", cost: 2 }]);
  assert.deepEqual(plan.items[1].tools, [{ procedure: "brightness", params: { brightness: 1.2 } }]);
  assert.throws(() => exportPlan(project, "anonymous"), { status: 403 });
});

test("a full export requires a consistent count for every selected class", () => {
  const classes = ["faces", "plates"];
  assert.equal(validAnonymizationOutcome({ outcome: "masked", counts: { faces: 0, plates: 1 } }, classes), true);
  assert.equal(validAnonymizationOutcome({ outcome: "no_targets", counts: { faces: 0, plates: 0 } }, classes), true);
  for (const metadata of [
    { outcome: "preview", counts: { faces: 0, plates: 0 } },
    { outcome: "masked", counts: { faces: 0 } },
    { outcome: "masked", counts: { faces: 0, plates: 0 } },
    { outcome: "no_targets", counts: { faces: 0, plates: 2 } },
    { outcome: "no_targets", counts: { faces: 0, plates: -1 } },
  ]) assert.equal(validAnonymizationOutcome(metadata, classes), false);
  const expected = { faces: "face-pin", plates: "plate-pin" };
  const complete = { outcome: "masked", counts: { faces: 0, plates: 1 } };
  assert.equal(validAnonymizationOutcome({ ...complete, models: expected }, classes, expected), true);
  assert.equal(validAnonymizationOutcome(complete, classes, expected), false);
  assert.equal(validAnonymizationOutcome({ ...complete, models: { ...expected, plates: "different" } },
    classes, expected), false);
});
