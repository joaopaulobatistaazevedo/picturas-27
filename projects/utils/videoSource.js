const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const axios = require("axios");
const { get_image_internal_url } = require("./imageStorage");
const { VIDEO_LIMITS, isVideoMedia, probeVideoFile, validateVideo } = require("./video");

function invalid(message) {
  return Object.assign(new Error(message), { status: 422 });
}

// Download to an isolated attempt. Do not trust metadata from upload after
// a role change, a configuration change, or a storage object replacement.
async function downloadSource(owner, project, source, destination, profile) {
  const video = isVideoMedia(source);
  const limit = VIDEO_LIMITS[profile];
  if (video && !limit) throw invalid("Video editing requires an account");
  const { data } = await get_image_internal_url(owner, project, "src", source.og_img_key);
  const response = await axios.get(data.url, { responseType: "stream", timeout: 30000 });
  const digest = crypto.createHash("sha256");
  let bytes = 0;
  await pipeline(response.data, async function* (stream) {
    for await (const chunk of stream) {
      bytes += chunk.length;
      if (video && bytes > limit.maxSizeMB * 1024 * 1024) throw invalid("File exceeds profile limits");
      digest.update(chunk);
      yield chunk;
    }
  }, fs.createWriteStream(destination, { flags: "wx" }));
  if (digest.digest("hex") !== source.og_sha256) throw invalid("Source changed. Upload the file again.");
  if (!video) return;
  const meta = await probeVideoFile(destination).catch(() => { throw invalid("Unreadable video file"); });
  const reason = validateVideo(meta, path.basename(source.og_uri), "", profile);
  if (reason) throw invalid(reason);
  return meta;
}

module.exports = { downloadSource };
