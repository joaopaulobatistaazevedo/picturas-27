# Tasks: UC-F3-03 Concatenar vídeos

**Input**: Design documents from `specs/003-concatenate-videos/`

**Prerequisites**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Organization**: Tasks are grouped by the three independently testable user stories. Automated tests are included because Phase 3 AGENTS.md requires unit and integration coverage.

## Phase 1: Setup

**Purpose**: Provide deterministic media fixtures for unit, integration and end-to-end scenarios.

- [X] T001 [P] Create deterministic clip fixture generation for varied resolution, frame rate and audio presence in `specs/003-concatenate-videos/tests/fixtures.py`.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Define output identity, state and source grouping used by all three user stories.

- [X] T002 [P] Add model tests for composition run identity, terminal states, output identity and one-time quota settlement in `projects/tests/composition-run.test.js`.
- [X] T003 Implement `CompositionRun` with `CompositionRun.runId`, `CompositionRun.projectId`, `CompositionRun.ownerId`, `CompositionRun.runnerId`, `CompositionRun.projectVersion`, `CompositionRun.planFingerprint`, `CompositionRun.state`, `CompositionRun.quotaReservation`, `CompositionRun.outputs`, `CompositionRun.cancelToken`, `CompositionRun.createdAt`, `CompositionRun.updatedAt` and `CompositionRun.deadline` as defined in `data-model.md` in `projects/models/compositionRun.js` (depends on T002).
- [X] T004 Implement output identity, ordered source references, terminal state and one-time settlement fields for `OutputUnit.outputId`, `OutputUnit.kind`, `OutputUnit.sourceIds`, `OutputUnit.sourceSnapshots`, `OutputUnit.suffixSteps`, `OutputUnit.state`, `OutputUnit.resultKey`, `OutputUnit.error` and `OutputUnit.quotaSettlement` as defined in `data-model.md` in `projects/models/compositionRun.js` (depends on T003).
- [X] T005 Extend legacy process/result records and adapters to read single-source records while associating new jobs with `CompositionRun` and `OutputUnit` in `projects/models/process.js`, `projects/models/result.js` and `projects/utils/processBatch.js` (depends on T004).

**Checkpoint**: Run and output identities are persisted and legacy process/result records remain readable.

## Phase 3: User Story 1 — Selecionar e ordenar clips (Priority: P1)

**Goal**: Let an editor choose eligible project videos, order them, and review duration and cost before confirmation.

**Independent Test**: Select the minimum and maximum permitted clips for Free and Premium, reorder them, and verify metadata, duration and cost; invalid, duplicate, external and image references are rejected before processing or charging.

### Tests for User Story 1

- [X] T006 [P] [US1] Add server tests for membership, media type, duplicate IDs, Free/Premium selection limits, `.mp4`/`.mov`/`.webm` containers, supported codecs, relevant-source fingerprints, stale-selection handling and rejection of media deletion while referenced in `projects/tests/concatenate.test.js` (depends on T001).
- [X] T007 [P] [US1] Add browser acceptance coverage for clip metadata, ordering, duration/cost display and removal blocking in `specs/003-concatenate-videos/tests/selection_e2e.py` and declare its browser test dependency in `specs/003-concatenate-videos/tests/requirements-dev.txt` (depends on T001).

### Implementation for User Story 1

- [X] T008 [US1] Implement authoritative selection validation and fingerprint creation for `ProjectPipelineEntry.procedure`, `ProjectPipelineEntry.params.sourceIds`, `ProjectPipelineEntry.params.confirmedProjectVersion` and `ProjectPipelineEntry.params.sourceFingerprints`, plus source checks in the `Media constraints` section of `data-model.md`; reject deletion of referenced media in the existing `DELETE /:user/:project/img/:img` route in `projects/utils/concatenation.js` and `projects/routes/projects.js` (depends on T006).
- [X] T009 [US1] Add the ordered clip selection, preview metadata, profile limits, duration/cost estimate and confirmation controls in `frontend/components/toolbar/concatenate-tool.tsx`, `frontend/components/toolbar/toolbar.tsx` and `frontend/lib/tool-types.ts` (depends on T007 and T008).
- [X] T010 [US1] Persist the confirmed source order through the existing versioned project tool route and reject changed source/order/effects before quota reservation in `apiGateway/routes/projects.js` and `projects/routes/projects.js` (depends on T008).

