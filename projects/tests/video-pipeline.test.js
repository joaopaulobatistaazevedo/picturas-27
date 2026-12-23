const test = require('node:test');
const assert = require('node:assert/strict');
const { imageTools, videoPipeline, videoOps, unsupportedVideoTools, validateVideo, VIDEO_LIMITS } = require('../utils/video');

test('captions apply to all videos, while images skip them and trim stays targeted', () => {
  const project = {
    imgs: [{ _id: 'a', media_type: 'video' }, { _id: 'b', media_type: 'video' }, { _id: 'c', media_type: 'image' }],
    tools: [
      { position: 2, procedure: 'subtitles', params: {} },
      { position: 0, procedure: 'brightness', params: { brightness: 0.5 } },
      { position: 1, procedure: 'trim', params: { imgId: 'a', start: 0, end: 2 } },
    ],
  };
  assert.deepEqual(imageTools(project).map(t => t.procedure), ['brightness']);
  assert.deepEqual(videoPipeline(project, 'a').map(t => t.procedure), ['brightness', 'trim', 'subtitles']);
  assert.deepEqual(videoPipeline(project, 'b').map(t => t.procedure), ['brightness', 'subtitles']);
  assert.equal(videoOps(project), 5);
  assert.deepEqual(unsupportedVideoTools(project), []);
  project.tools = [project.tools[0]];
  assert.deepEqual(imageTools(project), []);
  assert.equal(videoOps(project), 2);
});

test("anonymization runs before frame extraction and does not change ordinary image effects", () => {
  const project = { imgs: [{ _id: "a", media_type: "video" }], tools: [
    { position: 2, procedure: "extract_frames", params: { count: 2 } },
    { position: 1, procedure: "anonymize_video", params: { classes: ["plates"], method: "mosaic", intensity: "high" } },
    { position: 0, procedure: "rotate", params: { angle: 90 } },
  ] };
  assert.deepEqual(videoPipeline(project, "a").map(tool => tool.procedure), ["rotate", "anonymize_video", "extract_frames"]);
  assert.deepEqual(imageTools(project).map(tool => tool.procedure), ["rotate"]);
  assert.equal(videoOps(project), 3);
});

test("checks container, codec, duration, byte limit and dimensions for anonymization sources", () => {
  const meta = { format_name: "mov,mp4", video_codec: "h264", duration: VIDEO_LIMITS.free.maxDurationS,
    width: 1920, height: 1080, size_bytes: VIDEO_LIMITS.free.maxSizeMB * 1024 * 1024 };
  assert.equal(validateVideo(meta, "clip.mp4", "", "free"), null);
  assert.equal(validateVideo({ ...meta, video_codec: "vp9", format_name: "matroska,webm" }, "clip.webm", "", "premium"), null);
  assert.match(validateVideo(meta, "clip.mp4", "", "anonymous"), /Anonymous/);
  assert.match(validateVideo({ ...meta, video_codec: "unknown" }, "clip.mp4", "", "free"), /codec/);
  assert.match(validateVideo({ ...meta, format_name: "avi" }, "clip.mp4", "", "free"), /container/);
  assert.match(validateVideo({ ...meta, duration: meta.duration + 1 }, "clip.mp4", "", "free"), /profile limit/);
  assert.match(validateVideo({ ...meta, size_bytes: meta.size_bytes + 1 }, "clip.mp4", "", "free"), /profile limit/);
  assert.match(validateVideo({ ...meta, width: 1921 }, "clip.mp4", "", "free"), /Resolution/);
});
