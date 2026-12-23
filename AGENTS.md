# AGENTS.md

Guidance for AI coding agents (and humans) working on this repository. `README.md` is the
user-facing documentation; this file is the short version an agent needs before changing code.

## Phase 3 integration plan

1. **Review the baseline and Phase 1 submissions.** Record the official starting commit
   and the baseline test results. Compare the Phase 1 catalogue with the official
   application. Check the original reports and MVPs for each candidate's scope and
   implementation status.
2. **Select three features.** Choose distinct features that are new to the official
   application and have sufficient complexity. Record the source team and use case
   (for example, `PL3-G1/UC-VID-004`) and justify each choice by its value to users and
   its fit with the existing tools. Credit the source teams in `AUTHORS.md`.
3. **Revise the requirements.** Document the differences from the source specification.
   Give each revised use case a `UC-F3-nn` ID and its requirements
   `REQ-F3-{FUNC}-nnn` IDs with verifiable acceptance criteria. Define supported media,
   pipeline ordering and compatibility, batch behaviour, profile limits, quotas and
   failure handling.
4. **Design and implement with AI assistance.** Pick the components to change using
   the existing architecture and record significant decisions as `DA-nn` entries
   with their alternatives and consequences. Implement one feature at a time through
   the normal application flow. Record which parts of the source MVP were reused,
   adapted or rewritten, and keep changes in small, traceable commits.
5. **Test each feature and the combined solution.** Add automated unit and integration
   tests, plus end-to-end tests where appropriate. Cover valid inputs, errors, partial
   failures, limits, quotas, pipeline combinations and batches. Run regression tests
   for existing image and video flows. Record test IDs and results, linking each
   requirement to the components and tests that verify it.
6. **Prepare the release and report.** Verify deployment and test instructions,
   environment configuration, health checks and logging. Update `README.md` and
   `AGENTS.md` as needed. Assemble the report, its editable source and the solution
   archive with Git history and without generated artefacts.

Throughout the work, document changes, decisions, test results and known limitations
as they arise. Record relevant AI prompts, tools and configuration, the tasks they
supported, and what the student reviewed and verified.

## Decision log

Record every Phase 3 decision that affects requirements, user-visible behaviour,
architecture, data, tests, security, operations or release in the canonical
[`docs/fase-3/decisoes.md`](docs/fase-3/decisoes.md) file. Do this when the
decision is made, including decisions made during specification and clarification.
Give each decision a stable `DA-nn` ID and record its date, context and linked
requirement IDs, the credible options considered, the selected option, why it was
chosen, and its consequences, risks and follow-up evidence. Record rejected
options and their trade-offs; do not write only the chosen outcome. Keep detailed
component designs in `arquitetura.md` when useful, but link them to the canonical
decision entry. Reference the `DA-nn` IDs from the related feature specification,
plan, tasks and report. Never silently replace a decision: append a new decision
that explains what changed and why.

## Required Spec Kit workflow

The command names and task-by-task workflow, including the handoff from
`001-remove-silence` to `002-anonymize-faces-plates`, are documented in
[`docs/fase-3/GUIA-SPECKIT.md`](docs/fase-3/GUIA-SPECKIT.md).

Use the local Codex skills in `.agents/skills/` for all Phase 3 feature work.
Apply `$speckit-constitution` once for the project. For each feature follow
`$speckit-specify`, `$speckit-clarify`, `$speckit-plan`, `$speckit-tasks`,
`$speckit-analyze` and `$speckit-implement`, using the corresponding local skill
instructions and scripts. On resumption, read the active feature's existing
artefacts and resume at the appropriate step.

Update the feature's `spec.md` and `plan.md` when requirements or design change.
Update `tasks.md` in the same work session as each implementation or test. Record
the commands, observed results and known gaps there. Check a task only when its
full scope and associated verification are complete. Keep Phase 3 identifiers
consistent across the specifications, architectural decisions, evidence and
report. Link the authoritative task lists from the handoff document.

