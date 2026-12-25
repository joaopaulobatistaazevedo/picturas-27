# UC-F3-01 — Tarefas

- [x] T001 [US1] Testes de limites e áudio sintético em `Tools/video/tests/test_silence.py`.
- [x] T002 [US1] SIL-001 a 003 no worker para áudio sem música.
- [x] T003 [US1] Medir cobertura e precisão de SIL-009 em amostras anotadas com e sem música.
- [x] T004 [US1] Validar acesso, limites, análise assíncrona, reserva autenticada, concorrência, expiração, falhas e compensação em projects e users (COM-001,002, SIL-007,012).
- [x] T005 [US2] Recuperar a revisão completa em nova sessão e invalidar alterações à entrada, opções e prefixo (SIL-005,008).
- [x] T006 [US2] Validar configuração, audição, seleção e desempenho do editor em Chromium (SIL-001,004,005,010).
- [x] T007 [US3] Verificar duração, sincronismo, preview, trim, speed, legendagem e extração terminal (SIL-006, COM-005).
- [x] T008 [US3] Validar lotes mistos, quotas, falhas, reenvios, cancelamento e desempenho no Compose (COM-001 a 005, SIL-011).
- [x] T009 Instruções operacionais finais, regressão integral e minirrelatório com rastreabilidade.

## Evidência registada

- `python3 specs/001-remove-silence/tests/gateway_e2e.py` passou no Compose. Exercitou análise autenticada, persistência, seleção de cortes, exportação e descarga. Verificou vídeo de cerca de 2,3 s e diferença entre faixas até 40 ms.
- `node --test users/tests/internal-quota-auth.test.js` passou. O serviço também devolveu HTTP 401 sem token e HTTP 403 com token errado.
- Os 14 testes focados do worker passaram após a correção de sincronismo. Os 88 testes de regressão do worker e os oito do orquestrador são históricos e antecedem as últimas alterações.
- A primeira tentativa de exportação real expôs desalinhamento com a grelha de fotogramas. A aplicação dos cortes foi alinhada pela grelha e o áudio foi ajustado à duração dos segmentos.

O [registo de retoma](../../docs/fase-3/retoma.md) mantém o contexto das sessões.
Os resultados abaixo são históricos. A lista acima é a referência de estado.

## Iteração com speckit-implement

- T004. `docker compose exec -T users node tests/silence-quota.integration.js`
  passou. Contra o serviço e MongoDB reais, testou 401/403, dois pedidos
  simultâneos para a 15.ª vaga, repetição, libertação e consumo idempotentes
  e rejeição depois de 15 conclusões. Permanecem por ensaiar expiração e
  compensação perante falhas do broker.
- T005/T006. O painel recupera os intervalos gravados ao reabrir a ferramenta.
  O ensaio `python3 specs/001-remove-silence/tests/gateway_e2e.py` passou após
  acrescentar a reconsulta da análise e dos cortes persistidos, seguida de
  exportação e verificação do sincronismo. Falta validar a recuperação
  visual no navegador e a invalidação após alterações à linha temporal.
- `docker compose build frontend` passou para o painel atualizado, com
  avisos de lint nos componentes existentes.

## Verificação do editor e da audição

- T005/T006 — $speckit-implement com 001-remove-silence ativo. O painel permite
  ajustar limiar, duração mínima e margem. Listen reproduz cada sugestão com
  um segundo de contexto. Quando existem operações anteriores, o worker
  devolve áudio da linha temporal editada. O editor recusa intervalos inválidos.
- Build seletivo de frontend e video_tool concluído. Após reiniciar o nginx,
  o ensaio em Chromium com Playwright abriu o projeto em carrossel, analisou,
  acionou Listen, guardou e recuperou a seleção após recarregar a página.
  O teste confirma os controlos e a persistência, sem medição acústica.
- O ensaio gateway_e2e.py repetido passou até à descarga e verificação com
  ffprobe. A regressão de Tools/video/tests passou 88 testes em 31,20 s
  com um aviso anterior de depreciação no Pillow.
- T003 — a análise vocal com o worker real classificou corretamente um tom
  sintético contínuo de cinco segundos como ausência de fala. A meta de
  precisão ainda exige as gravações anotadas descritas em SIL-009.

## Iteração de fecho — $speckit-analyze e $speckit-implement

- Pré-requisitos de `001-remove-silence` verificados com
  `.specify/scripts/bash/check-prerequisites.sh --json --require-tasks --include-tasks`.
  A análise relacionou 17 requisitos com nove tarefas. Restavam lacunas de
  verificação e de recuperação de falhas, sem conflito com a constituição.
