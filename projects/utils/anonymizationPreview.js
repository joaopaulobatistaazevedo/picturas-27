const { VIDEO_LIMITS, isVideoMedia, unsupportedVideoTools, videoPipeline } = require("./video");
const { fingerprint, anonymizationFingerprints } = require("./anonymization");

function previewSnapshot(project, source, profile) {
  if (!isVideoMedia(source)) throw Object.assign(new Error("Select a project video"), { status: 404 });
  if (!VIDEO_LIMITS[profile]) throw Object.assign(new Error("Video editing requires an account"), { status: 403 });
  if (unsupportedVideoTools(project).length) {
    throw Object.assign(new Error("The pipeline contains effects unavailable for video"), { status: 422 });
  }
  const stage = project.tools.find(tool => tool.procedure === "anonymize_video");
  const sourceId = String(source._id);
  const tools = videoPipeline(project, sourceId);
  return {
    ...anonymizationFingerprints({ sourceId, sourceKey: source.og_img_key, sourceHash: source.og_sha256,
      tools: project.tools, position: stage.position, options: stage.params }),
    pipelineFingerprint: fingerprint(tools),
    tools,
  };
}

function previewOutput(message) {
  const { output, metadata } = message;
  if (message.status !== "success" || metadata?.anonymization?.outcome !== "preview"
    || !["video", "image"].includes(output?.type) || typeof output.imageURI !== "string") return null;
  return output;
}

module.exports = { previewSnapshot, previewOutput };