## What the app is

PictuRAS is a web editor for images and videos, built as Docker Compose microservices. Users
create **projects**, add media (images and videos), build an ordered **pipeline** of effects,
and apply it to every media item of the project in one batch. The pipeline belongs to the project, not to each item.

Profiles: **anonymous** (images only, limited), **free** (`FREE_DAILY_OP` = 5 operations per day)
and **premium** (unlimited). `subscriptions` means paid plans/billing, not event subscriptions.

## Architecture

All traffic enters through nginx at `https://localhost:8080`:

| Path            | Target                                                       |
| --------------- | ------------------------------------------------------------ |
| `/`             | `frontend/`: Next.js 15 + React 19 + TypeScript (bun)        |
| `/api-gateway/` | `apiGateway/`: Express; checks the JWT and forwards requests |
| `/socket.io`    | `wsGateway/`: Socket.IO; pushes `ws_queue` events to the UI  |
| `/s3/`          | SeaweedFS (S3-compatible object storage)                     |

Behind the gateway:

- `users/`: accounts, login (JWT), profiles and the daily operations quota (MongoDB).
- `projects/`: orchestrator. Owns projects, media, pipelines and processing (MongoDB).
- `subscriptions/`: plans and mock payments (MongoDB).
- `imageStorageService/`: S3 façade with the stages `src`, `out`, `preview`, `preview_cache`.
- `Tools/<tool>/`: one Python microservice per effect, consuming `<tool>_queue` on the
  `picturas` direct exchange (RabbitMQ) and reading/writing the shared `image_data` volume.
  - Image tools (PIL): `binarization`, `border`, `brightness`, `contrast`, `cut`, `resize`,
    `rotate`, `saturation`; `watermark` runs from a pre-built public image.
  - AI tools: `bg_remove_ai`, `cut_ai`, `expand_ai` (uses `generative-mock/`), `obj_ai`,
    `people_ai`, `text_ai`, `upgrade_ai`.
  - `Tools/utils/`: shared RabbitMQ, image I/O and message helpers.
  - `Tools/video/` (`video_tool`): the single video worker, see below.
- `rabbitMQ/definitions.json`: queues, exchange and bindings.
- `docker-compose.yaml`: the single source of truth for services and configuration.

### Processing flow

- **Images**: `projects` sends one message per (image, tool) step and advances the chain when
  the tool replies on `project_queue`. Progress goes to the browser through `ws_queue`.
- **Videos**: `projects` sends **one** message per video carrying the whole pipeline to
  `video_queue`. The worker probes with ffprobe, decodes once, applies the frame effects
  (`Tools/video/effects.py`, same PIL operations as the image tools), and encodes once to
  MP4/H.264 + AAC, keeping the audio. It reports progress as `video-progress` events on
  `ws_queue`, acks only at the end and leaves no partial output on failure. Preview mode
  renders only the first `VIDEO_PREVIEW_SECONDS` (3 s).

### Media types

- Images are uploaded to `POST /:user/:project/img`, videos to `POST /:user/:project/video`;
  each endpoint rejects the other kind. Videos are stored with `media_type: "video"`.
- Video validation (container, codec, duration, size, resolution) and the orchestrator's video
  logic live in `projects/utils/video.js`. Limits are env vars of `projects`
  (`VIDEO_FREE_*`, `VIDEO_PREMIUM_*`): free 60 s / 100 MB, premium 600 s / 1 GB.
- `trim` (`start`/`end` in seconds) and `speed` (`factor` 0.25–5) are video-only and apply to
  one video (`params.imgId`); every other effect applies to all media. Images skip video-only
  tools. Each effect on a video counts as one operation.
- `subtitles` is video-only and project-wide (no `imgId`): Faster-Whisper CPU/int8
  detects the spoken language and burns captions into the MP4. No audio/speech is a no-op.
  It runs as an ordered stage inside the existing video worker; contiguous ordinary
  effects still share one decode/encode pass. Models persist in `whisper_models`.
