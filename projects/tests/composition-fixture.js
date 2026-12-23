function fixture(count = 2) {
  const imgs = Array.from({ length: count }, (_, i) => ({
    _id: String(i),
    og_uri: i + ".mp4",
    og_sha256: "hash",
    og_img_key: "key",
    media_type: "video",
    video: { duration: 1, width: 160, height: 90, video_codec: "h264", format_name: "mp4", size_bytes: 500 },
  }));
  return {
    version: 1,
    imgs,
    tools: [{ procedure: "concatenate", params: { sourceIds: imgs.map((i) => i._id) } }],
  };
}
module.exports={fixture};