**Checkpoint**: An editor can independently save and recover a valid ordered selection; invalid selections cause no media processing or charge.

## Phase 4: User Story 2 — Juntar e reproduzir a composição (Priority: P1)

**Goal**: Produce one normalized video with the confirmed order, correct duration and continuous synchronized audio when any source has audio.

**Independent Test**: Submit a worker job with two or three synthetic sources, verify order, first-source resolution/FPS, preserved aspect ratios, duration within one frame, audio behavior for A-with-audio/B-muted/C-with-audio and all-muted sources, and cleanup after an invalid source.

### Tests for User Story 2

- [X] T011 [P] [US2] Add worker tests for normalization, letterboxing, source order, supported MP4/MOV/WebM containers and codecs, mixed FPS, duration, audio continuity and temporary cleanup in `Tools/video/tests/test_concatenate.py` using fixtures from `specs/003-concatenate-videos/tests/fixtures.py`.
- [X] T012 [P] [US2] Add project pipeline tests proving per-source prefix effects, once-only suffix effects, one join and terminal extraction ordering in `projects/tests/concatenate.test.js`.

### Implementation for User Story 2

- [X] T013 [US2] Implement source probing, common output canvas/FPS, aspect-ratio-preserving letterbox, per-source encoding and direct ordered concatenation in `Tools/video/concatenate.py` (depends on T011).
- [X] T014 [US2] Implement continuous AAC output when any source has audio, silent intervals for muted clips and no audio stream when all sources are muted in `Tools/video/concatenate.py` (depends on T013).
- [X] T015 [US2] Validate composed duration, frame tolerance, audio/video drift, output dimensions, output size and profile limits before returning a successful worker result in `Tools/video/concatenate.py` (depends on T013 and T014).
- [X] T016 [US2] Add the versioned composition job/response contract and correlated dispatch while retaining the legacy single-video message path in `Tools/video/video.py` and `Tools/video/video_processor.py` (depends on T012, T015).
- [X] T017 [US2] Build the worker source-group pipeline so prefix effects run per source, concat runs once, suffix effects run once, preview uses the edited composition and extraction remains terminal in `projects/utils/video.js` and `Tools/video/video_processor.py` (depends on T010 and T016).

**Checkpoint**: The worker produces a validated composition independently from quota and batch publication, and legacy video tests still pass.

## Phase 5: User Story 3 — Aplicar no lote com custo e falhas previsíveis (Priority: P1)

**Goal**: Reserve the exact batch cost, publish the composition atomically and preserve independent results on partial failure, cancellation or retry.

**Independent Test**: Start a mixed batch with one composition and one independent video; verify exact cost, reject insufficient quota, fail one composition source, cancel and retry, and confirm no duplicate charge/result while successful independent outputs and prior results remain available.

### Tests for User Story 3

- [X] T018 [P] [US3] Add tests for one join charge, per-video effect charges, quota refusal before dispatch, idempotent run retry and stale project state in `projects/tests/concatenate-run.test.js`, `users/tests/composition-quota.test.js` and the Compose scenarios.
- [X] T019 [P] [US3] Add integration scenarios for partial source failure, output-level settlement, cancellation, late response rejection and preservation of independent/prior results in `specs/003-concatenate-videos/tests/concatenate_e2e.py` (depends on T001).

### Implementation for User Story 3

- [X] T020 [US3] Implement full-batch cost calculation and idempotent reservation/settlement by run and output in `projects/utils/concatenation.js`, `projects/routes/composition.js` and `projects/utils/quota.js`, reusing `users/routes/users.js` and the existing user ledger in `users/utils/runQuota.js` (DA-20, replaces the proposed separate `users/models/quotaReservation.js`, depends on T018).
- [X] T021 [US3] Build and register the immutable `CompositionRun` and `OutputUnit` plan before dispatch, including one composed unit and independent units, in `projects/routes/projects.js` and `projects/routes/composition.js` (embedded batch, DA-20, depends on T005, T008 and T020).
- [X] T022 [US3] Correlate worker responses by `runId` and `outputId`, validate all composition artifacts before publication and settle each output once in `projects/routes/projects.js`, `projects/models/compositionRun.js` and `projects/controllers/result.js` (depends on T015 and T021).
- [X] T023 [US3] Implement cancellation, deadline handling, stale-token rejection, temporary cleanup and one-time release of unconsumed reservations in `projects/routes/projects.js`, `projects/routes/composition.js` and `projects/utils/quota.js` (DA-20, depends on T020 and T021).

