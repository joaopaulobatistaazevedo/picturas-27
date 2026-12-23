const test = require("node:test");
const assert = require("node:assert/strict");
const { videoPipeline, validateVideo, VIDEO_LIMITS } = require("../utils/video");
const { normalizeOptions, validateSelection, analysisPrefix, matchesTimeline, matchesOptions } = require("../utils/review");
const { makeToolsFingerprint } = require("../utils/cacheKey");

test("SIL-001 defaults and inclusive limits, invalid options rejected before booking", () => {
  for (const [profile, threshold_db, minimum_ms, margin_ms] of [
    ["gentle", -40, 1000, 250], ["balanced", -35, 700, 150], ["aggressive", -30, 400, 80],
  ]) {
    assert.deepEqual(normalizeOptions({ profile }), {
      profile, threshold_db, minimum_ms, margin_ms, background_music: false,
    });
  }
  for (const options of [{ threshold_db: -60, minimum_ms: 300, margin_ms: 0 },
    { threshold_db: -20, minimum_ms: 5000, margin_ms: 1000 }]) {
    assert.equal(normalizeOptions(options).minimum_ms, options.minimum_ms);
  }
  for (const options of [null, [], { threshold_db: null }, { threshold_db: -19 },
    { threshold_db: -61 }, { minimum_ms: 5001 }, { minimum_ms: 699.7 }, { minimum_ms: 299 },
    { background_music: 1 }, { margin_ms: -1 }, { margin_ms: 1001 }, { margin_ms: NaN },
    { profile: "toString" }, { profile: ["gentle"] }, { extra: true }]) {
    assert.throws(() => normalizeOptions(options), /options/);
  }
});

test("SIL-004/005/008 all intervals, selection and confirmation are consistent", () => {
  const valid = { cuts: [[0, 8000]], intervals: [[0, 8000, true], [8500, 9500, false]] };
  assert.equal(validateSelection(valid, 10000), null);
  for (const cuts of [[], [[0, 8001]], [[0, 10000]], [[-1, 200]], [[20, 20]], [[0, 10001]],
    [[200, 201], [45, 50]], [[0, 200], [199, 300]], [[1, 50.1]]]) {
    assert.ok(validateSelection({ cuts }, 10000));
  }
  assert.ok(validateSelection({ ...valid, cuts: [[0, 7700]] }, 10000));
  assert.ok(validateSelection({ ...valid, intervals: [[0, 8000, 1]] }, 10000));
  assert.equal(validateSelection({ cuts: [[0, 8001]], confirmLargeCut: true }, 10000), null);
  assert.ok(validateSelection({ cuts: [[0, 10000]], confirmLargeCut: true }, 10000));
});

test("SIL-005/008 only earlier effects on this source invalidate the timeline", () => {
  const img = { _id: "a", media_type: "video", og_img_key: "key", og_sha256: "original" };
  const trim = { position: 0, procedure: "trim", params: { imgId: "a", start: 0, end: 9 } };
  const other = { position: 1, procedure: "speed", params: { imgId: "b", factor: 2 } };
  const review = { position: 2, procedure: "remove_silence", params: {
    imgId: "a", cuts: [[0, 400]], intervals: [[0, 400, true]], analysisId: "test",
  } };
  const suffix = { position: 3, procedure: "extract_frames", params: {} };
  const project = { imgs: [img], tools: [trim, other, review, suffix] };
  const prefix = analysisPrefix(project, "a");
  assert.deepEqual(prefix, [{ procedure: "trim", params: trim.params }]);
  const analysis = { video: "a", sourceKey: "key", sourceHash: "original",
    prefix: makeToolsFingerprint(prefix) };
  assert.equal(matchesTimeline(project, analysis), true);
  assert.equal(videoPipeline(project, "a")[1].params.intervals, undefined);
  assert.equal(videoPipeline(project, "b").length, 2);
  suffix.params.count = 8;
  other.params.factor = 3;
  assert.equal(matchesTimeline(project, analysis), true);
  img.og_sha256 = "new";
  assert.equal(matchesTimeline(project, analysis), false);
  img.og_sha256 = "original";
  trim.params.end = 7;
  assert.equal(matchesTimeline(project, analysis), false);
});

test("SIL-005 restores the analyzed settings and invalidates a changed review", () => {
  const options = normalizeOptions({ profile: "gentle", background_music: true });
  const analysis = { options };
  assert.equal(matchesOptions({ options: { ...options } }, analysis), true);
  assert.equal(matchesOptions({ options: { ...options, margin_ms: 100 } }, analysis), false);
  assert.equal(matchesOptions({}, analysis), true);
});

test("COM-002 rejects changed profile limits, invalid containers and codecs", () => {
  for (const profile of ["free", "premium"]) {
    const limits = VIDEO_LIMITS[profile];
    const meta = { duration: limits.maxDurationS, width: limits.maxWidth, height: limits.maxHeight,
      size_bytes: limits.maxSizeMB * 1024 * 1024, format_name: "mov,mp4", video_codec: "h264" };
    const check = changes => validateVideo({ ...meta, ...changes }, "clip.mp4", "video/mp4", profile);
    assert.equal(check({}), null);
    assert.equal(check({ width: meta.height, height: meta.width }), null);
    for (const bad of [{ duration: meta.duration + 0.01 }, { size_bytes: meta.size_bytes + 1 },
      { width: meta.width + 1 }, { height: meta.height + 1 }, { width: 0 }, { duration: NaN },
      { format_name: "avi" }, { video_codec: "unknown" }]) assert.ok(check(bad));
    for (const [suffix, format_name, video_codec] of [
      ["webm", "matroska,webm", "vp9"], ["mov", "mov,mp4", "hevc"], ["mp4", "mov,mp4", "h264"],
    ]) {
      assert.equal(validateVideo({ ...meta, format_name, video_codec }, "clip." + suffix, "", profile), null);
    }
    const original = limits.maxDurationS;
    try {
      limits.maxDurationS = original - 1;
      assert.ok(check({}));
    } finally {
      limits.maxDurationS = original;
    }
  }
});
