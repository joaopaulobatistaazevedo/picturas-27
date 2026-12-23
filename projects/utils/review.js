const { isDeepStrictEqual } = require("node:util");
const { videoPipeline, isVideoMedia } = require("./video");
const { makeToolsFingerprint } = require("./cacheKey");

const PROFILES = {
  gentle: [-40, 1000, 250],
  balanced: [-35, 700, 150],
  aggressive: [-30, 400, 80],
};

function normalizeOptions(input = {}) {
  const fail = () => { throw Object.assign(new Error("Invalid silence analysis options"), { status: 422 }); };
  if (!input || Array.isArray(input) || typeof input !== "object") fail();
  const { profile = "balanced", background_music = false } = input;
  if (typeof profile !== "string" || !Object.hasOwn(PROFILES, profile)) fail();
  const [threshold, minimum, margin] = PROFILES[profile];
  const { threshold_db = threshold, minimum_ms = minimum, margin_ms = margin } = input;
  const options = { profile, background_music, threshold_db, minimum_ms, margin_ms };
  if (Object.keys(input).some(key => !Object.hasOwn(options, key))
      || typeof background_music !== "boolean"
      || !Number.isFinite(threshold_db) || threshold_db < -60 || threshold_db > -20
      || !Number.isSafeInteger(minimum_ms) || minimum_ms < 300 || minimum_ms > 5000
      || !Number.isSafeInteger(margin_ms) || margin_ms < 0 || margin_ms > 1000) fail();
  return options;
}

function analysisPrefix(project, video) {
  const current = videoPipeline(project, video);
  const position = current.findIndex(t => ["remove_silence", "extract_frames"].includes(t.procedure));
  return position < 0 ? current : current.slice(0, position);
}

function matchesTimeline(project, analysis) {
  const source = project.imgs.find(img => String(img._id) === analysis.video && isVideoMedia(img));
  return !!source && source.og_img_key === analysis.sourceKey
    && (!analysis.sourceHash || source.og_sha256 === analysis.sourceHash)
    && analysis.prefix === makeToolsFingerprint(analysisPrefix(project, analysis.video));
}

function matchesOptions(params, analysis) {
  return params.options === undefined || isDeepStrictEqual(analysis.options, params.options);
}

function validateSelection(params, duration) {
  if (!Array.isArray(params.cuts) || !params.cuts.length || params.cuts.length > 2000) {
    return "Select between 1 and 2000 cuts";
  }
  const hasSelection = params.intervals !== undefined;
  const intervals = hasSelection ? params.intervals : params.cuts;
  if (!Array.isArray(intervals) || intervals.length > 2000) return "Invalid review";
  const selected = [];
  let previous = 0;
  let removed = 0;
  for (const cut of intervals) {
    if (!Array.isArray(cut) || cut.length !== (hasSelection ? 3 : 2)
        || !Number.isSafeInteger(cut[0]) || !Number.isSafeInteger(cut[1])
        || (hasSelection && typeof cut[2] !== "boolean")
        || cut[0] < previous || cut[1] <= cut[0] || cut[1] > duration) {
      return "Invalid cut intervals";
    }
    previous = cut[1];
    if (!hasSelection || cut[2]) {
      selected.push([cut[0], cut[1]]);
      removed += cut[1] - cut[0];
    }
  }
  if (!isDeepStrictEqual(selected, params.cuts)) return "Selection does not match the reviewed intervals";
  if (removed >= duration || (removed * 5 > duration * 4 && params.confirmLargeCut !== true)) {
    return "Check the selected cuts and confirm removal above 80%";
  }
  return null;
}

async function validateSilenceTools(project, tools, onlyVideo) {
  const SilenceAnalysis = require("../models/silenceAnalysis");
  const seen = new Set();
  for (const tool of tools.filter(item => item.procedure === "remove_silence")) {
    const params = tool.params || {};
    if (onlyVideo && params.imgId !== onlyVideo) continue;
    if (typeof params.imgId !== "string" || typeof params.analysisId !== "string") {
      return "Select a reviewed video analysis";
    }
    if (seen.has(params.imgId)) return "Only one silence review per video is allowed";
    seen.add(params.imgId);
    const analysis = await SilenceAnalysis.findOne({
      _id: params.analysisId, owner: String(project.user_id), project: String(project._id),
      video: params.imgId, status: "ready",
    }).select("-result.reviewAudio");
    if (!analysis || !matchesTimeline({ imgs: project.imgs, tools }, analysis)) {
      return "The video timeline changed. Analyze its pauses again.";
    }
    if (!matchesOptions(params, analysis)) {
      return "Analysis settings changed. Analyze the video again.";
    }
    const error = validateSelection(params, analysis.result.durationMs);
    if (error) return error;
  }
  return null;
}

module.exports = { normalizeOptions, analysisPrefix, matchesTimeline, matchesOptions,
  validateSelection, validateSilenceTools };
