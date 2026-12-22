# UC-F3-01 — Tarefas

- [x] T001 [US1] Testes de limites e áudio sintético em `Tools/video/tests/test_silence.py`.
- [x] T002 [US1] SIL-001 a 003 no worker para áudio sem música.
- [x] T003 [US1] Medir cobertura e precisão de SIL-009 em amostras anotadas com e sem música.
- [ ] T004 [US1] Validar acesso, limites, análise assíncrona, reserva autenticada, concorrência, expiração, falhas e compensação em projects e users (COM-001,002, SIL-007,012).
- [ ] T005 [US2] Recuperar a revisão completa em nova sessão e invalidar alterações à entrada, opções e prefixo (SIL-005,008).
- [ ] T006 [US2] Validar configuração, audição, seleção e desempenho do editor em Chromium (SIL-001,004,005,010).
- [x] T007 [US3] Verificar duração, sincronismo, preview, trim, speed, legendagem e extração terminal (SIL-006, COM-005).
- [ ] T008 [US3] Validar lotes mistos, quotas, falhas, reenvios, cancelamento e desempenho no Compose (COM-001 a 005, SIL-011).
- [ ] T009 Instruções operacionais finais, regressão integral e minirrelatório com rastreabilidade.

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
