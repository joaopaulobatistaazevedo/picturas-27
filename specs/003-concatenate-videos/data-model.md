# Data Model — UC-F3-03 Concatenar vídeos

## ProjectPipelineEntry

Represents the confirmed ordered composition step in the project's existing ordered pipeline.

| Field | Type | Constraints |
|---|---|---|
| `procedure` | string | `concatenate` for the composition step |
| `params.sourceIds` | ordered list of media IDs | Distinct; 2–5 for Free, 2–20 for Premium; every ID belongs to this project and is a video |
| `params.confirmedProjectVersion` | non-negative integer | Version shown at confirmation; used to compare relevant source and pipeline fields before quota reservation |
| `params.sourceFingerprints` | ordered list of source fingerprints | One per source, same order as `sourceIds`; captures source identity/content and the applicable prefix effects |

Canonical field references: `ProjectPipelineEntry.procedure`, `ProjectPipelineEntry.params.sourceIds`, `ProjectPipelineEntry.params.confirmedProjectVersion`, `ProjectPipelineEntry.params.sourceFingerprints`.

The order in `sourceIds` is authoritative. Reordering changes the fingerprint and the first-source normalization reference. Unrelated project changes do not invalidate this entry when all selected sources and relevant effects are unchanged.

## CompositionRun

One immutable execution of the project batch. It is the idempotency and recovery boundary.

| Field | Type | Constraints |
|---|---|---|
| `runId` | unique string | Stable across retries of the same confirmed execution |
| `projectId`, `ownerId`, `runnerId` | project/user IDs | Owner identifies project; runner identifies authenticated caller |
| `projectVersion` | integer | Version validated when the run plan was accepted |
| `planFingerprint` | string | Covers ordered sources, relevant effects, profile and output grouping |
| `state` | enum | `validating`, `reserved`, `running`, `succeeded`, `failed`, `cancelled`, `expired` |
| `quotaReservation` | reservation reference and cost breakdown | One join operation plus effects per applicable video; settle each portion once |
| `outputs` | list of output units | Includes one composed output plus independent project video/image outputs that still have applicable work |
| `cancelToken` | integer/string | Invalidates work and results from a cancelled or superseded run |
| `createdAt`, `updatedAt`, `deadline` | timestamps | Deadline follows existing configured processing limits |

Canonical field references: `CompositionRun.runId`, `CompositionRun.projectId`, `CompositionRun.ownerId`, `CompositionRun.runnerId`, `CompositionRun.projectVersion`, `CompositionRun.planFingerprint`, `CompositionRun.state`, `CompositionRun.quotaReservation`, `CompositionRun.outputs`, `CompositionRun.cancelToken`, `CompositionRun.createdAt`, `CompositionRun.updatedAt`, `CompositionRun.deadline`.

State transitions are monotonic: `validating → reserved → running → succeeded|failed|cancelled|expired`. A failed, cancelled or expired run cannot return to `running`; retrying the same `runId` returns its current state. A new explicit run receives a new ID and is charged according to COM-003.

## OutputUnit

One independently publishable result or composition. It must not be published until all its required source work and validation succeed.

| Field | Type | Constraints |
|---|---|---|
| `outputId` | unique string | Stable within a run; identifies the composition or one independent result |
| `kind` | enum | `composition`, `video`, `image`, or `frames` |
| `sourceIds` | ordered list of media IDs | Ordered list for a composition; one source for ordinary output; no image IDs in a composition |
| `sourceSnapshots` | list | Validated content identity and per-source prefix steps used for this output |
| `suffixSteps` | ordered list | Effects applied once to the composed timeline after concatenation |
| `state` | enum | `pending`, `running`, `succeeded`, `failed`, `cancelled`, `expired` |
| `resultKey` | storage key or null | Set only after full validation and publication |
| `error` | structured error or null | Failure code, user-safe message and failed stage; no source paths or secrets |
| `quotaSettlement` | enum | `pending`, `consumed`, or `released`; transition once only |

Canonical field references: `OutputUnit.outputId`, `OutputUnit.kind`, `OutputUnit.sourceIds`, `OutputUnit.sourceSnapshots`, `OutputUnit.suffixSteps`, `OutputUnit.state`, `OutputUnit.resultKey`, `OutputUnit.error`, `OutputUnit.quotaSettlement`.

For `kind: composition`, publish exactly one MP4 result after all selected source processing, normalizing, joining, suffix effects and output validation succeed. For `kind: frames`, the output is a terminal manifest and its frame files retain distinct result identities linked to the source composition.

## Media constraints

- Every source is revalidated on submission and immediately before reservation/dispatch for project membership, video type, supported format/codec and current profile limits.
- Supported containers are MP4 (`.mp4`), MOV (`.mov`) and WebM (`.webm`). Supported video codecs are `h264`, `hevc`, `vp8`, `vp9`, `av1` and `mpeg4`, subject to combinations readable by PictuRAS.
- Free source/output limits are 60 seconds, 100 MB and 1920×1080; Premium limits are 600 seconds, 1024 MB and 3840×2160, subject to configured environment values.
- A composition's duration is the sum of edited source durations within one output frame. The first edited source defines output dimensions and frame rate.
- Output audio is AAC and continuous if at least one source has audio; otherwise output has no audio stream. Silent sources occupy silent intervals in the continuous track.
- Temporary media is scoped to a run/output and removed on terminal state. Published objects are not deleted while referenced by current or prior result metadata.
