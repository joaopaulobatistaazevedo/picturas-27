# Tarefas: Anonimizar rostos e matrículas

**Input**: Artefactos de `specs/002-anonymize-video/`.

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).

**Testes**: Incluídos porque a especificação exige critérios mensuráveis de privacidade, quota, pipeline e desempenho.

## Formato

Cada tarefa segue `- [ ] Tnnn [P?] [USn?] descrição com caminho`. `[P]` só indica trabalho em ficheiros distintos que não depende de tarefa por concluir. Nenhuma tarefa está marcada como concluída.

## Phase 1: Setup

**Objetivo**: Preparar avaliação reproduzível do worker e fixar a escolha de dependências/modelos.

- [ ] T001 Avaliar candidatos de deteção/tracking para faces e matrículas com dados anotados e ensaio CPU, registar versão, licença, hashes e resultados em `specs/002-anonymize-video/research.md` e acrescentar a decisão de modelo como DA-09 em `docs/fase-3/decisoes.md` sem substituir DA-04.
- [ ] T002 [P] Preparar fixtures sintéticas de bounding boxes, scores, mudanças de plano e fronteiras de clip em `Tools/video/tests/fixtures/anonymization/README.md`.
- [ ] T003 [P] Documentar versões/hashes dos modelos aprovados e caminho de carregamento em `Tools/video/models/README.md` sem incluir pesos gerados no Git.

## Phase 2: Foundational

**Objetivo**: Fornecer um formato validado e identidade de execução para todas as histórias.

