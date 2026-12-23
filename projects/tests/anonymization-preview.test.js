const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "uuid") return { v4: () => "unused" };
  return load.call(this, request, parent, isMain);
};
const { previewSnapshot, previewOutput } = require("../utils/anonymizationPreview");
Module._load = load;

const tool = { position: 0, procedure: "anonymize_video",
  params: { classes: ["faces"], method: "gaussian", intensity: "high" } };
const source = { _id: "video-a", media_type: "video", og_img_key: "source", og_sha256: "hash" };

test("only typed preview outcomes can be presented as a preview, with or without detections", () => {
  const output = { type: "video", imageURI: "/preview.mp4" };
  const message = { status: "success", output,
    metadata: { anonymization: { outcome: "preview", counts: { faces: 0 } } } };
  assert.deepEqual(previewOutput(message), output);
  for (const outcome of ["masked", "no_targets", "failed", "expired"]) {
    assert.equal(previewOutput({ ...message, metadata: { anonymization: { outcome } } }), null);
  }
  assert.equal(previewOutput({ ...message, status: "error" }), null);
});

test("supports a video-only project effect and refuses an anonymous profile", () => {
  const project = { tools: [tool] };
  assert.deepEqual(previewSnapshot(project, source, "free").tools, [{
    procedure: tool.procedure, params: tool.params,
  }]);
  assert.throws(() => previewSnapshot(project, source, "anonymous"), { status: 403 });
  assert.throws(() => previewSnapshot(project, { ...source, media_type: "image" }, "free"), { status: 404 });
});
