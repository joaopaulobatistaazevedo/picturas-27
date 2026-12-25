import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { ManualMask, ReviewAction, anonymizationExportClient } from "@/lib/projects";

type Point = [number, number];
function point(event: PointerEvent<HTMLDivElement>): Point {
  const box = event.currentTarget.getBoundingClientRect();
  return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height].map((n) =>
    Math.max(0, Math.min(1, n)),
  ) as Point;
}

export default function AnonymizationReview({
  requestId,
  source,
  revision,
  duration,
  initial,
  draft,
  submit,
  busy,
}: {
  requestId: string;
  source: string;
  revision: string;
  duration: number;
  initial: ManualMask[];
  draft: ReturnType<typeof anonymizationExportClient>["draft"];
  submit: (action: ReviewAction) => void;
  busy: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [watched, setWatched] = useState(false);
  const [watchedPercent, setWatchedPercent] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [origin, setOrigin] = useState<Point>();
  const [cursor, setCursor] = useState<Point>();
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(duration);
  const [masks, setMasks] = useState(initial);
  const dirty = JSON.stringify(initial) !== JSON.stringify(masks);
  useEffect(() => {
    const controller = new AbortController();
    let blob = "";
    draft(requestId, source, revision, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          blob = URL.createObjectURL(data);
          setUrl(blob);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [requestId, source, revision, draft]);
  if (failed) return <p role="alert">Cannot load this draft. Reopen the review to retry.</p>;
  if (!url) return <p>Loading private video…</p>;
  const valid = start >= 0 && start < end && end <= duration;
  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!origin || !valid) return;
    const [x, y] = point(event);
    if (x !== origin[0] && y !== origin[1]) {
      setMasks([
        ...masks,
        [
          Math.min(origin[0], x),
          Math.min(origin[1], y),
          Math.abs(origin[0] - x),
          Math.abs(origin[1] - y),
          start,
          end,
        ],
      ]);
      setDrawing(false);
      setConfirmed(false);
    }
    setOrigin(undefined);
  }
  function updatePlayback(v: HTMLVideoElement) {
    if (!Number.isFinite(v.duration) || v.duration <= 0) return;
    const played = v.played;
    const complete = played.length === 1 && played.start(0) < 0.05
      && played.end(0) >= v.duration - 0.05;
    let seconds = 0;
    for (let index = 0; index < played.length; index += 1) {
      seconds += played.end(index) - played.start(index);
    }
    setWatchedPercent(complete ? 100 : Math.min(99, Math.floor(100 * seconds / v.duration)));
    setWatched(complete);
    if (!complete) setConfirmed(false);
  }

  return (
    <div className="space-y-2 py-2 [&_button]:underline [&_button:disabled]:opacity-50">
      <p>
        Detection can miss faces or plates. Watch the entire video and cover any missed areas before
        publishing.
      </p>
      <div className="relative mx-auto w-fit max-w-full">
        <video
          ref={video}
          className="block max-h-[35vh] max-w-full"
          controls={!drawing}
          playsInline
          src={url}
          onError={() => setFailed(true)}
          onTimeUpdate={({ currentTarget }) => updatePlayback(currentTarget)}
          onEnded={({ currentTarget }) => updatePlayback(currentTarget)}
        />
        {drawing && (
          <div
            aria-label="Draw mask on video"
            className="absolute inset-0 touch-none cursor-crosshair"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              setOrigin(point(event));
              setCursor(point(event));
            }}
            onPointerMove={(event) => setCursor(point(event))}
            onPointerCancel={() => setOrigin(undefined)}
            onPointerUp={finish}
          >
            {origin && cursor && (
              <div
                className="pointer-events-none absolute border border-white bg-black/70"
                style={{
                  left: Math.min(origin[0], cursor[0]) * 100 + "%",
                  top: Math.min(origin[1], cursor[1]) * 100 + "%",
                  width: Math.abs(origin[0] - cursor[0]) * 100 + "%",
                  height: Math.abs(origin[1] - cursor[1]) * 100 + "%",
                }}
              />
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <label>
          From (s){" "}
          <input
            className="w-20 border"
            type="number"
            step="any"
            min={0}
            max={duration}
            value={Number.isFinite(start) ? start : ""}
            onChange={(e) => setStart(e.target.valueAsNumber)}
          />
        </label>
        <label>
          To (s){" "}
          <input
            className="w-20 border"
            type="number"
            step="any"
            min={0}
            max={duration}
            value={Number.isFinite(end) ? end : ""}
            onChange={(e) => setEnd(e.target.valueAsNumber)}
          />
        </label>
        <button
          type="button"
          disabled={busy || masks.length >= 100 || (!drawing && !valid)}
          onClick={() => {
            video.current?.pause();
            setDrawing(!drawing);
            setOrigin(undefined);
          }}
        >
          {drawing ? "Cancel drawing" : "Draw mask"}
        </button>
      </div>
      {drawing && <p>Drag a rectangle over the video to add a solid black mask.</p>}
      {masks.map((mask, index) => (
        <div key={index}>
          Mask {index + 1} · {mask[4]}–{mask[5]} s{" "}
          <button type="button" disabled={busy} onClick={() => setMasks(masks.filter((_, i) => i !== index))}>
            Remove
          </button>
        </div>
      ))}
      {dirty ? (
        <button type="button" disabled={busy || drawing} onClick={() => submit({ action: "correct", masks })}>
          Apply corrections and review again
        </button>
      ) : (
        <>
          <p>Draft playback: {watchedPercent}% reviewed</p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!watched || drawing}
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            I reviewed the entire video for missed areas.
          </label>
          <button
            type="button"
            disabled={busy || drawing || !confirmed}
            onClick={() => submit({ action: "approve", reviewed: true })}
          >
            Approve reviewed video
          </button>
        </>
      )}
    </div>
  );
}
