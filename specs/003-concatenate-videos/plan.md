# Implementation Plan: Concatenar vídeos

**Branch**: `003-concatenate-videos` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Adicionar concatenação ordenada de vídeos como uma saída lógica do pipeline do projeto. `projects` valida acesso, fontes, ordem, perfil, pipeline e custo; o editor apresenta a seleção e confirmação; o worker de vídeo processa os efeitos por fonte, normaliza para a primeira fonte editada, concatena e aplica os passos posteriores. Uma unidade composta publica apenas quando toda a composição passa validação. Os demais resultados do lote continuam independentes. Aplicam-se DA-01 a DA-07 em [decisoes.md](../../docs/fase-3/decisoes.md), com os detalhes dos componentes em [arquitetura.md](../../docs/fase-3/arquitetura.md).

## Technical Context

**Language/Version**: JavaScript / Node.js (projects, apiGateway); Python 3.11 (video worker); TypeScript (frontend)

**Primary Dependencies**: Express, MongoDB/Mongoose, RabbitMQ, Next.js/React, FFmpeg and ffprobe; the `users` service provides atomic quota reservation and settlement

**Storage**: MongoDB for project, pipeline, run and result metadata; SeaweedFS for source and output media; isolated temporary files in the shared worker volume

**Testing**: Node built-in test runner, pytest, HTTP integration tests, ffprobe assertions and Docker Compose end-to-end checks

**Target Platform**: Existing Docker Compose Linux services, accessed through nginx

**Project Type**: Web application with microservices and asynchronous video processing

**Performance Goals**: No new latency target is defined by CONCAT-001–007 or COM-001–005. Capture queue wait and worker time separately for 2, 5 and 20 clips; report source durations, resolution, codecs, CPU and memory. Do not claim a performance threshold until one is approved.

**Constraints**: Free accepts 2–5 distinct clips; Premium accepts 2–20. Every source and composed output must satisfy configured profile limits. Output duration must be within one output frame of the sum of edited source durations. Audio/video drift must not exceed 40 ms. Preserve existing behavior without a concatenation step and preserve unique terminal frame extraction.

**Scale/Scope**: One composed output per project pipeline, up to 20 source clips, with other project videos and images treated according to their existing independent pipeline behavior.

## Constitution Check

### Before Phase 0

- **I. Traceable requirements — PASS.** Scope maps to PL3-G1/UC-VID-004, REQ-F3-CONCAT-001–007 and REQ-F3-COM-001–005; DA-01–DA-07 are recorded.
- **II. Compatible pipelines — PASS.** Server validation is authoritative; image behavior and pipelines without concatenation remain unchanged; extraction stays unique and terminal.
- **III. Recoverable processing — PASS.** The plan uses an immutable run snapshot, idempotent reservation, per-output publication and cleanup of temporary/unreferenced objects.
- **IV. Evidence before release — PASS.** Planned unit, integration, regression and Compose checks cover bounds, ordering, audio, profile limits, quotas, partial failure and cancellation.
- **V. Accountable AI use — PASS.** The implementation session and student review evidence will be recorded in the feature handoff/report and decision log.

### After Phase 1 Design

- **I. Traceable requirements — PASS.** Data entities and contracts link to stable REQ-F3 IDs and DA IDs.
- **II. Compatible pipelines — PASS.** The worker contract preserves the legacy single-video payload and gives concatenation an explicit source group; images remain outside that group.
- **III. Recoverable processing — PASS.** A composed result is committed only after complete validation; independent outputs and previous results survive a composition failure.
- **IV. Evidence before release — PASS.** [quickstart.md](./quickstart.md) defines reproducible validation scenarios; the task list will hold observed results and gaps.
- **V. Accountable AI use — PASS.** The plan introduces no unrecorded decision. Tests and resulting trade-offs must be reviewed and recorded by the student.

## Design

### Plan and pipeline