- `extract_frames` is video-only and project-wide, terminal and unique. It reuses the
  video worker: count (1–100) or interval, PNG/JPEG, max100 images per video. Full output
  is a frame manifest; preview is a contact sheet across the edited timeline. The
  orchestrator saves each frame as a separate image Result with the source `img_id`
  and unique result ID/name. Register all batch Process records before dispatch.
- In projects with videos the frontend hides image-only tools (AI, watermark) and PDF export.

## Running and testing

```bash
docker compose up -d --build                 # first build: 15-30 min, ~15 GB disk, 8+ GB RAM
docker compose up -d --build <service>       # rebuild one service after a change
docker compose restart nginx                 # after rebuilding the frontend (avoids 502)
docker compose logs -f <service>
docker compose down [-v]                     # stop (-v also wipes all data)
```

Replacing an older (e.g. Phase 1) checkout: it shares the Compose project name `picturas` and
its volumes, whose S3 layout (one bucket per user) is incompatible. Run
`docker compose down -v --remove-orphans` once before the first `up`.

Video worker tests run on the host (needs ffmpeg/ffprobe on the PATH, no Docker):

```bash
cd Tools/video && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q tests
```

- Open `https://localhost:8080` (https, port 8080) and accept the self-signed certificate.
- `users`, `subscriptions` and `apiGateway` bind-mount their source and reload with nodemon.
  The frontend is a production build and Python tools have no bind mount: rebuild them.
- RabbitMQ management: `http://localhost:15672` (`user` / `password`).
- Sample videos for manual tests: `samples/video/` (see its README).

## Conventions

- Code, comments, identifiers and user-facing messages in English.
- Extend the existing design instead of rewriting it; change base behaviour only when needed.
- Small commits with descriptive subjects (under 72 characters).
- Keep each file's existing line endings: some files are stored with CRLF. Do not reformat
  unrelated code.
- Never commit secrets, `.env`, `node_modules/`, generated media or `backups/`.
- To add a tool: create `Tools/<tool>/` from a simple tool (e.g. `border`), register its queue in
  `rabbitMQ/definitions.json`, add the service to `docker-compose.yaml`
  (`depends_on: rabbitmq: service_healthy`, `image_data` volume), then expose it in `projects`
  and in the frontend toolbar.

## Known pitfalls

- `JWT_SECRET_KEY` must be the same in `users`, `api_gateway` and `ws_gateway`.
- Keep `NEXT_PUBLIC_API_BASE_URL` relative (`/api-gateway/`) and do not remap port 8080.
- Internal service-to-service TLS certificates are expired and not validated
  (`rejectUnauthorized: false`); several secrets are committed. Known issues, not patterns.
- RabbitMQ consumers must survive broker restarts.
- The image tools auto-acknowledge messages and swap `messageId`/`correlationId` in their error
  replies, so their errors do not reach the user.
- The users service answers errors with a non-standard 701 status (including "daily limit
  reached"); `projects` maps that case to 403 before replying.
- Image/video handling is branched in the orchestrator, PIL effects are duplicated in
  `Tools/video/effects.py`, and there is a single `video_tool` with no replicas.

### Ordered video composition

- UC-F3-03 uses one `concatenate` stage. Check `projects/utils/concatenation.js`
  for grouping and `projects/routes/composition.js` for conditional publication.
  Keep the ordered source fingerprints server-generated. Apply clip edits before
  joining and terminal extraction after joining.
- Use the existing `users` run quota ledger and the shared `INTERNAL_QUOTA_TOKEN`.
  Preserve ZIP downloads without `X-Run-Id` and JSON status with it. Run the
  [composition checks](specs/003-concatenate-videos/quickstart.md) after changing
  the worker, result selection or quota handling.
