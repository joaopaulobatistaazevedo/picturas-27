import { joinEstimate } from "@/lib/composition";
import { useState } from "react";
import { Film } from "lucide-react";
import { isVideo } from "@/lib/projects";
import { useProjectInfo } from "@/providers/project-provider";
import { ToolbarButton } from "./toolbar-button";

export default function ConcatenateTool({ disabled, premium }: { disabled: boolean; premium: boolean }) {
  const project = useProjectInfo();
  const videos = project.imgs.filter(isVideo);
  const max = premium ? 20 : 5;
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const saved = project.tools.find((t) => t.procedure === "concatenate");
  const ordered = [
    ...ids.flatMap((id) => videos.filter((v) => v._id === id)),
    ...videos.filter((v) => !ids.includes(v._id)),
  ];
  const {duration,cost} = joinEstimate(project,ids);
  function move(i: number, delta: number) {
    const next = [...ids];
    [next[i], next[i + delta]] = [next[i + delta], next[i]];
    setIds(next);
  }
  return (
    <ToolbarButton
      open={open}
      setOpen={(value) => {
        if (value) setIds((saved?.params as { sourceIds?: string[] })?.sourceIds ?? []);
        setOpen(value);
      }}
      icon={Film}
      label="Join videos"
      disabled={disabled}
      saveDisabled={ids.length < 2 || ids.length > max}
      tool={{ procedure: "concatenate", params: { sourceIds: ids } }}
    >
      <p className="text-sm">Select 2–{max} clips. The first sets size and frame rate.</p>
      <div className="max-h-64 overflow-auto">
        {ordered.map((v, i) => (
          <div key={v._id} className="flex items-center gap-2 py-1 text-xs">
            <input
              type="checkbox"
              aria-label={v.name}
              checked={i < ids.length}
              disabled={i >= ids.length && ids.length >= max}
              onChange={(e) => setIds(e.target.checked ? [...ids, v._id] : ids.filter((id) => id !== v._id))}
            />
            <video
              data-clip
              muted
              preload="metadata"
              className="w-14 h-10 object-contain"
              src={v.url + "#t=0.01"}
            />
            <div className="w-36 truncate">
              {i < ids.length && i + 1 + ". "}
              {v.name}
              <br />
              {v.video?.duration.toFixed(2)} s · <span>{v.video?.audio_codec ? "Audio" : "No audio"}</span>
            </div>
            {i < ids.length && (
              <>
                <button aria-label={"Move " + v.name + " up"} disabled={!i} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  aria-label={"Move " + v.name + " down"}
                  disabled={i === ids.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <strong>
        {duration.toFixed(2)} s · {cost} operation{cost === 1 ? "" : "s"}
      </strong>
      <button className="ml-3 text-xs" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </ToolbarButton>
  );
}
