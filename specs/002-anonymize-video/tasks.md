# Tarefas: Anonimizar rostos e matrículas

**Input**: Artefactos de `specs/002-anonymize-video/`.

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).

**Testes**: Incluídos porque a especificação exige critérios mensuráveis de privacidade, quota, pipeline e desempenho.

As secções de evidência anteriores são registos cronológicos do estado à data.
O estado atual das tarefas é indicado pelas caixas e pela secção DA-22 final;
notas antigas de bloqueio não substituem esta atualização.

## Formato

Cada tarefa segue `- [ ] Tnnn [P?] [USn?] descrição com caminho`. `[P]` só indica trabalho em ficheiros distintos que não depende de tarefa por concluir.

## Phase 1: Setup

**Objetivo**: Preparar avaliação reproduzível do worker e fixar a escolha de dependências/modelos.

- [X] T001 Avaliar candidatos de deteção/tracking para faces e matrículas com dados anotados e ensaio CPU, registar versão, licença, hashes e resultados em `specs/002-anonymize-video/research.md` e acrescentar a decisão de modelo como DA-09 em `docs/fase-3/decisoes.md` sem substituir DA-04.
- [X] T002 [P] Preparar fixtures sintéticas de bounding boxes, scores, mudanças de plano e fronteiras de clip em `Tools/video/tests/fixtures/anonymization/README.md`.
- [X] T003 [P] Documentar versões/hashes dos modelos fixados para a modalidade assistida local e caminho de carregamento em `Tools/video/models/README.md` sem incluir pesos no Git; distribuição externa permanece sujeita a revisão de licença/proveniência.

## Phase 2: Foundational

**Objetivo**: Fornecer um formato validado e identidade de execução para todas as histórias.

