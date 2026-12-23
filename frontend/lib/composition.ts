import { isVideo, type SingleProject } from "./projects";

export function joinEstimate(project: SingleProject, ids: string[]) {
  const videos = project.imgs.filter(isVideo);
  const saved = project.tools.find((t) => t.procedure === "concatenate");
  let duration = 0;
  let cost = 1;
  for (const video of videos) {
    const chosen = ids.includes(video._id);
    let seconds = video.video?.duration ?? 0;
    for (const tool of project.tools) {
      if (tool.procedure === "concatenate") continue;
      const p = tool.params as {
        imgId?: string;
        start?: number;
        end?: number;
        factor?: number;
        cuts?: number[][];
      };
      if (["trim","speed","remove_silence"].includes(tool.procedure) && p.imgId && p.imgId !== video._id) continue;
      const after = saved ? tool.position > saved.position : tool.procedure === "extract_frames";
      if (!chosen || !after || video._id === ids[0]) cost++;
      if (tool.procedure === "trim") seconds = (p.end ?? seconds) - (p.start ?? 0);
      if (tool.procedure === "speed") seconds /= p.factor ?? 1;
      if (tool.procedure === "remove_silence") for (const [a, b] of p.cuts ?? []) seconds -= (b - a) / 1000;
    }
    if (chosen) duration += seconds;
  }
  return {duration,cost};
}
