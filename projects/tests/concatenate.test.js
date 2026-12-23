const { test } = require("node:test");
const assert = require("node:assert/strict");
const { plan, referenced } = require("../utils/concatenation");
const {fixture}=require("./composition-fixture");
test("profile, format and selection bounds", () => {
  for (const [type, max] of [
    ["free", 5],
    ["premium", 20],
  ]) {
    assert.equal(plan(fixture(max), type, true).outputs[0].sourceIds.length, max);
    assert.throws(() => plan(fixture(max + 1), type, true));
  }
  for (const ids of [["0"], ["0", "0"], ["0", "other"]]) {
    const p = fixture();
    p.tools[0].params.sourceIds = ids;
    assert.throws(() => plan(p, "free", true));
  }
  for (const [ext, codec] of [
    ["mp4", "av1"],
    ["mov", "hevc"],
    ["webm", "vp9"],
    ["webm", "vp8"],
    ["mp4", "mpeg4"],
  ]) {
    const p = fixture();
    p.imgs[0].og_uri = "a." + ext;
    Object.assign(p.imgs[0].video, { video_codec: codec, format_name: ext });
    plan(p, "free", true);
  }
  for (const change of [
    { og_uri: "bad.avi" },
    { media_type: "image" },
    { video: { ...fixture().imgs[0].video, video_codec: "raw" } },
  ]) {
    const p = fixture();
    Object.assign(p.imgs[0], change);
    assert.throws(() => plan(p, "free", true));
  }
});
test("confirmation is bound to order, profile, content and prefix only", () => {
  const p = fixture();
  plan(p, "free", true);
  p.version++;
  plan(p, "free");
  assert.ok(referenced(p, "0"));
  assert.ok(!referenced(p, "other"));
  assert.throws(() => plan(p, "premium"), { status: 409 });
  p.tools[0].params.sourceIds.reverse();
  assert.throws(() => plan(p, "free"), { status: 409 });
  p.tools[0].params.sourceIds.reverse();
  p.imgs[1].og_sha256 = "changed";
  assert.throws(() => plan(p, "free"), { status: 409 });
  p.imgs[1].og_sha256 = "hash";
  p.tools.unshift({ procedure: "brightness", params: {} });
  assert.throws(() => plan(p, "free"), { status: 409 });
});

test("prefix per clip, one suffix and terminal extractor", () => {
  const p = fixture();
  const trim = { procedure: "trim", params: { imgId: "0", start: 0, end: 0.5 } };
  const join = p.tools[0],
    effect = { procedure: "contrast", params: {} };
  const frames = { procedure: "extract_frames", params: { mode: "count", count: 2, format: "png" } };
  p.tools = [trim, join, effect, frames];
  const [out] = plan(p, "free", true).outputs;
  assert.deepEqual(
    out.sourceSnapshots.map((s) => s.tools.length),
    [1, 0],
  );
  assert.deepEqual(out.suffixSteps, [effect, frames]);
  assert.equal(out.kind, "frames");
  for (const tools of [
    [join, trim],
    [join, join],
    [frames, join],
    [join, frames, effect],
  ])
    assert.throws(() => plan({ ...p, tools }, "free", true));
});
test("profile duration and size, position, forbidden editing and canonical fingerprints", () => {
  const p = fixture();
  assert.throws(() => plan(p, "anonymous", true), { status: 403 });
  p.imgs[1].video.duration = 60;
  assert.throws(() => plan(p, "free", true), { status: 422 });
  p.imgs[1].video.duration = 1;
  p.imgs[1].video.size_bytes = 101 * 1048576;
  assert.throws(() => plan(p, "free", true), { status: 422 });
  p.imgs[1].video.size_bytes = 200;
  p.tools.unshift({ procedure: "resize", params: { width: 160, height: 90 } });
  plan(p, "free", true);
  p.tools[0].params = { height: 90, width: 160 };
  plan(p, "free");
  p.tools[0].position = p.tools[1].position = 0;
  assert.throws(() => plan(p, "free"), { status: 400 });
});