**Checkpoint**: Mixed batches publish complete successful outputs independently, never publish a partial composition and never duplicate charges or results.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Verify the combined implementation, compatibility, operations and traceability.

- [X] T024 Run and record focused worker, project, quota and browser tests with observed results and known gaps in `specs/003-concatenate-videos/tasks.md`.
- [X] T025 Run the complete video-worker and project regressions, Compose end-to-end scenarios and the cases in `specs/003-concatenate-videos/quickstart.md`; record queue and worker timings without claiming an unspecified performance threshold in `specs/003-concatenate-videos/tasks.md` (depends on T024).
- [X] T026 Document configuration, operating steps, limits, failure recovery, source-team credit and AI-assisted work in `README.md`, `AUTHORS.md` and `docs/fase-3/relatorio-uc-f3-03.md`; record implementation evidence against DA-01–DA-07 in `docs/fase-3/decisoes.md` (depends on T025).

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

## Registo de execução de 2026-12-23

- T001–T005. Geração com FFmpeg de MP4, MOV e WebM reproduzíveis. `composition-run.test.js` verificou identidade, fontes ordenadas, leitura de registos antigos, estados e liquidação.
- T006–T010. `concatenate.test.js` verificou Free 2–5, Premium 2–20, perfil anónimo, limites de duração/tamanho, imagem, duplicados, referência externa, formato, ordem e efeitos. `PYTHONPATH=/tmp/picturas-playwright python3 specs/003-concatenate-videos/tests/selection_e2e.py` passou em Chromium. Confirmou miniaturas, áudio, duração, custo, mudança de ordem, persistência, recusa de eliminação, Apply, resultado único e eliminação após retirar a seleção. A primeira repetição após Apply encontrou 409 por alteração da versão pelo editor. A repetição com leitura da versão corrente passou.
- T011–T017. `PYTHONPATH=/tmp/picturas-002-cv:/tmp/ras-video-worker-deps:Tools python3 -m pytest -q Tools/video/tests` passou 157 testes, com um aviso de depreciação Pillow. O cenário A/B/C usou áudio, silêncio e áudio, 160×90 a 24 fps e 90×160 a 30 fps. Amostragem RGB e PCM confirmou sequência, barras, silêncio e inversão. O worker verifica duração dentro de um fotograma e deriva até 40 ms. A suite também verificou clips mudos, prefixo, sufixo, preview, extração, limites e limpeza.
- T018–T024. `NODE_PATH=/tmp/concat-node node --test --test-isolation=none projects/tests/*.test.js users/tests/*.test.js` passou 36 testes. Repetição nos contentores com `docker compose exec -T projects sh -c 'node --test tests/*.test.js'` e equivalente em users passou 31 e 5. As três integrações anteriores de projects e as duas de users passaram, incluindo concorrência, compensação e reenvio. `docker compose exec -T projects node tests/composition-expiry.integration.js` confirmou expiração, limpeza e rejeição de sucesso tardio em MongoDB. O ensaio de expiração usa reserva simulada sem débito. O ensaio de cancelamento usa a quota real.
- T025. `docker compose config --quiet`, builds de frontend, api_gateway, projects, users e video_tool, reinício de nginx e `docker compose ps` confirmaram os 13 serviços usados em execução. O build Next.js emitiu avisos de lint. Os comandos Python do [quickstart](quickstart.md) passaram contra HTTPS local. `formats_e2e.py` juntou H.264, HEVC, VP8, VP9, AV1 e MPEG-4 Part 2 nos três containers e rejeitou MJPEG. `mixed_e2e.py` verificou preview sem publicação, extração de dois PNG e uma imagem independente com brilho. `concatenate_e2e.py` validou o ZIP, a ordem por cor, H.264/AAC, duração e sincronismo, reenvio, recusa por quota, cancelamento e preservação byte a byte. Em Premium com JOIN_COUNT=2, um trim fora do intervalo numa única fonte provocou falha em source_effect, libertou a quota da junção e preservou a composição anterior e a saída independente.
- T026. Configuração, instruções e crédito em README.md e AUTHORS.md. Ver [DA-20](../../docs/fase-3/decisoes.md) e [rastreabilidade e uso de IA](../../docs/fase-3/relatorio-uc-f3-03.md). A revisão do estudante ainda não foi registada.