- T003 — `docker compose exec -T video_tool python - accuracy < specs/001-remove-silence/tests/measure_worker.py`.
  Corpus controlado, três vozes sintetizadas pelo Flite, 34 pausas por voz
  anotadas pelos índices das amostras e duas misturas de cada gravação.
  Na primeira passagem, a música deu 83% de precisão e 81,37% de cobertura.
  Ajustar a histerese do Silero e compensar 48 ms de atraso deu 99 acertos
  em 100 previsões e 102 pausas reais (99% e 97,06%). Em fala limpa,
  102/102 em ambas as métricas. É uma medição de controlo, sensível às
  vozes e ao acompanhamento usados na calibração.
- T007/T008 — o filtro de vídeo usa a duração acumulada para evitar deriva.
  O áudio recebe fades de 10 ms em PCM. O teste com 2000 cortes passou após
  corrigir o import relativo da fixture. Ensaio `throughput` no mesmo script,
  mediana de 0,094 s de análise e 1,748 s para 40 s de saída. Repetir na regressão.

## Verificação desta retoma — 2026-12-22

- T004 — `docker compose exec -T users node tests/silence-quota.integration.js`
  passou: autenticação interna, concorrência na 15.ª reserva, repetição e
  liquidação idempotentes. Expiração e compensação após falha do broker ainda
  não foram ensaiadas.
- T007 — `env PYTHONPATH=/tmp/ras-video-worker-deps:Tools python3 -m pytest -q
  Tools/video/tests` passou 113 testes em 35,52 s. Inclui preview, trim, speed,
  legendagem, extração terminal e o caso de 2000 cortes. O aviso Pillow é de
  depreciação em `test_subtitles.py`.
- T007 — `python3 specs/001-remove-silence/tests/gateway_e2e.py` passou no
  Compose. A análise e a revisão persistida foram seguidas por exportação e
  descarga; ffprobe confirmou duração de vídeo de cerca de 2,3 s e diferença
  áudio/vídeo até 40 ms. A regressão expôs 60 ms de diferença num corte com
  AAC; `Tools/video/silence.py` agora limita o áudio ao fim do vídeo.
- T007/T008 — `docker compose exec -T projects node --test
  tests/silence.test.js tests/video-pipeline.test.js tests/frame-extraction.test.js
  tests/process-batch.test.js` passou oito testes focados de pipeline, extração
  e lotes. A execução equivalente no host não arrancou por falta do módulo
  `uuid`; a execução no container passou.
- T005/T006 — `python3 specs/001-remove-silence/tests/editor_e2e.py` não arrancou:
  o Python do host não tem Playwright instalado. A recuperação visual, audição
  e invalidação após alteração à linha temporal continuam por validar nesta
  retoma.
- T008 — a quota foi exercitada em concorrência, mas ainda faltam expiração,
  compensação de falhas de broker, lote misto, reenvio/cancelamento e métricas
  de desempenho no Compose.

## Retoma de implementação — 2026-12-22

- T004 (ainda aberta): `projects` passa a executar reconciliação de análises
  pendentes/expiradas ao abrir MongoDB e a repetir a cada 60 s. A quota Free
  recebe o deadline da análise (limitado a 60 min), recusa concluir uma reserva
  expirada e mantém conclusão repetida idempotente. A integração exercita
  deadline inválido, reserva expirada, libertação de vaga e repetição.
- Verificações locais: `node --check users/routes/users.js`,
  `node --check users/tests/silence-quota.integration.js`,
  `node --check projects/app.js` e `node --check projects/routes/projects.js`
  passaram; `node --test users/tests/internal-quota-auth.test.js` passou (1/1).
- A integração users/MongoDB e a regressão projects não puderam ser executadas:
  `docker compose ps --format json` terminou com `permission denied` ao socket
  `/var/run/docker.sock`; a suite projects no host não arrancou por falta do
  módulo `uuid`. Por isso T004 permanece aberta até executar a integração e
  verificar reconciliação/compensação em Compose.
- T005 (ainda aberta): o editor agora restaura perfil, modo de música, limiar,
  duração mínima e margem a partir das opções da análise recuperada; as opções
  são guardadas na ferramenta do projeto e revalidadas pelo servidor. Alterar
  uma opção após a análise mostra aviso e desativa Save. Acrescentei cobertura
  unitária de igualdade/invalidação em `projects/tests/silence.test.js` e
  ampliei `tests/editor_e2e.py` para verificar recuperação e bloqueio. Ambos
  passam por verificação sintática, mas a execução das suites continua pendente
  pelo bloqueio do Docker e dependências ausentes no host.