1. The editor stores an ordered list of distinct source video IDs and shows profile limits, metadata, total edited duration and estimated cost.
2. The gateway forwards the project version, authenticated caller and request identity using the existing project routes.
3. Before reserving quota, `projects` validates source ownership/project membership, media type, current profile limits, order, duplicate IDs, source metadata, effects and terminal pipeline rules. It prevents removal of any source still referenced by a saved composition. It compares current selected sources and relevant effects with the confirmed selection. Unrelated project changes do not invalidate it; relevant changes require confirmation again.
4. `projects` builds one immutable run plan containing a composed output unit and independent output units. Cost is one operation for the join plus each applicable effect per video. `projects` reserves that total atomically with `users`; the full batch is rejected if the reservation fails.
5. The video worker applies source-specific prefix steps, normalizes and concatenates in order, then applies common suffix steps. It validates streams, duration, profile limits and output metadata before returning the composed output.
6. `projects` commits the composed unit atomically after validation. It settles the join reservation once; failure or cancellation releases only unconsumed output charges and cannot replace prior results.

### Project Structure

```text
specs/003-concatenate-videos/
  spec.md
  plan.md
  research.md
  data-model.md
  quickstart.md
  contracts/project-api.md
  contracts/video-worker.md
  tasks.md
frontend/components/toolbar/
  concatenate-tool.tsx            # ordered selection, metadata, cost and confirmation
apiGateway/routes/projects.js     # authenticated forwarding and project version
projects/routes/projects.js       # selection validation, plan, quota and result commit
projects/models/
  compositionRun.js               # run state and output-unit identities
  process.js                      # extend with output identity and source references
  result.js                       # extend with composed output metadata and sources
projects/controllers/result.js    # validate and publish complete output units
projects/utils/
  concatenation.js                # selection validation and confirmed fingerprints
  video.js                        # pipeline grouping, profile checks and cost calculation
  processBatch.js                 # register output units before dispatch
  quota.js                        # reserve, settle and release by run/output
users/routes/users.js             # authenticated internal quota reservation and settlement
users/models/quotaReservation.js  # idempotent reservation state and cost portions
Tools/video/
  concatenate.py                  # normalization, concat, audio continuity and validation
  video.py                        # dispatch explicit composed jobs and correlated results
Tools/video/tests/
  test_concatenate.py             # media behavior and failure cleanup
projects/tests/
  concatenate.test.js             # validation, pipeline, quota and publication behavior
specs/003-concatenate-videos/
  contracts/                      # external and worker contracts
  tests/                          # Compose integration and end-to-end scenarios
```

**Structure Decision**: Extend existing frontend, gateway, projects orchestrator and single video worker. Keep the plan and all source-specific validation in `projects`; isolate media normalization and concatenation in a video module; represent the composed output with a stable output identity and ordered source references. Do not add a service or queue for this feature.

## Complexity Tracking

No constitution gates fail. The additional output identity is required because current `Process` and `Result` are keyed to a single `img_id`, while a composition has multiple sources and must be committed independently from other outputs. Compatibility for legacy single-source records is part of the design, not an optional migration.

### Implementation notes (DA-20)

The embedded outputs in `CompositionRun` are the publication boundary. Reuse
the existing `users` run quota ledger and its atomic revision checks. Each
billable output has a disjoint first source ID within the run. The job carries
an explicit output ID and ordered source list. A single FFmpeg filter graph
normalizes the streams, pads silence and joins them before H.264/AAC encoding.
Round cumulative frame boundaries to avoid drift across many short clips.
The legacy process download stays a ZIP. A request with `X-Run-Id` returns JSON
status through the same URL. See [the decision log](../../docs/fase-3/decisoes.md).

DA-25 demonstra a normalização de seis codecs, 20 entradas, cortes de
silêncio por fonte e publicação independente após falha. Reutiliza os
ensaios HTTPS e os tempos de fila e worker já devolvidos pelo serviço.