- [ ] T004 Implementar normalização e validação dos parâmetros `PipelineTool.procedure`, `PipelineTool.params.classes`, `PipelineTool.params.method`, `PipelineTool.params.intensity` e `PipelineTool.position`, conforme [data-model.md](./data-model.md#configuração-da-etapa), em `projects/utils/anonymization.js`.
- [ ] T005 Implementar fingerprint determinístico de fonte, efeitos anteriores relevantes e opções confirmadas usando [data-model.md](./data-model.md#snapshot-de-execução) em `projects/utils/anonymization.js`.
- [ ] T006 Definir a persistência dos campos `AnonymizationRun.runId`, `AnonymizationRun.caller`, `AnonymizationRun.project`, `AnonymizationRun.sourceId`, `AnonymizationRun.sourceKey`, `AnonymizationRun.sourceHash`, `AnonymizationRun.prefixFingerprint`, `AnonymizationRun.optionsFingerprint`, `AnonymizationRun.projectVersion`, `AnonymizationRun.quotaReservation`, `AnonymizationRun.status`, `AnonymizationRun.deadline`, `AnonymizationRun.progress`, `AnonymizationRun.warningSentAt`, `AnonymizationRun.outputReference`, `AnonymizationRun.metadata`, `AnonymizationRun.error` e `AnonymizationRun.cleanupState`, cada campo conforme [data-model.md](./data-model.md#snapshot-de-execução), em `projects/models/anonymizationRun.js`.
- [ ] T007 Integrar `anonymize_video` aos filtros e validadores da pipeline sem alterar a seleção de ferramentas de imagem em `projects/utils/video.js`.
- [ ] T008 Integrar despacho, correlação, deadline e callbacks tipados do worker mantendo o payload legado em `Tools/video/video.py`.

## Phase 3: User Story 1 — Configurar e pré-visualizar (Priority: P1)

**Goal**: Selecionar classes, estilo e intensidade, validar o pedido e mostrar preview sem declarar ausência global de alvos.

**Independent Test**: Com vídeo anotado de rostos e matrículas, testar cada classe e ambas as classes; validar estilo/intensidade e rejeitar seleção vazia/opções inválidas antes de quota. Um preview sem deteções nunca produz estado integral `no_targets`.

### Testes da User Story 1

- [ ] T009 [P] [US1] Testar classes permitidas, classes vazias/desconhecidas e combinações de estilo/intensidade em `projects/tests/anonymization-validation.test.js`.
- [ ] T010 [P] [US1] Testar deteções falsas/sintéticas por classe e aplicação apenas às classes selecionadas em `Tools/video/tests/test_anonymization_preview.py`.
- [ ] T011 [US1] Criar teste que falha antes da integração: preview parcial sem deteções não responde `no_targets` e não debita quota, em `projects/tests/anonymization-preview.test.js`.

### Implementação da User Story 1

- [ ] T012 [US1] Implementar interface de deteção substituível, carregamento validado dos modelos escolhidos e pontuação por classe em `Tools/video/detection.py`.
- [ ] T013 [US1] Implementar mosaico e desfocagem gaussiana com três níveis e limites de bounding box em `Tools/video/masks.py`.
- [ ] T014 [US1] Integrar parâmetros validados e preview no editor; usar `PipelineTool.params.classes`, `PipelineTool.params.method` e `PipelineTool.params.intensity` de [data-model.md](./data-model.md#configuração-da-etapa) em `frontend/components/toolbar/anonymize-tool.tsx`.
- [ ] T015 [US1] Validar pedido no servidor antes de qualquer reserva e encaminhar preview sem afirmar ausência integral em `projects/routes/projects.js`.
- [ ] T016 [US1] Integrar a ferramenta na barra, tipos e mutações existentes em `frontend/components/toolbar/toolbar.tsx`, `frontend/lib/tool-types.ts` e `frontend/lib/mutations/projects.ts`.

**Checkpoint**: Opções válidas geram preview da classe pedida; inválidas são recusadas sem cobrança.

## Phase 4: User Story 2 — Anonimizar vídeo completo (Priority: P1)

**Goal**: Seguir e mascarar todos os alvos elegíveis, preservar áudio/duração e respeitar a ordem de efeitos e extração.

**Independent Test**: Com deteções controladas e vídeos anotados, 0,64 não inicia e 0,65 inicia; verificar cobertura ≥98% com pelo menos 100 ocorrências por classe, zero máscaras no controlo sem alvos, duração ±1 frame, áudio conservado e frames extraídos já mascarados.

### Testes da User Story 2

- [ ] T017 [P] [US2] Testar limiar inclusivo 0,65, tracking, perda/oclusão e reset em mudança de plano e fronteira de clip em `Tools/video/tests/test_tracking.py`.
- [ ] T018 [P] [US2] Testar cobertura one-to-one por IoU ≥0,5, pelo menos 100 ocorrências por classe e falsos positivos separados em `Tools/video/tests/test_anonymization_metrics.py`.
- [ ] T019 [P] [US2] Testar integração com áudio presente/ausente, duração ±1 frame, trim, speed, subtitles e extract_frames em `Tools/video/tests/test_video_processor.py`.
- [ ] T020 [US2] Testar ordenação do pipeline, compatibilidade com imagens, formatos/limites de perfil, recusa de utilizador anonymous e IDs externos, e ausência de cobrança/alteração de resultados em pedidos não autorizados em `projects/tests/video-pipeline.test.js`.

### Implementação da User Story 2

- [ ] T021 [US2] Implementar estado de tracking isolado por classe/plano/clip: `DetectedTarget.class`, `DetectedTarget.score`, `DetectedTarget.box`, `DetectedTarget.timestamp`, `DetectedTarget.trackerState`, `TrackedSegment.clip`, `TrackedSegment.shot`, `TrackedSegment.targets` e `TrackedSegment.timestamps`, cada campo conforme [data-model.md](./data-model.md#alvo-e-segmento-dados-transitórios), em `Tools/video/tracking.py`.
- [ ] T022 [US2] Implementar aplicação de deteção/tracking/máscara por fotograma e contabilização por classe em `Tools/video/anonymization.py`.
- [ ] T023 [US2] Inserir a etapa anonimização na posição ordenada antes de extract_frames e aplicar máscaras às coordenadas do frame corrente em `Tools/video/video_processor.py`.
- [ ] T024 [US2] Validar metadata de saída com ffprobe, áudio, duração, MP4/H.264/AAC e limpeza de ficheiro parcial em `Tools/video/video_processor.py`.
- [ ] T025 [US2] Integrar implementação e dependências aprovadas no container sem download de pesos durante o arranque em `Tools/video/requirements.txt` e `Tools/video/Dockerfile`.
- [ ] T026 [US2] Executar cinco medições CPU de 20 s/720p/30 fps para ambas as classes e registar ambiente, mediana, cobertura e limitações em `specs/002-anonymize-video/tasks.md`; se a mediana exceder 60 s ou cobertura ficar abaixo de 98%, iterar modelo/configuração/otimização e repetir, deixando a tarefa aberta e a release bloqueada até cumprir ambos os critérios.

**Checkpoint**: A saída integral só é publicada depois de todas as classes pedidas serem processadas com sucesso e passar validação.

## Phase 5: User Story 3 — Falhas, ausência de alvos e recuperação (Priority: P1)

**Goal**: Apresentar estados por vídeo, aplicar avisos, recuperar execuções idempotentes e liquidar quota sem duplicação.

**Independent Test**: Exercitar zero alvos após scan completo, falha de modelo/tracker, timeout 59/60 s, reenvio, cancelamento e resposta tardia; confirmar liquidação única, outputs anteriores e resultados independentes preservados.

### Testes da User Story 3

- [ ] T027 [P] [US3] Testar transições de `AnonymizationRun.status`, deduplicação de `AnonymizationRun.runId`, deadline, `AnonymizationRun.warningSentAt` e DA-08 (fonte/efeito/ordem alterados pedem confirmação sem cobrança; alteração não relacionada prossegue) conforme [data-model.md](./data-model.md#snapshot-de-execução) em `projects/tests/anonymization-run.test.js`.
- [ ] T028 [P] [US3] Testar `no_targets` apenas após scan completo, falhas de modelo/tracking e ausência de output desprotegido em `Tools/video/tests/test_anonymization_worker.py`.
- [ ] T029 [US3] Testar reserva/libertação por resultado, repetição, cancelamento, expiração e resposta tardia em `projects/tests/anonymization-quota.test.js`.

### Implementação da User Story 3

- [ ] T030 [US3] Persistir `AnonymizationRun.status`, `AnonymizationRun.progress`, `AnonymizationRun.warningSentAt`, `AnonymizationRun.outputReference`, `AnonymizationRun.metadata`, `AnonymizationRun.error` e `AnonymizationRun.cleanupState`, cada campo conforme [data-model.md](./data-model.md#snapshot-de-execução), em `projects/models/anonymizationRun.js` e `projects/controllers/process.js`.
- [ ] T031 [US3] Revalidar `AnonymizationRun.sourceKey`, `AnonymizationRun.sourceHash` e `AnonymizationRun.prefixFingerprint` conforme [data-model.md](./data-model.md#snapshot-de-execução) antes da quota; ignorar alterações não relacionadas e pedir reconfirmação sem cobrança em caso de alteração relevante (DA-08) em `projects/routes/projects.js`.
- [ ] T032 [US3] Ligar reserva/liquidação idempotentes e compensação da parcela sem output publicado ao serviço de quota em `projects/utils/quota.js` e `users/routes/users.js`.
- [ ] T033 [US3] Emitir estado por resultado, evento único aos 60 s e status tipado `no_targets`/`failed` em `Tools/video/video.py` e `projects/routes/projects.js`.
- [ ] T034 [US3] Garantir que falhas/cancelamento limpam temporários sem substituir resultados anteriores nem aceitar resposta tardia em `projects/controllers/result.js` e `projects/controllers/project.js`.
- [ ] T035 [US3] Apresentar progresso, aviso de 60 s, reconfirmação de snapshot obsoleto e resultado de zero alvos em `frontend/components/toolbar/anonymize-tool.tsx` e `frontend/providers/project-provider.tsx`.

**Checkpoint**: Cada vídeo tem estado terminal coerente; repetição não cobra nem publica em duplicado; output desprotegido nunca aparece como sucesso.

## Phase 6: Polish e verificação transversal

- [ ] T036 [P] Atualizar documentação do uso, dependências/modelos e configuração externa em `README.md` e `Tools/video/README.md`.
- [ ] T037 Executar cenários do [quickstart.md](./quickstart.md), regressão dos fluxos existentes de vídeo/imagem e integração Compose; registar comandos, resultados e limitações em `specs/002-anonymize-video/tasks.md`.
- [ ] T038 Verificar ligações REQ-F3-BLUR/COM → componentes → testes e registar evidência de revisão independente em `docs/fase-3/relatorio-uc-f3-02.md`.

## Dependências e ordem

- Setup T001–T003 não depende de implementação; T012/T025 aguardam decisão e versão aprovadas em T001. T002/T003 podem correr em paralelo.
- Fundação T004–T008 precede as histórias; T004 e T005 partilham módulo e são sequenciais; T006 depende de T005; T007 depende de T004; T008 depende do contrato de dados de T006.
- US1 (T009–T016) usa fundação. T009 e T010 podem correr em paralelo; T011 é escrito e confirmado falhante antes de T015 e reexecutado após integração; T014 depende de T009 e T010; T015 depende de T004/T005/T007; T016 depende de T014/T015.
- US2 (T017–T026) depende de T001 e da configuração/contrato de US1. Escrever T017–T020 antes de implementar e confirmar que os testes de comportamento falham; T017/T018 podem correr em paralelo. T020 depende de T007. T021 precede T022, que precede T023; T024 depende de T023; T025 depende de T001; T026 depende de T025.
- US3 (T027–T035) depende do pipeline de US2. T027/T028 podem correr em paralelo; T029 depende de T006; T030/T031 dependem de T027; T032 depende de T030; T033 depende de T008/T030; T034 depende de T032/T033; T035 depende de T033.
- Polish T036–T038 depende de todas as histórias; T037 depende de T036 e das suites concluídas; T038 depende de T037.

## Oportunidades de paralelismo

- Setup: T002 e T003, em paralelo com T001.
- US1: T009 e T010 em paralelo; desenvolvimento da UI T014 pode começar depois dos contratos de validação, sem tocar o worker.
- US2: T017 e T018 em paralelo; T017–T020 são escritos e confirmados falhantes antes das implementações, depois repetidos para verde.
- US3: T027 e T028 em paralelo; T029 pode ser preparado contra o contrato de quota.

## Estratégia de implementação

1. Completar avaliação/modelos e fundação.
2. Entregar US1 como MVP de configuração e preview com resultados sintéticos, autorização e validação sem cobrança indevida.
3. Implementar US2 para vídeo integral, tracking, máscaras e compatibilidade da pipeline; aceitar como entrega apenas se os critérios de cobertura e latência forem demonstrados.
4. Implementar US3 antes de expor a execução como fluxo fiável, cobrindo quota, falhas, aviso e recuperação.
5. Executar quickstart, regressão e integração Compose; marcar tarefas só quando implementação e evidência associada estiverem concluídas.