- [X] T004 Implementar normalização e validação dos parâmetros `PipelineTool.procedure`, `PipelineTool.params.classes`, `PipelineTool.params.method`, `PipelineTool.params.intensity` e `PipelineTool.position`, conforme [data-model.md](./data-model.md#configuração-da-etapa), em `projects/utils/anonymization.js`.
- [X] T005 Implementar fingerprint determinístico de fonte, efeitos anteriores relevantes e opções confirmadas usando [data-model.md](./data-model.md#snapshot-de-execução) em `projects/utils/anonymization.js`.
- [X] T006 Definir a persistência dos campos `AnonymizationRun.runId`, `AnonymizationRun.caller`, `AnonymizationRun.project`, `AnonymizationRun.sourceId`, `AnonymizationRun.sourceKey`, `AnonymizationRun.sourceHash`, `AnonymizationRun.prefixFingerprint`, `AnonymizationRun.optionsFingerprint`, `AnonymizationRun.projectVersion`, `AnonymizationRun.quotaReservation`, `AnonymizationRun.status`, `AnonymizationRun.deadline`, `AnonymizationRun.progress`, `AnonymizationRun.warningSentAt`, `AnonymizationRun.outputReference`, `AnonymizationRun.metadata`, `AnonymizationRun.error` e `AnonymizationRun.cleanupState`, cada campo conforme [data-model.md](./data-model.md#snapshot-de-execução), em `projects/models/anonymizationRun.js`.
- [X] T007 Integrar `anonymize_video` aos filtros e validadores da pipeline sem alterar a seleção de ferramentas de imagem em `projects/utils/video.js`.
- [X] T008 Integrar despacho, correlação, deadline e callbacks tipados do worker mantendo o payload legado em `Tools/video/video.py`.

## Phase 3: User Story 1 — Configurar e pré-visualizar (Priority: P1)

**Goal**: Selecionar classes, estilo e intensidade, validar o pedido e mostrar preview sem declarar ausência global de alvos.

**Independent Test**: Com vídeo anotado de rostos e matrículas, testar cada classe e ambas as classes; validar estilo/intensidade e rejeitar seleção vazia/opções inválidas antes de quota. Um preview sem deteções nunca produz estado integral `no_targets`.

### Testes da User Story 1

- [X] T009 [P] [US1] Testar classes permitidas, classes vazias/desconhecidas e combinações de estilo/intensidade em `projects/tests/anonymization-validation.test.js`.
- [X] T010 [P] [US1] Testar deteções falsas/sintéticas por classe e aplicação apenas às classes selecionadas em `Tools/video/tests/test_anonymization_preview.py`.
- [X] T011 [US1] Criar teste que falha antes da integração: preview parcial sem deteções não responde `no_targets` e não debita quota, em `projects/tests/anonymization-preview.test.js`.

### Implementação da User Story 1

- [X] T012 [US1] Implementar interface de deteção substituível, carregamento validado por hash dos modelos locais DA-22 e pontuação por classe em `Tools/video/detection.py`.
- [X] T013 [US1] Implementar mosaico e desfocagem gaussiana com três níveis e limites de bounding box em `Tools/video/masks.py`.
- [X] T014 [US1] Integrar parâmetros validados e preview no editor; usar `PipelineTool.params.classes`, `PipelineTool.params.method` e `PipelineTool.params.intensity` de [data-model.md](./data-model.md#configuração-da-etapa) em `frontend/components/toolbar/anonymize-tool.tsx`.
- [X] T015 [US1] Validar pedido no servidor antes de qualquer reserva e encaminhar preview sem afirmar ausência integral em `projects/routes/projects.js`.
- [X] T016 [US1] Integrar a ferramenta na barra, tipos e mutações existentes em `frontend/components/toolbar/toolbar.tsx`, `frontend/lib/tool-types.ts` e `frontend/lib/mutations/projects.ts`.

**Checkpoint**: Opções válidas geram preview da classe pedida; inválidas são recusadas sem cobrança.

## Phase 4: User Story 2 — Anonimizar vídeo completo (Priority: P1)

**Goal**: Seguir e mascarar todos os alvos elegíveis, preservar áudio/duração e respeitar a ordem de efeitos e extração.

**Independent Test**: Com deteções controladas e vídeos anotados, 0,64 não inicia e 0,65 inicia; verificar cobertura ≥80% com pelo menos 100 ocorrências por classe, zero máscaras no controlo sem alvos, duração ±1 frame, áudio conservado e frames extraídos já mascarados.

### Testes da User Story 2

- [X] T017 [P] [US2] Testar limiar inclusivo 0,65, tracking, perda/oclusão e reset em mudança de plano e fronteira de clip em `Tools/video/tests/test_tracking.py`.
- [X] T018 [P] [US2] Testar cobertura one-to-one por IoU ≥0,5, pelo menos 100 ocorrências por classe e falsos positivos separados em `Tools/video/tests/test_anonymization_metrics.py`.
- [X] T019 [P] [US2] Testar integração com áudio presente/ausente, duração ±1 frame, trim, speed, subtitles e extract_frames em `Tools/video/tests/test_video_processor.py`.
- [X] T020 [US2] Testar ordenação do pipeline, compatibilidade com imagens, formatos/limites de perfil, recusa de utilizador anonymous e IDs externos, e ausência de cobrança/alteração de resultados em pedidos não autorizados em `projects/tests/video-pipeline.test.js`.

### Implementação da User Story 2

- [X] T021 [US2] Implementar estado de tracking isolado por classe/plano/clip: `DetectedTarget.class`, `DetectedTarget.score`, `DetectedTarget.box`, `DetectedTarget.timestamp`, `DetectedTarget.trackerState`, `TrackedSegment.clip`, `TrackedSegment.shot`, `TrackedSegment.targets` e `TrackedSegment.timestamps`, cada campo conforme [data-model.md](./data-model.md#alvo-e-segmento-dados-transitórios), em `Tools/video/tracking.py`.
- [X] T022 [US2] Implementar aplicação de deteção/tracking/máscara por fotograma e contabilização por classe em `Tools/video/anonymization.py`.
- [X] T023 [US2] Inserir a etapa anonimização na posição ordenada antes de extract_frames e aplicar máscaras às coordenadas do frame corrente em `Tools/video/video_processor.py`.
- [X] T024 [US2] Validar metadata de saída com ffprobe, áudio, duração, MP4/H.264/AAC e limpeza de ficheiro parcial em `Tools/video/video_processor.py`.
- [X] T025 [US2] Integrar a modalidade assistida e as dependências no container sem download de pesos durante o arranque em `Tools/video/requirements.txt` e `Tools/video/Dockerfile`.
- [X] T026 [US2] Executar cinco medições CPU de 20 s/720p/30 fps para ambas as classes e registar mediana, cobertura e limitações; aplicar os critérios DA-22 de 80% em sequências contínuas de primeiro plano e mediana até 120 s. A meta automática de 98% e a generalização para cenas de rua continuam não demonstradas.

**Checkpoint**: A saída integral só é publicada depois de todas as classes pedidas serem processadas com sucesso e passar validação.

## Phase 5: User Story 3 — Falhas, ausência de alvos e recuperação (Priority: P1)

**Goal**: Apresentar estados por vídeo, aplicar avisos, recuperar execuções idempotentes e liquidar quota sem duplicação.

**Independent Test**: Exercitar zero alvos após scan completo, falha de modelo/tracker, timeout 59/60 s, reenvio, cancelamento e resposta tardia; confirmar liquidação única, outputs anteriores e resultados independentes preservados.

### Testes da User Story 3

- [X] T027 [P] [US3] Testar transições de `AnonymizationRun.status`, deduplicação de `AnonymizationRun.runId`, deadline, `AnonymizationRun.warningSentAt` e DA-08 (fonte/efeito/ordem alterados pedem confirmação sem cobrança; alteração não relacionada prossegue) conforme [data-model.md](./data-model.md#snapshot-de-execução) em `projects/tests/anonymization-run.test.js`.
- [X] T028 [P] [US3] Testar `no_targets` apenas após scan completo, falhas de modelo/tracking e ausência de output desprotegido em `Tools/video/tests/test_anonymization_worker.py`.
- [X] T029 [US3] Testar reserva/libertação por resultado, repetição, cancelamento, expiração e resposta tardia em `projects/tests/anonymization-quota.test.js`.

### Implementação da User Story 3

- [X] T030 [US3] Persistir `AnonymizationRun.status`, `AnonymizationRun.progress`, `AnonymizationRun.warningSentAt`, `AnonymizationRun.outputReference`, `AnonymizationRun.metadata`, `AnonymizationRun.error` e `AnonymizationRun.cleanupState`, cada campo conforme [data-model.md](./data-model.md#snapshot-de-execução), em `projects/models/anonymizationRun.js` e `projects/controllers/process.js`.
- [X] T031 [US3] Revalidar `AnonymizationRun.sourceKey`, `AnonymizationRun.sourceHash` e `AnonymizationRun.prefixFingerprint` conforme [data-model.md](./data-model.md#snapshot-de-execução) antes da quota; ignorar alterações não relacionadas e pedir reconfirmação sem cobrança em caso de alteração relevante (DA-08) em `projects/routes/projects.js`.
- [X] T032 [US3] Ligar reserva/liquidação idempotentes e compensação da parcela sem output publicado ao serviço de quota em `projects/utils/quota.js` e `users/routes/users.js`.
- [X] T033 [US3] Emitir estado por resultado, evento único aos 60 s e status tipado `no_targets`/`failed` em `Tools/video/video.py` e `projects/routes/projects.js`.
- [X] T034 [US3] Garantir que falhas/cancelamento limpam temporários sem substituir resultados anteriores nem aceitar resposta tardia em `projects/controllers/result.js` e `projects/controllers/project.js`.
- [X] T035 [US3] Apresentar progresso, aviso de 60 s, reconfirmação de snapshot obsoleto e resultado de zero alvos em `frontend/components/toolbar/anonymize-tool.tsx` e `frontend/providers/project-provider.tsx`.

**Checkpoint**: Cada vídeo tem estado terminal coerente; repetição não cobra nem publica em duplicado; output desprotegido nunca aparece como sucesso.

## Phase 6: Polish e verificação transversal

- [X] T036 [P] Atualizar documentação do uso, dependências/modelos e configuração externa em `README.md` e `Tools/video/README.md`.
- [X] T037 Executar os cenários assistidos aplicáveis do [quickstart.md](./quickstart.md), regressões do worker/API/quota e integração Compose; registar comandos, resultados e limitações em `specs/002-anonymize-video/tasks.md`.
- [X] T038 Verificar ligações REQ-F3-BLUR/COM → componentes → testes e registar evidência de revisão independente em `docs/fase-3/relatorio-uc-f3-02.md`.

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

## Evidência de implementação (2026-12-22)

- T002: fixture sintética e README criados; estes dados validam formato e lógica, não precisão real de detetores.
- T004–T007: módulo de normalização/fingerprint, schema Mongoose, filtro video-only, validação de ordem antes de `extract_frames` e rejeição de uso anónimo adicionados.
- T009: `node --test projects/tests/anonymization-validation.test.js` — passou (4 casos internos).
- T013: `python3 -m pytest -q Tools/video/tests/test_anonymization_masks.py` — 8 passaram.
- Verificação transversal executada: `node --check` em `projects/utils/anonymization.js`, `projects/utils/video.js`, `projects/routes/projects.js` e `projects/models/anonymizationRun.js` — passou; `python3 -m pytest -q Tools/video/tests` — 118 passaram, 1 ignorado, 1 aviso de depreciação Pillow.
- T001/T003/T010–T012 e restantes tarefas continuam abertas quando dependem de pesos avaliados, integração do worker, frontend, quotas, tracking, cobertura/performance ou regressão. T001 é bloqueio material: não existe corpus anotado representativo no repositório, e fixtures sintéticas não provam cobertura de 98%.
- A primeira execução Node sem isolamento falhou por falta da dependência local `uuid`; o teste de validação substitui esse import porque não testa geração de UUID. A suite completa de vídeo passou, mas não foram executados quickstart, frontend, Compose nem suite completa do serviço `projects`.

### Continuação da implementação

- T010/T017/T018/T022: detetores injetados, isolamento de classes, associação em planos/clips, limiar inclusivo e correspondência por IoU testados com dados sintéticos. Os casos de métrica incluem 100 ocorrências sintéticas por classe. DA-11 documenta a associação e a estimativa de cortes.
- T019/T023/T024 (parcial): o detetor recebe o fotograma com os efeitos espaciais anteriores aplicados. A extração usa vídeo mascarado e o preview de zero deteções permanece parcial. O worker verifica codec, áudio e duração antes de promover o ficheiro temporário da etapa. Foram exercitados áudio presente e ausente, falha de deteção e preservação de uma saída anterior. Continuam pendentes combinações completas com efeitos temporais e legendas e a validação do fluxo de publicação final.
- T001/T003/T012/T025/T026: avaliação de modelos, hashes e critérios de aceitação em dados reais pendentes. A API responde com indisponibilidade para preview/exportação de vídeo com esta etapa antes de enviar para a fila ou reservar quota.
- Verificação dirigida com pytest e testes Node de validação aprovada. A validação Node cobre utilitários, não é uma verificação das rotas em Compose.
- `python3 -m pytest -q Tools/video/tests` — 133 passaram, 1 ignorado e 1 aviso de depreciação Pillow. `node projects/tests/anonymization-validation.test.js` — 5 casos aprovados, incluindo alterações irrelevantes à fonte escolhida. `node --check projects/routes/projects.js` e `git diff --check` aprovados.

### Ordem temporal e respostas do worker

- T019/T023: testes de ordem com `speed → trim` antes e depois da anonimização (duas falhas reproduzidas antes da alteração e corrigidas), legendas em ambas as posições com renderizador substituído, áudio e extração de frames mascarados. DA-12 regista as fronteiras de etapa e o formato de resposta.
- T028: sete testes de callback com transporte simulado, incluindo varrimento integral de vídeo com ambas as classes, falhas de modelo/tracking e ausência de artefactos em falhas ou expiração. O host não tem as dependências do transporte e não dispõe de acesso ao socket Docker. A integração RabbitMQ/Compose continua por verificar.
- T008/T033 (parcial): resposta correlacionada com resultado tipado e prazo verificado no worker. Falta o despacho pela API, o aviso de 60 s e o consumo dos estados pelo orquestrador. A expiração é cooperativa e pode aguardar o fim de uma chamada em curso.
- T024 (parcial): a etapa de máscara valida o seu próprio ficheiro. Falta verificar a validação do artefacto final quando há etapas posteriores. A aceitação de modelos e a abertura da funcionalidade continuam pendentes.
- `python3 -m pytest -q Tools/video/tests` — 144 passaram, 1 ignorado e 1 aviso de depreciação Pillow. Após apertar a validação do conjunto de classes na resposta, `python3 -m pytest -q Tools/video/tests/test_anonymization_worker.py` — 7 passaram. `git diff --check` aprovado.

### Avaliação, preview e quota

- T001/T003/T012/T025/T026 (parcial): pesos YuNet e LPD-YuNet fixados por hashes para avaliação, dois adaptadores CPU, dependência no contentor e volume só de leitura. Nenhum modelo aprovado. Nos 66 fotogramas anotados PP4AV, resolução base: 38/102 rostos, 1/248 matrículas. Entrada a 2×: 36/102 e 14/248, respetivamente. Cinco tempos de vídeo sintético: mediana 35,295 s, com 600 falsos positivos de matrícula por corrida. A triagem não mede a cobertura em sequências contínuas. DA-13 e `research.md` documentam a rejeição.
- T011/T014–T016: preview de avaliação integrado no editor, atrás de configuração do operador. A resposta parcial com zero deteções é publicada como preview. O teste de fluxo verifica recusa de perfil anónimo, envio, prazo, resposta parcial, ausência de reserva, reenvio idempotente do callback e limpeza. Foi executado em contentor com MongoDB real, transporte e armazenamento simulados. A compilação Next.js passou.
- T021/T024: trilhos mantêm classe, plano, clip, caixa e tempo de cada alvo. Verificação de formato, codecs, áudio e duração também nas etapas seguintes à máscara, antes de substituir a saída. Um teste injeta uma etapa posterior que remove áudio e confirma que a saída anterior permanece.
- T029/T032 (parcial para T032): o serviço users aceita reserva do lote e liquidação por saída com proteção de concorrência. Os testes cobrem reenvio, libertação, expiração, concorrência, reserva insuficiente e uma liquidação tardia. O teste em MongoDB via Compose passou. A exportação em projects ainda não chama esta reserva.
- T036/T038 (parcial para T038): documentação de uso, pesos externos e avaliação. Mapa inicial de evidência em `docs/fase-3/relatorio-uc-f3-02.md`. A revisão independente permanece aberta.
- `docker compose build video_tool projects users frontend` e `docker compose config --quiet` passaram. A suite Python passou com 145 testes e 1 ignorado. Os testes Node de preview e quota passaram. A integração completa API Gateway → RabbitMQ → armazenamento e o cenário de exportação continuam em aberto.
- Smoke test do worker compilado em Docker, com os pesos montados só para leitura: o vídeo sintético gerou um preview de exatamente 3,0 s com `partial: true`. As 90 máscaras indevidas de matrícula repetiram o problema do controlo integral.

### Integração da exportação e recuperação

- T008/T020/T027/T030–T035: a API liga confirmação, despacho e correlação por saída, progresso, aviso a partir de 60 s de etapa ativa, reserva e liquidação. O editor apresenta a confirmação, acompanha os estados e permite cancelar. Um resultado só entra na lista visível depois de concluir a liquidação. Um erro de quota ambíguo é recuperado com a mesma identidade. Ver DA-15.
- `docker run ... picturas-projects … node --test tests/*.test.js`: 24 testes aprovados. As integrações de preview e exportação com MongoDB real passaram usando fila, serviço de quota e armazenamento simulados. A exportação validou confirmação obsoleta sem reserva, conta anónima, isolamento entre contas, duplicação, 59/61 s, perda da resposta de quota após liquidação, preservação da saída anterior, cancelamento e resposta tardia.
- `docker compose build frontend api_gateway projects video_tool` passou. `python3 -m pytest -q Tools/video/tests`: 145 aprovados, 1 ignorado. O smoke `Tools/video/tests/anonymization_rabbit_smoke.py` passou em contentor com RabbitMQ real numa fila privada. O worker aceitou a pré-visualização e recusou a exportação sem pesos aprovados, sem artefacto.
- T001/T003/T012/T025/T026: avaliação adicional do YOLOv9-t-640 em 66 imagens PP4AV de Paris, 39/248 matrículas (15,73%) e 1 falso positivo a 0,65. Os candidatos continuam rejeitados e os registos de produção vazios. Falta cobertura representativa em sequências contínuas e validar novos pesos. Esta sessão não repetiu o ensaio de cinco vídeos com o novo candidato, já abaixo do limiar na triagem.
- T037/T038: não foi publicada uma exportação integral com modelos reais. O browser, a topologia completa gateway → fila → armazenamento para exportação e a revisão independente continuam por verificar.

### Seguimento real e revalidação da aceitação (2026-12-23)

- T001: avaliação CPU por classe registada em `research.md` e DA-16, com candidatos identificados por hash. A avaliação dos candidatos terminou com rejeição, não com aprovação de pesos. FaceOcc1 (892 ocorrências) e AGH SRC1 (513 ocorrências) deram cobertura em sequências contínuas, em complemento à amostra PP4AV.
- T003/T012/T025/T026: permanecem pendentes os pesos aprovados e o ensaio elegível de aceitação com ambos os alvos. Melhor resultado facial no FaceOcc1: 469/892 (52,58%). Matrículas YOLOv9 em AGH: 513/513, mas no PP4AV 96/248 (38,71%) com regiões. A configuração de regiões foi mantida fora do runtime. A triagem EULPR foi registada em DA-17 e não fornece evidência para aprovar um modelo.
- T037 (parcial): regressão do worker com 147 testes aprovados e um ignorado. O teste dirigido de avaliação foi repetido depois de acrescentar a validação do hash e passou (3 casos). A regressão de projects teve 25 testes aprovados. As integrações com MongoDB passaram. A pré-visualização e a rejeição sem artefacto de exportação com pesos por aprovar passaram em RabbitMQ real numa fila privada. Falta a exportação real bem-sucedida e a execução integral do quickstart.
- T038 (parcial): verificação de rastreabilidade e casos negativos acrescentados ao relatório. O teste de integração confirmou que o orquestrador falha e liquida a zero quando o hash do modelo usado difere do registado, sem substituir uma saída existente. A revisão independente permanece pendente.

### Retoma de `$speckit-implement` (2026-12-23)

- Checklist `checklists/requirements.md`: 16/16 itens verificados. No início desta retoma havia seis tarefas abertas; T038 foi concluída após revisão e matriz de rastreabilidade, ficando cinco abertas: T003, T012, T025, T026 e T037.
- `python3 -m pytest -q Tools/video/tests` — 148 passaram, 1 ignorado; aviso de depreciação Pillow.
- `docker compose build projects video_tool` e `docker compose config --quiet` — passaram. A imagem atual do worker tem OpenCV 4.12.0; o volume `anonymization_models` está vazio.
- `docker compose run --rm --no-deps projects node --test tests/*.test.js` — 25 passaram.
- `docker compose run --rm --no-deps projects node --test tests/anonymization*.test.js tests/anonymization*.integration.js` — 12 passaram, incluindo preview/exportação com MongoDB real e dependências de fila, quota e storage simuladas.
- `docker compose exec -T users node --test tests/anonymization-quota.test.js tests/anonymization-quota.integration.js` — 4 passaram.
- `docker compose exec -T frontend ./node_modules/.bin/eslint eslint.config.mjs`, `node --check frontend/eslint.config.mjs` e `git diff --check` — passaram. A configuração Flat ESLint ignora dependências e artefactos gerados.
- Não foi possível executar pytest dentro da imagem de produção do worker (`No module named pytest`); a suite completa passou no host. Um primeiro teste amplo de integrações de projects também falhou porque `silence-reconciliation.integration.js` exige `INTERNAL_QUOTA_TOKEN`, ausente nessa execução. Os testes de anonimização e todos os testes unitários atuais de projects passaram nas execuções posteriores.
- T003/T012/T025/T026 continuam abertas: os modelos medidos foram rejeitados, não há pesos aprovados nem montados, e não existe ensaio elegível de cobertura/desempenho que permita aprovar a exportação. Os adaptadores de avaliação e a verificação de hashes não alteram esse bloqueio.
- T037 continua parcial: regressões automatizadas e builds foram repetidos, mas falta exportação integral com modelos aceites e executar o quickstart de ponta a ponta. T038 foi concluída após acrescentar a matriz de rastreabilidade ao relatório e receber a revisão independente automatizada documentada abaixo.
- DA-17 documenta a triagem inicial do EULPR. Naquele ponto, o model card não bastava para aprovar BLUR-006/008 e os pesos não tinham sido descarregados nem executados. A autorização posterior e a avaliação local estão registadas em DA-18 abaixo; os registos de produção continuam sem alterações.
- Revisão automatizada independente por um agente `code-review`: nenhum problema significativo encontrado na implementação revista. Limites declarados pelo revisor: sem pesos disponíveis, sem exportação real e integração RabbitMQ/Compose parcial. A matriz e esta evidência concluem T038. A validação do estudante prevista na constituição continua explicitamente pendente antes da release.

### Avaliação local EULPR autorizada (2026-12-23)

- DA-18 regista a autorização posterior a DA-17: foi descarregado o peso EULPR e foram extraídas, por HTTP Range, apenas as 66 imagens selecionadas do PP4AV. O arquivo completo de imagens de 4,51 GB não foi descarregado; dados e pesos permaneceram fora do Git.
- `PYTHONPATH=Tools/video python3 Tools/video/evaluate_anonymization_stills.py <subset-66.zip> <annotations.zip> <empty-model-dir> --target plates --eulpr-model <eulpr.onnx>` — 66 imagens, 248 matrículas anotadas, 0 correspondências a score ≥0,65/IoU ≥0,5, 71 deteções sem correspondência. O peso SHA-256 `e1847e05deb8da3392b9a3a03b17b7ef0458e76609792ee631bcfecfb2a7b010`; metadados ONNX declaram AGPL-3.0, divergindo do Modified MIT do repositório. Ver método e limites em `research.md`.
- T001 está concluída como avaliação e rejeição dos candidatos, não como aprovação de modelos. T003, T012 e T025 continuam abertas por não haver modelos aprovados; T026 não cumpre cobertura e não tem ensaio simultâneo elegível de cinco vídeos. T037 continua parcial: esta triagem não substitui exportação integral, cenário Compose completo ou quickstart com pesos aceites.
- O avaliador EULPR foi integrado apenas em `evaluation_detectors.py` e `evaluate_anonymization_stills.py`, com hash fixo e seleção de classe para reproduzir a amostra. `python3 -m pytest -q Tools/video/tests/test_anonymization_evaluation.py` — 4 passaram; a avaliação repetida produziu o mesmo 0/248 e 71 deteções sem correspondência. `python3 -m pytest -q Tools/video/tests` — 149 passaram, 1 ignorado, 1 aviso de depreciação Pillow. `docker compose build video_tool`, `docker compose config --quiet`, `python3 -m py_compile` nos dois avaliadores e `git diff --check` passaram.
- T037 continua aberta: os testes e o build não substituem a exportação integral com modelos aprovados nem o quickstart de ponta a ponta. A exportação permanece corretamente fechada.
- Para responder se era possível continuar a procurar candidatos, foram testados fora do repositório RetinaFace MobileNetV2 e ResNet34 e RF-DETR-Large: FaceOcc1, respetivamente, 734/892 e 559/892 rostos; PP4AV, MobileNetV2 35/102 rostos e RF-DETR 28/248 matrículas. Hashes, configuração e ressalvas de domínio/licença estão em `research.md` e DA-19. Nenhum passa 98%; os ficheiros de pesos continuam fora do Git/runtime. Estes tempos e clips não fecham T026.
- T003/T012/T025/T026/T037 permanecem abertas. Ainda são necessários modelos aprováveis e anotação representativa para ambas as classes; não é possível fechar a exportação real nem aceitar os critérios com os resultados atuais.

### Série completa de normalização da avaliação
- T026, vídeo de controlo 720p30, 20 s, YuNet e YOLOv9-t com `--grid 2`, OpenCV 5.1.0, duas threads. Cinco tempos de 195,879 / 202,626 / 191,552 / 190,039 / 190,563 s, mediana 191,552 s, zero máscaras nas duas classes. A máquina teve atividade concorrente. Esta variante excede 60 s e falhou também a cobertura no PP4AV. RFB-640 sem grelha obteve 6/102 rostos na mesma amostra. Mantém-se o bloqueio de exportação.
- T037, teste isolado com o cliente de armazenamento de projects no Compose, gravação e leitura de um MP4 temporário no SeaweedFS com igualdade dos bytes e limpeza. Não comprova exportação com modelos aprovados.
- T037, regressão conjunta de 23/12. `python3 specs/002-anonymize-video/tests/export_gate.py` e repetição com `TEST_PROFILE=premium` passaram através do nginx e gateway. Opções vazias devolveram 422, exportação sem aprovação devolveu 503, sem resultados e com operações restantes inalteradas. A suite de vídeo passou 157 testes e a suite Node conjunta passou 36. A exportação integral com modelos aprovados continua em falta.

### T026 — iteração DA-21 de 2026-12-23

- [Resultados e hashes](research.md) e [comandos](quickstart.md) para Meridian Blur 1 FP32 e INT8, SCRFD 2.5G e 10G, YOLOv9-t com grelhas 3×3/5×5 e seguimento experimental por fluxo ótico. Na amostra PP4AV a grelha 5×5 melhorou as matrículas de 96/248 com 2×2 para 165/248. FaceOcc1 passou de 668 para 731 correspondências em 892 ocorrências com SCRFD 2.5G e fluxo.
- `PYTHONPATH=/tmp/picturas-002-alternative:/tmp/ras-video-worker-deps:Tools:Tools/video python3 -m pytest -q Tools/video/tests` passou 162 testes com um aviso Pillow. Após ajuste da continuação de trajetórias, 16 testes focados de avaliação, métricas e tracking passaram. `git diff --check` passou.
- Nenhuma configuração passou a triagem de cobertura. Sem aprovação ou alteração dos limiares. T003, T012, T025, T026 e T037 continuam abertas.

### Modalidade assistida, DA-22

- [X] T039 Definir condições de medição, calibrar deteção, verificar pesos e executar a série no Compose.
- [X] T040 Reter rascunhos privados, autorizar revisão e processar correções temporizadas com controlo de versão.
- [X] T041 Implementar leitor integral, correções manuais, aviso de falhas e confirmação por resultado.
- [X] T042 Validar fluxo real, ausência de publicação antecipada, extração, cancelamento e documentação.

### Evidência de aceitação da modalidade assistida (DA-22)

- Os pesos montados no worker foram verificados por SHA-256: SCRFD 2.5G
  `3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e` e
  YOLOv9-t 640
  `c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076`.
  O runtime observado foi OpenCV 4.12.0 e ONNX Runtime 1.32.0; os pesos não
  são incorporados na imagem nem no Git.
- Na avaliação contínua de primeiro plano reportada para DA-22, SCRFD 2.5G
  com fluxo ótico cobriu 731/892 rostos no FaceOcc1 (81,95%) e YOLOv9-t
  cobriu 513/513 matrículas no AGH SRC1 (100%), com seis deteções sem
  correspondência. São duas sequências de classe única; não demonstram
  generalização a cenários urbanos ou alvos distantes. A amostra PP4AV de
  rua permanece um diagnóstico separado.
- A repetição no worker Compose do ensaio CPU de 20 s/720p/30 fps com ambas
  as classes deu 59,375 / 59,085 / 59,000 / 58,921 / 59,230 s (mediana
  59,085 s). O controlo não produziu máscaras nas cinco execuções. Hardware:
  Intel Core i7-13650HX, 20 CPUs online; OpenCV 4.12.0, duas threads e ONNX
  Runtime 1.32.0. O tempo excluiu fila. Hash da entrada e resultados completos
  estão em [research.md](research.md). A mediana previamente reportada de
  58,478 s é uma execução anterior, não substitui esta série reproduzida.
- Os ensaios de cobertura foram repetidos no Compose: FaceOcc1, 352×288,
  25 fps, 892 frames, 731 correspondências (81,95%) e 161 deteções sem
  correspondência; AGH SRC1, 1280×720, 25 fps, 513 frames, 513
  correspondências (100%) e seis deteções sem correspondência. Ambas as
  sequências são de classe única; limitações de domínio e anotação estão
  registadas em [research.md](research.md).
- Verificações repetidas nesta retoma: `python3 -m pytest -q
  Tools/video/tests` — 164 passaram, 2 ignorados; testes Compose de
  `projects` para exportação, preview e revisão — 3 passaram; testes Compose
  de quota — 4 passaram; suite unitária de `projects` — 32 passaram. O ESLint
  dos componentes e tipos da revisão assistida passou. `assisted_e2e.py`
  verificou cancelamento/reembolso, revisão privada, máscara temporizada,
  aprovação, igualdade dos bytes
  publicados e extração corrigida.   `assisted_e2e.py --browser` passou no Chromium; a variante
  `TEST_PROFILE=premium` também passou. `assisted_batch.py` confirmou
  rascunhos privados com deteções
  para rostos e matrículas, cancelamento e restituição da quota. Os testes
  de integração de `projects` também recusaram leitura e aprovação por outra
  conta. `docker compose config --quiet` e `git diff --check` passaram.
- A modalidade local assistida está verificada; a meta automática de 98%,
  desempenho/cobertura em cenas de rua, licença/proveniência para
  distribuição e revisão humana independente continuam limitações/gates
  explícitos, não critérios considerados concluídos por esta implementação.

## Revalidação de 2026-12-25

- `assisted_e2e.py --browser` passou em Free e Premium. O ensaio usa uma
  entrada sintética sem deteções e cobre correção manual, aprovação, ZIP,
  extração e cancelamento. Os testes Compose
  `anonymization-preview.integration.js`, `anonymization-export.integration.js`
  e `anonymization-quota.integration.js` passaram. Regressão geral:
  168 testes Python e 37 testes Node passaram.
- Os dois hashes no container corresponderam aos do README dos modelos.
  Uma corrida de `benchmark_anonymization.py --assisted --repetitions 1`
  no controlo sintético de 600 fotogramas a 720p30 demorou 51,846 s,
  com zero máscaras. As sequências anotadas e o lote com deteções reais
  não foram repetidos nesta revisão. Mantêm-se os limites de cobertura,
  licenciamento e revisão humana registados no relatório.

## Melhorias e demonstração de 2026-12-25

- DA-26. O leitor mostra a percentagem do rascunho efetivamente
  reproduzida. `assisted_e2e.py --browser` passou nos perfis Free e Premium
  com correção, salto para o fim ainda sem poder confirmar, reprodução a
  partir do início até 100% e publicação aprovada.
- DA-25. O guião `python3 scripts/demo-phase3.py` mediu 2,21–2,22 s até
  ao rascunho privado no controlo sintético curto. A correção manual
  aprovada e a extração foram verificadas. O teste opcional de deteções
  positivas aceita dois vídeos de referência locais. Sem os vídeos anotados,
  esta ronda não repetiu o critério de cobertura nem altera a meta
  automática de 98% e as restrições de distribuição de pesos.

## Revalidação com alvos reais, ordenação e aviso

- DA-28. `projects/tests/anonymization-export.integration.js` passou sem
  aviso aos 59 s e com aviso após o limiar, sem nova mensagem de progresso.
  Uma mensagem posterior não duplicou o aviso.
- `TEST_PROFILE=premium python3 specs/002-anonymize-video/tests/assisted_e2e.py --pipeline`
  passou trim → speed → anonimização assistida → extração. O MP4 aprovado
  tinha 0,958333 s de vídeo H.264 e 0,971995 s de áudio AAC (diferença de
  13,662 ms). O resultado dos efeitos anteriores publicado no caso sem
  alvos continuou visível enquanto a revisão seguinte era privada.
  A extração validou a máscara em ambos os PNG.
- `assisted_batch.py` usou FaceOcc1 e AGH SRC1 e confirmou 25 ocorrências
  mascaradas por classe nos dois excertos de 1 s. O guião repetiu o fluxo,
  apresentou cerca de 4,93 s até aos dois rascunhos privados e verificou a
  restituição da quota. Os vídeos de referência ficaram fora do Git e do HTML.
- `benchmark_anonymization.py --assisted --coverage-only faces|plates`
  repetiu a cobertura anotada em Compose: 742/892 (83,18%) em FaceOcc1
  e 513/513 (100%) em AGH SRC1. Ver metodologia, hashes e contagem de
  deteções sem correspondência em [research.md](research.md).
- A demonstração final `--scenario review`, com os dois vídeos locais,
  passou cinco cenários e carregou quatro leitores no Chromium. Os
  rascunhos reais ficaram prontos em 4,94 s no ensaio dos excertos de 1 s,
  incluindo HTTP, fila, processamento e polling.
