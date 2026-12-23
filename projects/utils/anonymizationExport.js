const { anonymizationFingerprints, fingerprint } = require("./anonymization");
const { isVideoMedia, unsupportedVideoTools, validateAnonymizationTools,
  validateFrameExtraction, videoPipeline, imageTools } = require("./video");

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function exportPlan(project, profile) {
  if (!["free", "premium"].includes(profile)) throw problem(403, "Video editing requires an account");
  if (project.tools.some(tool => tool.procedure === "concatenate"))
    throw problem(422, "Review videos separately before joining them");
  const invalid = validateFrameExtraction(project.tools) || validateAnonymizationTools(project.tools);
  if (invalid || unsupportedVideoTools(project).length) throw problem(422, invalid || "Unsupported video pipeline");
  const stage = project.tools.find(tool => tool.procedure === "anonymize_video");
  if (!stage) throw problem(409, "Add video anonymization before exporting");
  const images = imageTools(project);
  const items = project.imgs.flatMap(source => {
    const sourceId = String(source._id);
    const video = isVideoMedia(source);
    if (!video && !images.length) return [];
    const tools = video ? videoPipeline(project, sourceId)
      : images.map(({ procedure, params }) => ({ procedure, params }));
    const snapshot = video ? anonymizationFingerprints({
      sourceId, sourceKey: source.og_img_key, sourceHash: source.og_sha256,
      tools: project.tools, position: stage.position, options: stage.params,
    }) : { sourceKey: source.og_img_key, sourceHash: source.og_sha256,
      prefixFingerprint: fingerprint(tools), optionsFingerprint: fingerprint(null) };
    return [{ source, sourceId, video, tools, snapshot, cost: video ? tools.length : 0 }];
  });
  const units = items.filter(item => item.cost).map(({ sourceId, cost }) => ({ source: sourceId, cost }));
  if (!units.length) throw problem(422, "Add a video before exporting");
  const confirmation = fingerprint(items.filter(item => item.video)
    .map(({ sourceId, snapshot, tools }) => ({ sourceId, ...snapshot, tools }))
    .sort((a, b) => a.sourceId.localeCompare(b.sourceId)));
  return { items, units, confirmation, cost: units.reduce((sum, item) => sum + item.cost, 0) };
}

function requireConfirmation(plan, confirmation) {
  if (confirmation !== plan.confirmation) throw problem(409, "The video or its effects changed. Review and confirm again.");
}

function validAnonymizationOutcome(metadata, classes, expectedModels) {
  const { outcome, counts } = metadata || {};
  if (!Array.isArray(classes) || !classes.length || !counts || typeof counts !== "object"
      || Array.isArray(counts) || Object.keys(counts).length !== classes.length
      || !classes.every(target => Object.hasOwn(counts, target)
        && Number.isSafeInteger(counts[target]) && counts[target] >= 0)) return false;
  if (expectedModels && !classes.every(target => typeof expectedModels[target] === "string"
    && metadata.models?.[target] === expectedModels[target])) return false;
  return outcome === (classes.some(target => counts[target] > 0) ? "masked" : "no_targets");
}

module.exports = { exportPlan, requireConfirmation, problem, validAnonymizationOutcome };
