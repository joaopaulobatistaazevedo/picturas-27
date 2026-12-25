import { Scissors } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/axios";
import { isAxiosError } from "axios";
import { isVideo, type ProjectToolResponse } from "@/lib/projects";
import { useCurrentImage, useProjectInfo } from "@/providers/project-provider";
import { useSession } from "@/providers/session-provider";
import { Button } from "../ui/button";
import { ToolbarButton } from "./toolbar-button";

const PAGE_SIZE = 50;

type Cut = [number, number];
type ReviewInterval = [number, number, boolean];
type SilenceOptions = {
  profile: string;
  background_music: boolean;
  threshold_db: number;
  minimum_ms: number;
  margin_ms: number;
};
type SavedReview = {
  imgId?: string;
  analysisId?: string;
  cuts?: Cut[];
  intervals?: ReviewInterval[];
  confirmLargeCut?: boolean;
  options?: SilenceOptions;
};
type Analysis = {
  id: string;
  status: "pending" | "ready" | "failed" | "cancelled";
  options: SilenceOptions;
  error?: string;
  result?: { cuts: Cut[]; durationMs: number; reason: string | null; reviewAudio?: string };
};

type CutRowProps = {
  index: number;
  interval: ReviewInterval;
  onSelect: (index: number, selected: boolean) => void;
  onUpdate: (index: number, cut: Cut) => void;
  onListen: (cut: Cut) => void;
};

const CutRow = memo(function CutRow({
  index, interval, onSelect, onUpdate, onListen,
}: CutRowProps) {
  const [start, end, selected] = interval;
  const cut: Cut = [start, end];
  return (
    <div className="flex items-center gap-2">
      <input type="checkbox" aria-label={`Remove pause ${index + 1}`}
        checked={selected} onChange={(event) => onSelect(index, event.target.checked)} />
      {cut.map((value, endpoint) => (
        <input key={endpoint} type="number" step="1" min="0"
          aria-label={endpoint === 0 ? "Start in milliseconds" : "End in milliseconds"}
          className="w-24" value={value}
          onChange={(event) => {
            const updated: Cut = [...cut];
            updated[endpoint] = Number(event.target.value);
            onUpdate(index, updated);
          }} />
      ))}
      <span>ms</span>
      <button type="button" onClick={() => onListen(cut)}>Listen</button>
    </div>
  );
});

