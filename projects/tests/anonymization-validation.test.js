const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "uuid") return { v4: () => "test-uuid" };
  return load.call(this, request, parent, isMain);
};
const { normalizeAnonymizationParams, anonymizationFingerprints } = require("../utils/anonymization");
const { validateAnonymizationTools, imageTools, videoPipeline } = require("../utils/video");
Module._load = load;

test("accepts and canonicalizes selected classes", () => {
  assert.deepEqual(normalizeAnonymizationParams({ classes: ["plates", "faces"], method: "mosaic", intensity: "high" }),
    { classes: ["faces", "plates"], method: "mosaic", intensity: "high" });
});

test("rejects empty, unknown, duplicate and malformed anonymization options", () => {
  for (const params of [
    { classes: [], method: "mosaic", intensity: "low" },
    { classes: ["people"], method: "mosaic", intensity: "low" },
    { classes: ["faces", "faces"], method: "mosaic", intensity: "low" },
    { classes: ["faces"], method: "pixelate", intensity: "low" },
    { classes: ["faces"], method: "mosaic", intensity: "extreme" },
    { classes: ["faces"], method: "mosaic", intensity: "low", ignored: true },
  ]) assert.throws(() => normalizeAnonymizationParams(params), { status: 422 });
});

test("keeps anonymization video-only and before terminal frame extraction", () => {
  const tool = { procedure: "anonymize_video", position: 0, params: { classes: ["faces"], method: "gaussian", intensity: "medium" } };
  assert.equal(validateAnonymizationTools([tool]), null);
  assert.equal(imageTools({ tools: [tool] }).length, 0);
  assert.deepEqual(videoPipeline({ tools: [tool] }, "video-1").map((item) => item.procedure), ["anonymize_video"]);
  assert.match(validateAnonymizationTools([{ ...tool, position: 2 }, { procedure: "extract_frames", position: 1 }]), /before frame extraction/);
  assert.match(validateAnonymizationTools([tool, { ...tool, position: 1 }]), /Only one/);
  assert.match(validateAnonymizationTools([tool, { procedure: "brightness", position: 0 }]), /unique/);
});

test("unrelated video edits and tool IDs do not invalidate an anonymization snapshot", () => {
  const base = {
    sourceId: "video-1", sourceKey: "src/a", sourceHash: "hash-a", position: 2,
    options: { classes: ["faces"], method: "mosaic", intensity: "high" },
    tools: [
      { procedure: "trim", position: 0, params: { imgId: "video-2", start: 0, end: 1 } },
      { procedure: "brightness", position: 1, _id: "tool-1", params: { brightness: 1.2 } },
      { procedure: "anonymize_video", position: 2 },
    ],
  };
  const [trim, brightness, anonymize] = base.tools;
  assert.deepEqual(anonymizationFingerprints(base), anonymizationFingerprints({
    ...base, tools: [{ ...trim, params: { ...trim.params, end: 2 } },
      { ...brightness, _id: "tool-2" }, anonymize],
  }));
  assert.notDeepEqual(anonymizationFingerprints(base), anonymizationFingerprints({
    ...base, tools: [{ ...trim, params: { ...trim.params, imgId: "video-1" } },
      brightness, anonymize],
  }));
});

test("fingerprints are stable for object key order and change with source or prefix", () => {
  const base = { sourceKey: "src/a", sourceHash: "hash-a", position: 2,
    options: { classes: ["faces"], method: "mosaic", intensity: "high" },
    tools: [{ procedure: "brightness", position: 0, params: { amount: 1, mode: "x" } },
      { procedure: "anonymize_video", position: 2, params: {} }] };
  const a = anonymizationFingerprints(base);
  const b = anonymizationFingerprints({ ...base,
    tools: [{ ...base.tools[0], params: { mode: "x", amount: 1 } }, base.tools[1]] });
  assert.deepEqual(a, b);
  assert.notEqual(a.sourceHash, anonymizationFingerprints({ ...base, sourceHash: "hash-b" }).sourceHash);
  assert.notEqual(a.prefixFingerprint, anonymizationFingerprints({ ...base,
    tools: [{ ...base.tools[0], params: { amount: 2, mode: "x" } }, base.tools[1]] }).prefixFingerprint);
});