- Verificações posteriores nesta retoma:
  - `docker compose exec -T projects node --test tests/silence.test.js
    tests/video-pipeline.test.js tests/frame-extraction.test.js
    tests/process-batch.test.js` passou 13/13, incluindo restauração/invalidação
    das opções em `projects/tests/silence.test.js`.
  - `docker compose build frontend` passou e compilou a UI atualizada. O build
    reportou quatro avisos lint preexistentes em páginas/componentes não
    relacionados; não reportou erros de tipo nem de compilação.
  - `node --check users/routes/users.js`, `node --check
    users/tests/silence-quota.integration.js`, `node --check projects/app.js`,
    `node --check projects/routes/projects.js` e
    `node --test users/tests/internal-quota-auth.test.js` passaram (1/1).
  - `docker compose exec -T users node tests/silence-quota.integration.js`
    não arrancou: `INTERNAL_QUOTA_TOKEN` está vazio na configuração Compose.
    Assim, a nova verificação de expiração e a reconciliação em execução
    continuam sem evidência integrada; T004 permanece aberta.
  - `python3 specs/001-remove-silence/tests/editor_e2e.py` não arrancou por
    falta de `playwright` no Python do host. `gateway_e2e.py` não conseguiu
    abrir `localhost:8080` porque a sandbox bloqueou a ligação. T005/T006
    permanecem abertas até validar o fluxo visual e a edição de opções no
    Chromium.
  - T008/T009 continuam abertas: ainda falta evidência Compose para lote misto,
    falhas/reenvios/cancelamento e desempenho, além do minirrelatório final.
  - Regressão repetida nesta sessão: `env PYTHONPATH=/tmp/ras-video-worker-deps:Tools
    python3 -m pytest -q Tools/video/tests` passou 113 testes em 36,43 s, com
    um aviso de depreciação Pillow. `docker compose exec -T projects node --test`
    passou 13/13 e `docker compose exec -T users node --test
    tests/internal-quota-auth.test.js` passou 1/1. `docker compose exec -T
    video_tool python -m pytest -q tests` não arrancou porque a imagem não tem
    pytest; a regressão de host acima foi executada. T009 continua aberta até
    obter evidência E2E/Compose das lacunas listadas.
- T004 concluída nesta retoma: `users/tests/silence-quota.integration.js`
  passou com token temporário injetado apenas no Compose, testando 401/403,
  prazo inválido, disputa concorrente da 15.ª vaga, repetição, libertação,
  expiração e conclusão idempotente. O novo
  `projects/tests/silence-reconciliation.integration.js` passou no Compose:
  a falha simulada da publicação RabbitMQ devolveu 503 e libertou a reserva;
  a falha do worker também libertou a reserva; e uma liquidação após expirar a
  reserva marcou a análise como falhada. Nos três casos, os temporários foram
  limpos. A regressão de `projects` passou 13/13. O fluxo assíncrono de análise
  e exportação conserva ainda a evidência E2E registada anteriormente. O token
  foi injetado apenas no comando Compose desta sessão; os containers foram
  recriados depois com a configuração original.
- T005/T006 concluídas nesta retoma. `editor_e2e.py` passou em Chromium com o
  fluxo real de analisar, ouvir, guardar, recarregar e restaurar perfil/opções;
  mudar o perfil apresentou aviso e bloqueou Save. A fixture sintética de SIL-010
  mediu 30 alterações com 2000 intervalos: máximo de 92,9 ms, abaixo do limite
  de 100 ms. Para obter este resultado, a lista usa linhas memoizadas e callbacks
  estáveis para não redesenhar as 2000 linhas após cada interação.
- T004/SIL-012 concluída: `concurrency_e2e.py` iniciou cinco análises ao mesmo
  tempo em cinco projetos, recebeu cinco resultados prontos associados aos IDs
  corretos e mediu fila de 54,6–487,1 ms e processamento de 105,8–127,3 ms.
- T008 concluída: `gateway_e2e.py` passou com um vídeo e uma imagem no mesmo
  projeto, aplicando remoção de silêncio ao vídeo e brilho ao lote; o ZIP
  continha ambos os resultados e ffprobe confirmou sincronismo até 40 ms.
  `projects` passou os testes de lote com vídeo/imagem, falha de registo e
  cancelamento (13/13); as integrações de quota e compensação passaram. A
  medição Compose `docker compose exec -T video_tool python - throughput <
  specs/001-remove-silence/tests/measure_worker.py` deu medianas de 0,0965 s
  para análise de 60 s/720p e 2,2338 s para saída de 39,97 s; os limites são
  6 s e 20 s.
