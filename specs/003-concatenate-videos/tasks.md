# Tasks: UC-F3-03 Concatenar vídeos

**Input**: Design documents from `specs/003-concatenate-videos/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Organization**: Tasks are grouped by the three independently testable user stories. Automated tests are included because Phase 3 AGENTS.md requires unit and integration coverage.

## Phase 1: Setup

**Purpose**: Provide deterministic media fixtures for unit, integration and end-to-end scenarios.

- [ ] T001 [P] Create deterministic clip fixture generation for varied resolution, frame rate and audio presence in `specs/003-concatenate-videos/tests/fixtures.py`.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define output identity, state and source grouping used by all three user stories.

- [ ] T002 [P] Add model tests for composition run identity, terminal states, output identity and one-time quota settlement in `projects/tests/composition-run.test.js`.
- [ ] T003 Implement `CompositionRun` with `CompositionRun.runId`, `CompositionRun.projectId`, `CompositionRun.ownerId`, `CompositionRun.runnerId`, `CompositionRun.projectVersion`, `CompositionRun.planFingerprint`, `CompositionRun.state`, `CompositionRun.quotaReservation`, `CompositionRun.outputs`, `CompositionRun.cancelToken`, `CompositionRun.createdAt`, `CompositionRun.updatedAt` and `CompositionRun.deadline` as defined in `data-model.md` in `projects/models/compositionRun.js` (depends on T002).
- [ ] T004 Implement output identity, ordered source references, terminal state and one-time settlement fields for `OutputUnit.outputId`, `OutputUnit.kind`, `OutputUnit.sourceIds`, `OutputUnit.sourceSnapshots`, `OutputUnit.suffixSteps`, `OutputUnit.state`, `OutputUnit.resultKey`, `OutputUnit.error` and `OutputUnit.quotaSettlement` as defined in `data-model.md` in `projects/models/compositionRun.js` (depends on T003).
- [ ] T005 Extend legacy process/result records and adapters to read single-source records while associating new jobs with `CompositionRun` and `OutputUnit` in `projects/models/process.js`, `projects/models/result.js` and `projects/utils/processBatch.js` (depends on T004).

**Checkpoint**: Run and output identities are persisted and legacy process/result records remain readable.

## Phase 3: User Story 1 — Selecionar e ordenar clips (Priority: P1)

**Goal**: Let an editor choose eligible project videos, order them, and review duration and cost before confirmation.

**Independent Test**: Select the minimum and maximum permitted clips for Free and Premium, reorder them, and verify metadata, duration and cost; invalid, duplicate, external and image references are rejected before processing or charging.

### Tests for User Story 1

- [ ] T006 [P] [US1] Add server tests for membership, media type, duplicate IDs, Free/Premium selection limits, `.mp4`/`.mov`/`.webm` containers, supported codecs, relevant-source fingerprints, stale-selection handling and rejection of media deletion while referenced in `projects/tests/concatenate.test.js` (depends on T001).
- [ ] T007 [P] [US1] Add browser acceptance coverage for clip metadata, ordering, duration/cost display and removal blocking in `specs/003-concatenate-videos/tests/selection_e2e.py` and declare its browser test dependency in `specs/003-concatenate-videos/tests/requirements-dev.txt` (depends on T001).

### Implementation for User Story 1

- [ ] T008 [US1] Implement authoritative selection validation and fingerprint creation for `ProjectPipelineEntry.procedure`, `ProjectPipelineEntry.params.sourceIds`, `ProjectPipelineEntry.params.confirmedProjectVersion` and `ProjectPipelineEntry.params.sourceFingerprints`, plus source checks in the `Media constraints` section of `data-model.md`; reject deletion of referenced media in the existing `DELETE /:user/:project/img/:img` route in `projects/utils/concatenation.js` and `projects/routes/projects.js` (depends on T006).
- [ ] T009 [US1] Add the ordered clip selection, preview metadata, profile limits, duration/cost estimate and confirmation controls in `frontend/components/toolbar/concatenate-tool.tsx`, `frontend/components/toolbar/toolbar.tsx` and `frontend/lib/tool-types.ts` (depends on T007 and T008).
- [ ] T010 [US1] Persist the confirmed source order through the existing versioned project tool route and reject changed source/order/effects before quota reservation in `apiGateway/routes/projects.js` and `projects/routes/projects.js` (depends on T008).

**Checkpoint**: An editor can independently save and recover a valid ordered selection; invalid selections cause no media processing or charge.

## Phase 4: User Story 2 — Juntar e reproduzir a composição (Priority: P1)

**Goal**: Produce one normalized video with the confirmed order, correct duration and continuous synchronized audio when any source has audio.

**Independent Test**: Submit a worker job with two or three synthetic sources, verify order, first-source resolution/FPS, preserved aspect ratios, duration within one frame, audio behavior for A-with-audio/B-muted/C-with-audio and all-muted sources, and cleanup after an invalid source.

### Tests for User Story 2

- [ ] T011 [P] [US2] Add worker tests for normalization, letterboxing, source order, supported MP4/MOV/WebM containers and codecs, mixed FPS, duration, audio continuity and temporary cleanup in `Tools/video/tests/test_concatenate.py` using fixtures from `specs/003-concatenate-videos/tests/fixtures.py`.
- [ ] T012 [P] [US2] Add project pipeline tests proving per-source prefix effects, once-only suffix effects, one join and terminal extraction ordering in `projects/tests/concatenate.test.js`.

### Implementation for User Story 2

- [ ] T013 [US2] Implement source probing, common output canvas/FPS, aspect-ratio-preserving letterbox, per-source encoding and direct ordered concatenation in `Tools/video/concatenate.py` (depends on T011).
- [ ] T014 [US2] Implement continuous AAC output when any source has audio, silent intervals for muted clips and no audio stream when all sources are muted in `Tools/video/concatenate.py` (depends on T013).
- [ ] T015 [US2] Validate composed duration, frame tolerance, audio/video drift, output dimensions, output size and profile limits before returning a successful worker result in `Tools/video/concatenate.py` (depends on T013 and T014).
- [ ] T016 [US2] Add the versioned composition job/response contract and correlated dispatch while retaining the legacy single-video message path in `Tools/video/video.py` and `Tools/video/video_processor.py` (depends on T012, T015).
- [ ] T017 [US2] Build the worker source-group pipeline so prefix effects run per source, concat runs once, suffix effects run once, preview uses the edited composition and extraction remains terminal in `projects/utils/video.js` and `Tools/video/video_processor.py` (depends on T010 and T016).

**Checkpoint**: The worker produces a validated composition independently from quota and batch publication, and legacy video tests still pass.

## Phase 5: User Story 3 — Aplicar no lote com custo e falhas previsíveis (Priority: P1)

**Goal**: Reserve the exact batch cost, publish the composition atomically and preserve independent results on partial failure, cancellation or retry.

**Independent Test**: Start a mixed batch with one composition and one independent video; verify exact cost, reject insufficient quota, fail one composition source, cancel and retry, and confirm no duplicate charge/result while successful independent outputs and prior results remain available.

### Tests for User Story 3

- [ ] T018 [P] [US3] Add tests for one join charge, per-video effect charges, quota refusal before dispatch, idempotent run retry and stale project state in `projects/tests/concatenate-run.test.js`.
- [ ] T019 [P] [US3] Add integration scenarios for partial source failure, output-level settlement, cancellation, late response rejection and preservation of independent/prior results in `specs/003-concatenate-videos/tests/concatenate_e2e.py` (depends on T001).

### Implementation for User Story 3

- [ ] T020 [US3] Implement full-batch cost calculation and idempotent reservation/settlement by run and output in `projects/utils/video.js`, `projects/utils/quota.js`, `users/routes/users.js` and `users/models/quotaReservation.js` (depends on T018).
- [ ] T021 [US3] Build and register the immutable `CompositionRun` and `OutputUnit` plan before dispatch, including one composed unit and independent units, in `projects/routes/projects.js` and `projects/utils/processBatch.js` (depends on T005, T008 and T020).
- [ ] T022 [US3] Correlate worker responses by `runId` and `outputId`, validate all composition artifacts before publication and settle each output once in `projects/routes/projects.js`, `projects/models/compositionRun.js` and `projects/controllers/result.js` (depends on T015 and T021).
- [ ] T023 [US3] Implement cancellation, deadline handling, stale-token rejection, temporary cleanup and one-time release of unconsumed reservations in `projects/routes/projects.js`, `projects/utils/processBatch.js` and `projects/utils/quota.js` (depends on T020 and T021).

**Checkpoint**: Mixed batches publish complete successful outputs independently, never publish a partial composition and never duplicate charges or results.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Verify the combined implementation, compatibility, operations and traceability.

- [ ] T024 Run and record focused worker, project, quota and browser tests with observed results and known gaps in `specs/003-concatenate-videos/tasks.md`.
- [ ] T025 Run the complete video-worker and project regressions, Compose end-to-end scenarios and the cases in `specs/003-concatenate-videos/quickstart.md`; record queue and worker timings without claiming an unspecified performance threshold in `specs/003-concatenate-videos/tasks.md` (depends on T024).
- [ ] T026 Document configuration, operating steps, limits, failure recovery, source-team credit and AI-assisted work in `README.md`, `AUTHORS.md` and `docs/fase-3/relatorio-uc-f3-03.md`; record implementation evidence against DA-01–DA-07 in `docs/fase-3/decisoes.md` (depends on T025).

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: T001 supplies deterministic clips for the feature tests.
- **Phase 2 Foundational**: T002–T005 depend on the fixture/model tests and block all user-story implementation.
- **Phase 3 US1**: T006–T010 depend on Phase 2; T008 requires T006, T009 requires T007 and T008.
- **Phase 4 US2**: T011–T017 depend on Phase 2; worker processing can be tested independently, but pipeline integration uses the selection contract from US1.
- **Phase 5 US3**: T018–T023 depend on Phase 2 and the output contract from US2; T021 depends on US1 validation and quota implementation.
- **Phase 6 Polish**: T024–T026 depend on all desired stories being integrated.

### User Story Dependencies

- **US1 (P1)**: Can start after Phase 2. Delivers selection and confirmation without requiring export implementation.
- **US2 (P1)**: Worker media behavior can start after Phase 2; project pipeline integration depends on US1's confirmed selection shape.
- **US3 (P1)**: Depends on output identity from Phase 2, selection validation from US1 and worker result contract from US2.

### Parallel Opportunities

- T001 and T002 can proceed in parallel; the fixture task and model tests touch different files.
- T006 and T007 can proceed in parallel; server tests and browser acceptance test touch different files.
- T011 and T012 can proceed in parallel; worker and project pipeline tests are independent.
- T018 and T019 can proceed in parallel; unit and Compose integration scenarios use separate files.
- After foundational completion, independent US1 selection UI and US2 worker media processing can proceed in parallel until their integration tasks.

## Parallel Example: User Story 2

```text
Task: T011 worker tests in Tools/video/tests/test_concatenate.py
Task: T012 project pipeline tests in projects/tests/concatenate.test.js
```

## Implementation Strategy

### MVP First

Deliver US1 first: validate and persist a profile-compliant ordered selection, display its metadata and cost, and reject stale relevant state. This is independently testable before media processing is connected.

### Incremental Delivery

1. Complete setup and foundational output/run identity.
2. Deliver US1 selection and validation.
3. Deliver US2 worker composition and pipeline integration.
4. Deliver US3 quota, publication, partial failure and cancellation.
5. Run quickstart and regressions, then complete release evidence.

## Notes

- Every task uses the required checkbox, sequential ID, optional `[P]`, story label for story phases, and an explicit file path.
- Field constraints are defined in `data-model.md`; implementation tasks T003, T004 and T008 cite each constrained `CompositionRun`, `OutputUnit` and `ProjectPipelineEntry` field explicitly.
- Do not mark a task complete until its full implementation and associated verification are complete; update this file in the same session as each implementation or test.