### Tempos observados no Compose

Intel Core i7-13650HX, 20 CPUs lógicas, cerca de 31 GiB de RAM do host, FFmpeg 7.1.6 no worker. Um ensaio por linha, clips de 1 s, 160×90, 24 fps, H.264 MP4, primeiro com AAC e restantes mudos. Saída confirmada por ffprobe. Os tempos do worker excluem a preparação e a transferência pelo orquestrador.

| Perfil | Clips | Fila (ms) | Worker (ms) |
|---|---:|---:|---:|
| Free | 2 | 46,796 | 467,148 |
| Free | 5 | 46,449 | 719,127 |
| Premium | 20 | 48,191 | 2439,257 |

Medições descritivas, sem meta de latência. Não se ensaiou carga simultânea máxima ou 20 entradas 4K. A integração de anonimização continua bloqueada pelos critérios da UC-F3-02.

Verificação adicional de T018–T023 após o último build de projects. A repetição
Premium com dois clips recuperou a execução concluída pelo mesmo UUID mesmo
depois de retirar a junção da lista de ferramentas. A falha parcial seguinte
preservou o ZIP anterior e a saída independente. Os 31 testes de projects
voltaram a passar. `git diff --check` e `docker compose config --quiet` passaram.

## Revalidação de 2026-12-25

- `selection_e2e.py` passou no Chromium. `concatenate_e2e.py` passou com
  2 e 5 clips em Free e 2 e 20 em Premium, incluindo cancelamento, quota,
  reenvio e preservação de resultados após falha parcial.
- `formats_e2e.py` confirmou seis codecs e recusou MJPEG.
  `mixed_e2e.py` confirmou pré-visualização isolada e extração de dois
  fotogramas com resultado de imagem independente.
  `composition-expiry.integration.js` passou no Compose.
- Um ensaio HTTPS adicional validou remoção de silêncio na fonte antes da
  concatenação. O ZIP continha uma saída com 3,258182 s de vídeo e
  3,258 s de áudio. O planeador recusa combinar anonimização com
  concatenação no mesmo pipeline, conforme a validação em
  `projects/utils/concatenation.js`.
- Na retoma do ambiente comum, vários serviços estavam parados. O HTTP
  devolveu 500 no registo até reiniciar users depois de o MongoDB estar
  disponível. Em Compose, users depende do arranque do MongoDB e o nodemon
  mantém o container ativo quando o processo da aplicação falha. Os ensaios
  passaram após recuperação manual. Este ensaio não demonstrou recuperação
  automática do serviço de contas.

## Demonstração de 2026-12-25

- DA-25. `python3 scripts/demo-phase3.py` passou os sete cenários. O HTML
  foi aberto no Chromium e os sete leitores carregaram os metadados. O
  guião mostra o estado por saída, tempos e vídeos sintéticos.
- `formats_e2e.py` normalizou seis codecs em três containers (fila 45,1 ms,
  worker 570,7 ms) e recusou MJPEG. `concatenate_e2e.py` concatenou 20
  clips Premium (fila 45,6 ms, worker 1784,8 ms, 0,0 ms de desvio
  áudio/vídeo) e testou reenvio, cancelamento e falha parcial.
- `silence_prefix_e2e.py` verificou dois cortes antes da junção, ordem pela
  cor do segundo clip, custo de duas operações e um ZIP com 4,542 s de
  vídeo para 8,000 s de entrada. O desvio áudio/vídeo medido foi 0,1 ms.
- A falha de um clip preservou byte a byte a composição publicada,
  libertou a sua reserva e publicou a nova saída independente.
  Os tempos usam clips sintéticos curtos, sem prever desempenho em 4K.