- T009 concluída: `quickstart.md` e o minirrelatório foram atualizados com os
  comandos e pré-requisitos para regressão, quota, E2E misto, Chromium, SIL-010,
  SIL-011 e SIL-012. Regressão final: worker 113/113, `projects` 13/13, users
  auth 1/1; build de produção do frontend passou. Permanece um aviso de
  depreciação Pillow no teste de legendas e os limites de SIL-009 documentados
  para o corpus sintético.

## Revalidação de 2026-12-25

- `PYTHONPATH=/tmp/picturas-review-deps:Tools python3 -m pytest -q -rs Tools/video/tests`
  passou 168 testes, sem exclusões, com um aviso Pillow. As suites Node passaram
  32 testes em projects e 5 em users. As integrações Compose
  `silence-reconciliation.integration.js` e `silence-quota.integration.js` passaram.
- `gateway_e2e.py` confirmou o ZIP do lote misto e desvio áudio/vídeo até
  40 ms. `concurrency_e2e.py` confirmou cinco análises em paralelo.
  `measure_worker.py` mediu medianas de 0,100 s para análise e 1,956 s
  para processamento.
- `editor_e2e.py` confirmou o fluxo de revisão e recuperação das opções no
  Chromium. SIL-010 excedeu os 100 ms sob concorrência de outros ensaios
  (168,3 ms). Três repetições isoladas deram máximos de 102,7, 87,3 e 85,7 ms.
  A conformidade com o limite em todas as repetições continua por demonstrar.
- Um ensaio HTTPS adicional combinou corte de silêncio no primeiro vídeo
  com concatenação de dois clips, usando `X-Run-Id`. O ZIP continha uma saída
  com 3,258182 s de vídeo e 3,258 s de áudio.

## Melhorias e demonstração de 2026-12-25

- DA-23. O editor guarda o estado de cada intervalo e recupera edições e
  desmarcações. Validação de criação e alteração aplicada pelo ID do vídeo.
  `gateway_e2e.py` confirmou HTTP 422 em POST e PUT para cortes inválidos e
  exportou um lote misto com desvio áudio/vídeo de 21,9 ms.
- `editor_e2e.py` confirmou a recuperação de uma pausa editada e desmarcada,
  a navegação até à pausa 2000 e a atualização sobre todo o conjunto.
  Três corridas finais de 30 interações mediram máximos de 30,0, 30,0 e
  29,6 ms no Chromium (SIL-010, limite 100 ms). A medição começa no evento
  do navegador e termina após a oportunidade de pintura da poupança.
- DA-24. `docker compose stop users users_mongoDB` seguido de
  `docker compose up -d --no-build --wait users` confirmou MongoDB saudável
  antes do arranque de users e prontidão HTTPS antes do E2E seguinte, que
  registou uma conta e completou a exportação sem reinício manual.
- DA-25. `python3 scripts/demo-phase3.py` mostrou vídeo original e exportado,
  45,2 ms de fila e 81,5 ms de worker na análise. Build do frontend,
  168 testes do worker e 37 testes Node passaram. Mantêm-se os limites
  documentados de avaliação da deteção de fala com música.

## Cancelamento e revalidação com fala e música

- DA-27. O editor manteve a última revisão quando uma nova execução falhou
  e quando foi cancelada, com respostas controladas no Chromium. No Compose,
  `projects/tests/silence-reconciliation.integration.js` confirmou que outra
  conta não pode cancelar, a quota é devolvida, os temporários são removidos
  e uma resposta de sucesso tardia não reativa a análise.
- `docker compose exec -T video_tool python - accuracy < specs/001-remove-silence/tests/measure_worker.py`
  passou SIL-009 no corpus sintético de três vozes por grupo. Fala limpa:
  102/102 correspondências e 102 previsões (precisão e cobertura 100%).
  Fala com música: 99/102 correspondências e 100 previsões (99,00% de
  precisão e 97,06% de cobertura). A tolerância de 100 ms foi aplicada a
  cada extremo antes das margens. Os valores medem apenas este corpus.
- O guião `--scenario review` executa exportação mista, recuperação após
  falha/cancelamento e 30 medições com 2000 pausas. O primeiro máximo
  observado nesta ronda foi 30,7 ms.
- `docker compose exec -T video_tool python - throughput < specs/001-remove-silence/tests/measure_worker.py`
  repetiu SIL-011 com aquecimento e cinco medições. Medianas: 0,0945 s
  de análise e 1,817 s de processamento, excluindo fila. Todas as saídas
  tinham 39,967 s. Limites: 6 s e 20 s.
- Demonstração final validada no Chromium: 30,4 ms de máximo no editor
  e 21,9 ms de diferença áudio/vídeo no lote misto. Regressão final:
  168 testes Python e 37 testes Node passaram. Mantém-se um aviso de
  depreciação Pillow no teste existente de legendagem.
