const { fingerprint: digest } = require("./anonymization");
const {
  isVideoMedia,
  validateVideo,
  videoPipeline,
  imageTools,
  VIDEO_LIMITS,
  validateFrameExtraction,
  unsupportedVideoTools,
} = require("./video");

const isJoin = (t) => t.procedure === "concatenate";
const referenced = (p, id) => p.tools.some((t) => isJoin(t) && t.params?.sourceIds?.includes(String(id)));
const problem = (status, message) => Object.assign(new Error(message), { status });

function plan(project, profile, confirm = false) {
  const limits = VIDEO_LIMITS[profile];
  if (!["free", "premium"].includes(profile)) throw problem(403, "Video editing requires an account");
  const tools = [...project.tools].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const positions = tools.map((t) => t.position).filter((p) => p != null);
  if (new Set(positions).size !== positions.length) throw problem(400, "Ambiguous tool positions");
  const index = tools.findIndex(isJoin);
  if (
    tools.filter(isJoin).length !== 1 ||
    validateFrameExtraction(tools) ||
    unsupportedVideoTools(project).length
  )
    throw problem(400, "Check the join and terminal extraction order");
  if (tools.some((t) => t.procedure === "anonymize_video"))
    throw problem(503, "Review videos separately before joining them");
  const entry = tools[index],
    ids = entry.params?.sourceIds;
  if (
    !Array.isArray(ids) ||
    ids.some((id) => typeof id !== "string" || !id) ||
    new Set(ids).size !== ids.length
  )
    throw problem(400, "Choose distinct clips");
  if (ids.length < 2 || ids.length > (profile === "premium" ? 20 : 5))
    throw problem(422, "Check the clip count for your profile");
  const suffix = tools.slice(index + 1);
  const individual = (t) => ["trim", "speed", "remove_silence"].includes(t.procedure);
  if (suffix.some((t) => individual(t) && (!t.params?.imgId || ids.includes(String(t.params.imgId)))))
    throw problem(400, "Apply clip edits before joining");
  const suffixSteps = videoPipeline({ tools: suffix.filter((t) => !individual(t)) });
  const media = new Map(project.imgs.map((i) => [String(i._id), i]));
  function snapshot(id, steps) {
    const item = media.get(id);
    if (!item || !item.og_sha256 || !item.og_img_key) throw problem(422, "Source unavailable");
    if (isVideoMedia(item)) {
      const error = validateVideo(item.video || {}, item.og_uri, "", profile);
      if (error) throw problem(422, error);
    }
    return { sourceId: id, key: item.og_img_key, hash: item.og_sha256, tools: steps };
  }
  let duration = 0;
  const sourceSnapshots = ids.map((id) => {
    const item = media.get(id);
    if (!item || !isVideoMedia(item)) throw problem(422, "Choose project videos only");
    const steps = videoPipeline({ tools: tools.slice(0, index) }, id);
    const source = snapshot(id, steps);
    let seconds = item.video.duration;
    for (const { procedure, params } of steps) {
      if (procedure === "trim") seconds = (params.end ?? seconds) - (params.start ?? 0);
      if (procedure === "speed") seconds /= params.factor;
      if (procedure === "remove_silence") for (const [a, b] of params.cuts || []) seconds -= (b - a) / 1000;
    }
    duration += seconds;
    return source;
  });
  const sourceFingerprints = sourceSnapshots.map((s) => digest([profile, s]));
  if (confirm)
    entry.params = { sourceIds: ids, sourceFingerprints, confirmedProjectVersion: project.version };
  else if (JSON.stringify(entry.params.sourceFingerprints) !== JSON.stringify(sourceFingerprints))
    throw problem(409, "The clips or edits changed. Confirm your selection again.");
  if (!(duration > 0 && duration <= limits.maxDurationS))
    throw problem(422, "Joined duration exceeds your profile limit");
  const outputs = [
    {
      outputId: "composition",
      kind: suffixSteps.at(-1)?.procedure === "extract_frames" ? "frames" : "composition",
      sourceIds: ids,
      sourceSnapshots,
      suffixSteps,
      cost: 1 + suffixSteps.length + sourceSnapshots.reduce((n, s) => n + s.tools.length, 0),
    },
  ];
  for (const [id, item] of media) {
    if (ids.includes(id)) continue;
    const video = isVideoMedia(item);
    const steps = video
      ? videoPipeline({ tools: tools.filter((t) => !isJoin(t)) }, id)
      : imageTools(project).map(({ procedure, params }) => ({ procedure, params }));
    if (!steps.length) continue;
    outputs.push({
      outputId: id,
      kind: !video ? "image" : steps.at(-1).procedure === "extract_frames" ? "frames" : "video",
      sourceIds: [id],
      sourceSnapshots: [snapshot(id, steps)],
      suffixSteps: [],
      cost: video ? steps.length : 0,
    });
  }
  return {
    outputs,
    duration,
    planFingerprint: digest([profile, outputs]),
    cost: outputs.reduce((n, o) => n + o.cost, 0),
  };
}
module.exports = { isJoin, referenced, plan, problem };
