# Research — UC-F3-03 Concatenar vídeos

## Decision: Reuse the existing project pipeline and video worker

- **Rationale:** Projects already centralizes project media, pipeline order, quotas and batch dispatch. The video worker already receives the complete video pipeline in one message and emits correlated results. This is the lowest-change path that preserves older projects.
- **Alternatives considered:** Add a dedicated concatenation microservice and queue; concatenate in the frontend. A new service adds media transfer and coordination. Browser concatenation would make profile, quota, and result validation less authoritative.
- **Sources:** `AGENTS.md` architecture and processing flow; `projects/routes/projects.js`; `projects/utils/video.js`; `Tools/video/video.py`; DA-01 and DA-02 in `docs/fase-3/decisoes.md`.

## Decision: Represent the composition as a logical output with ordered sources

- **Rationale:** Existing process records require one `img_id`, while a composition has multiple videos. A separate output identity allows all source work to complete before publishing one composed result, while other videos retain independent outputs.
- **Alternatives considered:** Assign the composition to the first source only; make one pseudo-video source in the project; replace the whole batch as one indivisible output. The first hides provenance, the second makes storage look like a user upload, and the third discards independent successes.
- **Sources:** `projects/models/process.js`, `projects/models/result.js`, batch registration in `projects/routes/projects.js`; DA-06 in `docs/fase-3/decisoes.md`.

## Decision: Normalize every clip to the first edited clip before direct concatenation

- **Rationale:** CONCAT-002 makes the first clip the reference and requires aspect ratio preservation and one-frame duration accuracy. Normalizing each source to one common canvas and frame rate makes order observable and gives an explicit output clock.
- **Alternatives considered:** Let the first source determine the canvas while accepting later input differences; normalize to the largest resolution; scale and crop to fill. These either leave incompatible streams, make output dependent on resolution rather than order, or crop content contrary to the specification.
- **Sources:** `docs/fase-3/requisitos.md` CONCAT-002 and CONCAT-004; `spec.md`; DA-02.

## Decision: Produce a continuous audio track only when any source has audio

- **Rationale:** A continuous output track with silence for mute clips gives stable playback and synchronizes later audio to clip boundaries. All-muted sources remain video-only as required.
- **Alternatives considered:** Drop audio whenever a clip is muted; concatenate only audio-bearing clips; synthesize silence for every composition. Dropping audio loses content, independent audio concatenation can drift, and always adding a track violates the all-muted rule.
- **Sources:** `docs/fase-3/requisitos.md` CONCAT-003; `spec.md`; DA-02.

## Decision: Validate relevant project state before quota reservation, then process a snapshot

- **Rationale:** An unrelated edit should not block the user, but changed sources, order, profile or relevant effects must not run without reconfirmation. Once accepted, the immutable plan prevents later edits from changing an in-flight job.
- **Alternatives considered:** Reject every project-version change; always execute the stored selection without revalidation. The first is unnecessarily disruptive; the second can process stale or unexpected media.
- **Sources:** clarification and DA-07 in `spec.md` and `docs/fase-3/decisoes.md`; existing `X-Project-Version` concurrency flow in `apiGateway/routes/projects.js` and `projects/routes/projects.js`.

## Decision: Reserve the complete batch cost idempotently and settle by output

- **Rationale:** One join costs one operation, source effects remain per video, and outputs can succeed or fail independently. Reservation prevents concurrent runs from exceeding quota; per-output settlement avoids double charges or refunds.
- **Alternatives considered:** Charge after processing; refund the full batch on a single failure. Late charging risks quota oversubscription, while full refunds can reverse charges for valid independent outputs.
- **Sources:** `docs/fase-3/requisitos.md` COM-003/004; DA-05 and DA-06 in `docs/fase-3/decisoes.md`.

## Decision: Keep legacy video jobs and pipelines without concatenation compatible

- **Rationale:** The constitution requires existing project behavior to remain stable. New composed jobs can carry an explicit versioned source group while old workers' single-input messages continue to map to one source/output.
- **Alternatives considered:** Replace the worker message format for every job; dispatch a second concatenation job after all ordinary video jobs. The former risks older jobs; the latter complicates ordering, failure recovery and extra transcodes.
- **Sources:** Constitution II/III; `Tools/video/video.py`; DA-02 and DA-06.

## Unresolved technical questions

None block the design. Runtime memory and throughput need measurement in Compose; the specification defines no processing-time target, so the plan records measurements without inventing a pass threshold.