export default function SilenceTool({ disabled }: { disabled: boolean }) {
  const project = useProjectInfo();
  const image = useCurrentImage();
  const session = useSession();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState("balanced");
  const [backgroundMusic, setBackgroundMusic] = useState(false);
  const [threshold, setThreshold] = useState(-35);
  const [minimum, setMinimum] = useState(700);
  const [margin, setMargin] = useState(150);
  const player = useRef<HTMLAudioElement>(null);
  const stopAt = useRef(0);
  const [analysis, setAnalysis] = useState<Analysis>();
  const [pendingId, setPendingId] = useState<string>();
  const activeRequest = useRef<AbortController | null>(null);
  const [intervals, setIntervals] = useState<ReviewInterval[]>([]);
  const [page, setPage] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const owner = search.get("owner") ?? session.user._id;
  const share = search.get("share");
  const url = `/projects/${owner}/${project._id}/silence-analysis`;
  const imgId = image?._id ?? "";
  const savedReview = project.tools.find((tool) => tool.procedure === "remove_silence"
    && (tool.params as SavedReview).imgId === imgId)?.params as SavedReview | undefined;

  useEffect(() => {
    setAnalysis(undefined);
    setPendingId(undefined);
    setSubmitting(false);
    setIntervals([]);
    setPage(0);
    setError("");
    setConfirmed(false);
    return () => activeRequest.current?.abort();
  }, [imgId, project._id]);

  useEffect(() => {
    if (!open || !savedReview?.analysisId || !savedReview.cuts) return;
    const controller = new AbortController();
    api.get<Analysis>(`${url}/${savedReview.analysisId}`, {
      params: { owner, share }, signal: controller.signal,
      headers: { Authorization: `Bearer ${session.token}` },
    }).then(({ data }) => {
      if (controller.signal.aborted || data.status !== "ready" || !data.result) return;
      const restored = savedReview.intervals ?? savedReview.cuts?.map(
        ([start, end]): ReviewInterval => [start, end, true]) ?? [];
      setAnalysis(data);
      setIntervals(restored);
      setPage(0);
      setConfirmed(savedReview.confirmLargeCut === true);
      setProfile(data.options.profile);
      setBackgroundMusic(data.options.background_music);
      setThreshold(data.options.threshold_db);
      setMinimum(data.options.minimum_ms);
      setMargin(data.options.margin_ms);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not restore the saved review");
    });
    return () => controller.abort();
  }, [open, owner, savedReview, session.token, share, url]);

  useEffect(() => {
    if (!pendingId) return;
    let active = true;
    const controller = new AbortController();
    async function poll() {
      try {
        const { data } = await api.get<Analysis>(`${url}/${pendingId}`, {
          params: { owner, share }, signal: controller.signal,
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (!active) return;
        if (data.status === "pending") {
          timer = window.setTimeout(poll, 1000);
          return;
        }
        setPendingId(undefined);
        if (data.status === "ready" && data.result) {
          setAnalysis(data);
          setIntervals(data.result.cuts.map(([start, end]) => [start, end, true]));
          setPage(0);
          setConfirmed(false);
          setError("");
        } else if (data.status !== "cancelled") {
          setError(data.error || "Silence analysis failed");
        }
      } catch (error) {
        if (!active) return;
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status && status >= 400 && status < 500) {
          setPendingId(undefined);
          setError("Could not check the analysis");
        } else {
          setError("Could not check the analysis. Retrying…");
          timer = window.setTimeout(poll, 3000);
        }
      }
    }
    let timer = window.setTimeout(poll, 1000);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [owner, pendingId, session.token, share, url]);

  async function analyze() {
    const controller = new AbortController();
    activeRequest.current = controller;
    setSubmitting(true);
    setError("");
    try {
      const { data } = await api.post<Analysis>(url, {
        video: imgId, options: { profile, background_music: backgroundMusic,
          threshold_db: threshold, minimum_ms: minimum, margin_ms: margin },
      }, {
        params: { owner, share }, signal: controller.signal,
        headers: {
          Authorization: `Bearer ${session.token}`,
          "X-Project-Version": String(project.version),
        },
      });
      if (!controller.signal.aborted) setPendingId(data.id);
    } catch {
      if (!controller.signal.aborted) setError("Could not start the analysis");
    } finally {
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  async function cancelAnalysis() {
    if (!pendingId) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setSubmitting(true);
    try {
      const { data } = await api.delete<Analysis>(`${url}/${pendingId}`, {
        params: { owner, share }, signal: controller.signal,
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (controller.signal.aborted) return;
      if (data.status === "cancelled") {
        setPendingId(undefined);
        setError("");
      } else {
        setError("Analysis has already finished");
      }
    } catch {
      if (!controller.signal.aborted) setError("Could not cancel the analysis");
    } finally {
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  const selectCut = useCallback((index: number, selected: boolean) => {
    setIntervals((current) => current.map((interval, i) =>
      i === index ? [interval[0], interval[1], selected] : interval));
  }, []);
  const updateCut = useCallback((index: number, [start, end]: Cut) => {
    setIntervals((current) => current.map((interval, i) =>
      i === index ? [start, end, interval[2]] : interval));
  }, []);

  function goToPage(index: number) {
    setPage(index);
    if (list.current) list.current.scrollTop = 0;
  }
  const listen = useCallback((cut: Cut) => {
    const audio = player.current;
    if (!audio) return;
    stopAt.current = cut[1] / 1000 + 1;
    audio.currentTime = Math.max(0, cut[0] / 1000 - 1);
    audio.play().catch(() => setError("Could not play this interval"));
  }, []);

  if (!image || !isVideo(image)) return null;

  const selected = intervals.filter(([, , checked]) => checked)
    .map(([start, end]): Cut => [start, end]);
  const pageCount = Math.ceil(intervals.length / PAGE_SIZE);
  const pageStart = page * PAGE_SIZE;
  const pageEnd = Math.min(pageStart + PAGE_SIZE, intervals.length);
  const optionsChanged = !!analysis && JSON.stringify(analysis.options) !== JSON.stringify({
    profile, background_music: backgroundMusic, threshold_db: threshold,
    minimum_ms: minimum, margin_ms: margin,
  });
  const removed = selected.reduce((sum, [start, end]) => sum + end - start, 0);
  const invalid = intervals.some(([start, end], index) =>
    !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
    start < (intervals[index - 1]?.[1] ?? 0) || end <= start ||
    end > (analysis?.result?.durationMs ?? 0)) || removed >= (analysis?.result?.durationMs ?? Infinity);
  const largeCut = removed * 5 > (analysis?.result?.durationMs ?? 0) * 4;
  return (
    <ToolbarButton
      icon={Scissors} label="Remove silence" open={open} setOpen={setOpen}
      disabled={disabled} saveDisabled={submitting || !!pendingId || invalid || !selected.length || (largeCut && !confirmed) || optionsChanged}
      matchTool={(tool: ProjectToolResponse) => tool.procedure === "remove_silence"
        && (tool.params as { imgId?: string }).imgId === imgId}
      tool={{ procedure: "remove_silence", params: {
        imgId, analysisId: analysis?.id, cuts: selected, intervals, confirmLargeCut: confirmed,
        options: analysis?.options,
      } }}
    >
      <div className="space-y-2 p-2" onKeyDown={(event) => event.stopPropagation()}>
        <label className="block">
          Profile
          <select className="ml-2" value={profile} onChange={(event) => {
            const value = event.target.value;
            setProfile(value);
            const preset = value === "gentle" ? [-40, 1000, 250]
              : value === "balanced" ? [-35, 700, 150] : [-30, 400, 80];
            setThreshold(preset[0]);
            setMinimum(preset[1]);
            setMargin(preset[2]);
          }}>
            <option value="gentle">Gentle</option>
            <option value="balanced">Balanced</option>
            <option value="aggressive">Aggressive</option>
          </select>
        </label>
        <label className="block">
          <input type="checkbox" checked={backgroundMusic}
            onChange={(event) => setBackgroundMusic(event.target.checked)} />
          {" "}Background music
        </label>
        {!backgroundMusic && <label className="block">Threshold {threshold} dBFS
          <input type="range" min="-60" max="-20" value={threshold}
            onChange={(event) => setThreshold(Number(event.target.value))} />
        </label>}
        <label className="block">Minimum pause {minimum} ms
          <input type="range" min="300" max="5000" step="10" value={minimum}
            onChange={(event) => setMinimum(Number(event.target.value))} />
        </label>
        <label className="block">Margin {margin} ms
          <input type="range" min="0" max="1000" step="10" value={margin}
            onChange={(event) => setMargin(Number(event.target.value))} />
        </label>
        <Button type="button" disabled={submitting || !!pendingId} onClick={analyze}>Analyze</Button>
        {(submitting || pendingId) && <p role="status">Analyzing audio…</p>}
        {pendingId && <Button type="button" variant="outline" disabled={submitting}
          onClick={cancelAnalysis}>Cancel analysis</Button>}
        {error && <p role="alert">{error}</p>}
        {optionsChanged && <p role="alert">Settings changed. Analyze again before saving this review.</p>}
        {analysis?.result && (
          <>
            <p aria-live="polite" data-testid="silence-savings">{removed / 1000} s selected for removal</p>
            {invalid && <p role="alert">Check the order, limits and duration of the selected cuts.</p>}
            <audio ref={player} preload="none" src={analysis.result.reviewAudio
              ? "data:audio/mpeg;base64," + analysis.result.reviewAudio : image.url}
              onTimeUpdate={(event) => {
                if (event.currentTarget.currentTime >= stopAt.current) event.currentTarget.pause();
              }} />
            {analysis.result.reason === "mostly_silent" && <p>Most of the video is silent.</p>}
            {analysis.result.reason === "no_pauses" && <p>No pauses matched this profile.</p>}
            <div ref={list} className="max-h-56 overflow-y-auto">
              {intervals.slice(pageStart, pageEnd).map((interval, offset) => {
                const index = pageStart + offset;
                return <CutRow key={index} index={index} interval={interval}
                  onSelect={selectCut} onUpdate={updateCut} onListen={listen} />;
              })}
            </div>
            {intervals.length > PAGE_SIZE && (
              <nav aria-label="Pause pages" className="flex items-center justify-between gap-2">
                <Button type="button" variant="outline" disabled={page === 0}
                  onClick={() => goToPage(page - 1)}>Previous pauses</Button>
                <select aria-label="Pause page" value={page}
                  onChange={(event) => goToPage(Number(event.target.value))}>
                  {Array.from({ length: pageCount }, (_, index) => (
                    <option key={index} value={index}>
                      {index * PAGE_SIZE + 1}–{Math.min((index + 1) * PAGE_SIZE, intervals.length)} of {intervals.length}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="outline" disabled={pageEnd === intervals.length}
                  onClick={() => goToPage(page + 1)}>Next pauses</Button>
              </nav>
            )}
            {largeCut && <label>
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              {" "}Confirm removal of more than 80%
            </label>}
          </>
        )}
      </div>
    </ToolbarButton>
  );
}
