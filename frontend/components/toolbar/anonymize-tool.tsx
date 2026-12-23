import AnonymizationReview from "./anonymization-review";
import { ScanFace } from "lucide-react";
import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { isVideo } from "@/lib/projects";
import type { AnonymizeVideoParams } from "@/lib/tool-types";
import {
  useAnonymizationExport,
  useCurrentImage,
  useProjectInfo,
  useUnsavedChanges,
} from "@/providers/project-provider";
import { ToolbarButton } from "./toolbar-button";

const defaults: AnonymizeVideoParams = { classes: ["faces", "plates"], method: "mosaic", intensity: "high" };
const classes = ["faces", "plates"] as const;

export default function AnonymizeTool({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [params, setParams] = useState(defaults);
  const project = useProjectInfo();
  const selected = useCurrentImage();
  const { hasUnsavedChanges, setHasUnsavedChanges } = useUnsavedChanges();
  const exportFlow = useAnonymizationExport();
  const [confirmation, setConfirmation] = useState<{
    confirmation: string;
    cost: number;
    requestId: string;
  }>();
  const [active, setActive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = project.tools.find((tool) => tool.procedure === "anonymize_video");

  const reviews = exportFlow.state?.results.filter((item) => item.status === "review") ?? [];
  const current = reviews.find((item) => item.sourceId === active) ?? reviews[0];

  useEffect(() => {
    if (open) setParams(saved ? (saved.params as AnonymizeVideoParams) : defaults);
  }, [open, saved]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("open-anonymization-review", show);
    return () => window.removeEventListener("open-anonymization-review", show);
  }, []);

  function update(changes: Partial<AnonymizeVideoParams>) {
    setParams((previous) => ({ ...previous, ...changes }));
    setHasUnsavedChanges(true);
    setConfirmation(undefined);
  }

  async function exportAction(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 409) {
        setConfirmation(undefined);
        setError("The export changed. Review the current selection and confirm again.");
      } else {
        setError(
          isAxiosError(failure) && typeof failure.response?.data?.message === "string"
            ? failure.response.data.message
            : "Could not complete the export request.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ToolbarButton
      open={open}
      setOpen={setOpen}
      icon={ScanFace}
      label="Anonymize video"
      disabled={disabled}
      saveDisabled={!params.classes.length}
      previewDisabled={!params.classes.length || !isVideo(selected ?? undefined)}
      tool={{ procedure: "anonymize_video", params }}
    >
      <div className="space-y-3 max-h-[65vh] overflow-y-auto">
        <fieldset className="space-y-1">
          <legend>What to mask</legend>
          {classes.map((target) => (
            <label key={target} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={params.classes.includes(target)}
                onChange={(event) =>
                  update({
                    classes: event.target.checked
                      ? [...params.classes, target]
                      : params.classes.filter((value) => value !== target),
                  })
                }
              />
              {target === "faces" ? "Faces" : "License plates"}
            </label>
          ))}
        </fieldset>
        <label className="flex justify-between gap-2">
          Mask
          <select
            value={params.method}
            onChange={(event) => update({ method: event.target.value as AnonymizeVideoParams["method"] })}
          >
            <option value="mosaic">Mosaic</option>
            <option value="gaussian">Blur</option>
          </select>
        </label>
        <label className="flex justify-between gap-2">
          Intensity
          <select
            value={params.intensity}
            onChange={(event) =>
              update({ intensity: event.target.value as AnonymizeVideoParams["intensity"] })
            }
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          {project.anonymizationExportAvailable
            ? "Preview shows a short excerpt without using export quota."
            : "Evaluation preview only. It shows a short excerpt and does not use export quota."}
        </p>
        {project.anonymizationExportAvailable && saved && (
          <div className="space-y-2" aria-live="polite">
            {exportFlow.state && !exportFlow.state.done && (
              <p className="text-xs">
                Review before {new Date(exportFlow.state.deadline).toLocaleString()}. Unapproved drafts expire
                automatically.
              </p>
            )}
            {exportFlow.state?.results.map((result) => (
              <div key={result.sourceId} className="text-xs">
                <span>
                  {project.imgs.find((source) => source._id === result.sourceId)?.name ?? "Media"}:{" "}
                </span>
                <span>
                  {result.status === "no-targets"
                    ? "No targets found in the complete scan"
                    : (result.error ?? `${result.status} (${result.progress}%)`)}
                </span>
                {result.status === "review" && result !== current && (
                  <button
                    type="button"
                    className="ml-2 underline"
                    disabled={busy}
                    onClick={() => setActive(result.sourceId)}
                  >
                    Review this video
                  </button>
                )}
                {result === current && result.revision && result.duration && (
                  <>
                    {result.outcome === "no_targets" && (
                      <p>
                        No automatic matches. Check for missed areas. Without manual masks, the anonymization
                        operation is refunded. If there are no other effects, no new file is created.
                      </p>
                    )}
                    <AnonymizationReview
                      key={result.revision}
                      requestId={exportFlow.state!.requestId}
                      source={result.sourceId}
                      revision={result.revision}
                      initial={result.masks ?? []}
                      duration={result.duration}
                      draft={exportFlow.draft}
                      busy={busy}
                      submit={(action) =>
                        void exportAction(() => exportFlow.decide(result.sourceId, result.revision!, action))
                      }
                    />
                  </>
                )}
                {result.warningSentAt && !exportFlow.state?.done && <p>Taking longer than one minute.</p>}
              </div>
            ))}
            {exportFlow.state && !exportFlow.state.done ? (
              <button type="button" disabled={busy} onClick={() => void exportAction(exportFlow.cancel)}>
                Cancel export
              </button>
            ) : confirmation ? (
              <button
                type="button"
                disabled={busy || hasUnsavedChanges}
                onClick={() =>
                  void exportAction(async () => {
                    await exportFlow.start(confirmation.requestId, confirmation.confirmation);
                    setConfirmation(undefined);
                  })
                }
              >
                Start full review ({confirmation.cost} operations)
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || hasUnsavedChanges}
                onClick={() =>
                  void exportAction(async () => {
                    const plan = await exportFlow.plan();
                    setConfirmation({ ...plan, requestId: crypto.randomUUID() });
                  })
                }
              >
                Review export cost
              </button>
            )}
            {exportFlow.state?.results.some((item) => item.outputAvailable) && (
              <button
                type="button"
                onClick={() => {
                  const url = new URL(location.href);
                  url.searchParams.set("mode", "results");
                  url.searchParams.set("view", "grid");
                  location.assign(url);
                }}
              >
                View results
              </button>
            )}
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </ToolbarButton>
  );
}
