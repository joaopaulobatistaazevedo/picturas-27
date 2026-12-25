# Minirrelatório — UC-F3-01 Remoção de silêncios

**Origem:** PL2-G6/UC-VID-001  
**Estado:** implementação e tarefas T001–T009 concluídas
**Requisitos:** [REQ-F3-COM-001 a 005 e REQ-F3-SIL-001 a 012](requisitos.md)  
**Tarefas autoritativas:** [tasks.md](../../specs/001-remove-silence/tasks.md)

## Alterações e decisões

A funcionalidade analisa o áudio do vídeo ou da linha temporal já editada,
persiste a análise e a revisão do utilizador, e aplica os cortes confirmados
durante o processamento normal do projeto. O gateway e o editor expõem a
análise e a seleção. A quota diária Free usa reservas autenticadas e idempotentes.
O worker mede e corta as faixas de áudio e vídeo, rejeita seleções inválidas e
preserva o resultado anterior quando o processamento falha.

Na validação real, um corte gerou vídeo de 2,24 s e áudio de 2,30 s. O controlo
de sincronismo de 40 ms rejeitou a saída. O encoder passou a terminar a faixa de
áudio no fim do vídeo; a repetição via gateway e armazenamento passou e o ffprobe
confirmou duração aproximada de 2,3 s e diferença até 40 ms.

## Comandos e resultados

- `env PYTHONPATH=/tmp/ras-video-worker-deps:Tools python3 -m pytest -q Tools/video/tests`
  — 113 passaram em 57,47 s; um aviso de depreciação Pillow em teste de legendas.
- `docker compose exec -T projects node --test` — 13 passaram, 0 falharam,
  incluindo limites, revisão e invalidação das opções, pipeline, extração e lotes.
- `docker compose exec -T users node --test tests/internal-quota-auth.test.js`
  — um passou, 0 falharam.
- `docker compose exec -T users node tests/silence-quota.integration.js` — passou
  com token temporário de teste no Compose; os serviços foram depois restaurados
  ao ambiente original.
- `docker compose exec -T projects node tests/silence-reconciliation.integration.js`
  — passou: falha simulada da publicação RabbitMQ, falha do worker e reserva
  expirada foram compensadas, com libertação da quota e limpeza dos temporários.
- `python3 specs/001-remove-silence/tests/gateway_e2e.py` — passou com lote
  misto de imagem e vídeo, efeitos de brilho e remoção de silêncio, publicação
  de ambos os resultados e sincronismo áudio/vídeo até 40 ms.
- `python3 specs/001-remove-silence/tests/concurrency_e2e.py` — cinco análises
  simultâneas em cinco projetos passaram. Fila: 54,6–487,1 ms; processamento:
  105,8–127,3 ms; IDs e resultados associados corretamente.
- `docker compose exec -T video_tool python - throughput < specs/001-remove-silence/tests/measure_worker.py`
  — medianas de 0,0965 s para análise de 60 s/720p e 2,2338 s para saída de
  39,97 s; dentro dos limites de 6 s e 20 s.
- `PYTHONPATH=/tmp/picturas-playwright PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome python3 specs/001-remove-silence/tests/editor_e2e.py`
  — passou em Chromium: recuperação visual, audição, reanálise após mudança de
  perfil e SIL-010 com 2000 intervalos e 30 alterações; máximo de 92,9 ms.
- `docker compose build frontend` — compilação de produção passou; quatro avisos
  de lint em ficheiros existentes e não relacionados.

## Limitações e trabalho pendente

A medição SIL-009 usa três vozes sintetizadas e acompanhamento gerado; deve ser
lida como corpus controlado e não como desempenho garantido para qualquer voz,
microfone ou música. O token interno permanece configuração externa. Os testes
foram executados com token efémero e os containers foram repostos à configuração
original. O estado, os comandos e os resultados por tarefa estão em `tasks.md`.

## Assistência por IA

Nesta retoma, o Codex implementou compensação de quota, reconciliação de análises,
restauração e invalidação das opções e otimização das linhas de intervalo.
Também ampliou os ensaios de quota, falhas de fila/worker, lotes mistos,
concorrência e desempenho, e atualizou as instruções operacionais. O estudante
deve rever a implementação e os resultados registados.

## Revisão de cancelamento e revalidação

A DA-27 mantém os intervalos revistos no editor durante uma nova análise
e disponibiliza o cancelamento. O Chromium confirmou retenção da revisão
após erro e cancelamento. A integração de projetos verificou autorização,
retorno da quota, limpeza e um sucesso tardio sem reativação.

A repetição de SIL-009 com três vozes sintéticas e 102 pausas por grupo deu
100% de precisão e cobertura em fala limpa, e 99,00% de precisão e 97,06%
de cobertura com acompanhamento. A correspondência exige tolerância de
100 ms em cada extremo. As notas, comandos e resultados por grupo estão
na [lista de tarefas](../../specs/001-remove-silence/tasks.md). Este ensaio
não mede fala espontânea, misturas de locutores ou níveis de música variados.
