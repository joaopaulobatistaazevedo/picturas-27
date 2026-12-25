# UC-F3-02 — Anonimizar rostos e matrículas

Origem PL2-G6/UC-VID-003. Estado de implementação e comandos em
[tasks.md](../../specs/002-anonymize-video/tasks.md). Decisões DA-04, DA-05,
DA-08 a DA-18 e DA-22 no [registo de decisões](decisoes.md).

## Estado atual

A implementação local da modalidade assistida DA-22 está concluída segundo
as tarefas e evidências registadas. A funcionalidade não está aprovada como
anonimização automática: a meta de 98% e a generalização para cenas de rua
não foram demonstradas. A distribuição externa continua dependente de
revisão de licença/proveniência e de revisão humana independente.

| Requisito | Implementação e evidência | Estado |
|---|---|---|
| BLUR-001 | Validação de classes, método e intensidade no serviço projects e no worker. Testes Node e de máscaras. Preview e revisão assistida no editor. | Verificado em testes e no fluxo local assistido |
| BLUR-002, BLUR-004 | Máscaras e seguimento por frame do vídeo, ordem antes da extração, FFmpeg e validação de áudio, duração e formato. Testes Python com detetores injetados. | Verificado com dados de teste |
| BLUR-003 | Resposta parcial distinta de zero alvos após análise integral e falha do modelo ou tracking; rascunhos mantidos privados até revisão. | Verificado em testes de worker/API e lote Compose |
| BLUR-005, COM-004 | Prazo no worker, aviso por saída, cancelamento, limpeza e recuperação após perda da resposta da quota. | Testado com MongoDB e respostas do worker simuladas |
| BLUR-006, BLUR-008 | DA-22: 81,95% em rostos no FaceOcc1, 100% em matrículas no AGH SRC1; cinco corridas CPU, mediana reproduzida de 59,085 s e zero máscaras no controlo. | Critério técnico local assistido cumprido nos vídeos definidos; auto-98% e generalização continuam pendentes |
| BLUR-007, BLUR-009, COM-003 | Identidade de execução, comparação de snapshots e reserva/liquidação do contador diário com operações atómicas e testes concorrentes em MongoDB. | Reserva, cancelamento e publicação verificados em testes Compose; bytes publicados iguais à revisão |
| COM-001, COM-002, COM-005 | Autorização, limites de perfil, ordenação e extração terminal; rascunhos privados por fonte. | Isolamento entre contas testado; lote de duas fontes produziu rascunhos privados e cancelou com quota devolvida |

Os detetores do MVP, baseados em Haar e contornos, foram substituídos por uma
interface de detetores com adaptadores YuNet e LPD-YuNet para avaliação. O
processamento usa o worker existente. Nenhum peso foi incorporado no Git.

A aceitação da exportação automática continua pendente. A modalidade assistida
local foi validada segundo DA-22; a meta automática de 98%, a generalização
para cenas de rua e a revisão humana independente continuam pendentes.

Na verificação de rastreabilidade de 2026-12-23, o serviço confirmou que uma
resposta com hash de modelo diferente do esperado não publica saída nem
cobra quota, mesmo que o worker declare sucesso. Casos dirigidos verificam
também que as contagens abrangem todas as classes selecionadas e correspondem
ao resultado declarado. A validação foi feita por quem implementou as
alterações; não foi registada como revisão independente.

Na retoma de 2026-12-23, passaram novamente 148 testes do worker, 25 testes
unitários de `projects`, 12 testes focados de anonimização (incluindo as
integrações com MongoDB e serviços externos simulados) e 4 testes de quota.
Os builds de `projects` e `video_tool`, a configuração Compose e o lint da
configuração ESLint também passaram. A imagem do worker tem OpenCV 4.12.0,
mas o volume de modelos está vazio. Como os candidatos avaliados falharam os
critérios de cobertura, não foi feita exportação integral: a aceitação BLUR-006/
008 e a revisão independente continuam pendentes, tal como registado em
[tasks.md](../../specs/002-anonymize-video/tasks.md).

Na triagem inicial (DA-17), o candidato público EULPR para matrículas
europeias tinha uma alegação de 100% sem protocolo, falsos positivos ou
hardware descritos. A licença modificada e a proveniência dos dados também
requeriam confirmação; por isso não foi descarregado ou aprovado nessa fase.

Após autorização posterior, o EULPR foi avaliado localmente em 66 imagens
PP4AV selecionadas por seed 2026: 0/248 matrículas correspondidas, com 71
deteções sem correspondência a score 0,65/IoU 0,5. Os metadados ONNX declaram
AGPL-3.0, em conflito com a licença indicada pelo repositório. DA-18 regista
que o candidato foi rejeitado e que só as imagens selecionadas, não o arquivo
completo de 4,51 GB, foram extraídas. Não foi promovido qualquer peso.

O avaliador EULPR foi adicionado apenas ao conjunto de ferramentas de
avaliação e verifica o hash do artefacto. Os 149 testes do worker passaram
(um ignorado), bem como o build `video_tool` e a validação da configuração
Compose. Estes resultados não alteram o gate de cobertura nem demonstram
exportação integral com modelos reais.

## Rastreabilidade de requisitos e ensaios

| Requisitos | Componentes principais | Testes/evidência | Resultado |
|---|---|---|---|
| BLUR-001 | `projects/utils/anonymization.js`, `Tools/video/masks.py`, editor | `projects/tests/anonymization-validation.test.js`; `Tools/video/tests/test_anonymization_masks.py`; `Tools/video/tests/test_anonymization_preview.py` | Validação e máscaras sintéticas aprovadas; preview apenas de avaliação |
| BLUR-002 | `Tools/video/tracking.py`, `Tools/video/anonymization.py` | `Tools/video/tests/test_tracking.py`; `Tools/video/tests/test_anonymization_metrics.py` | Limiar/reset/associação testados sinteticamente; cobertura real abaixo do alvo |
| BLUR-003, BLUR-007, BLUR-009 | `projects/routes/anonymizationExport.js`, `projects/utils/anonymizationExport.js`, `Tools/video/video.py` | `projects/tests/anonymization-export.integration.js`; `projects/tests/anonymization-run.test.js`; `Tools/video/tests/test_anonymization_worker.py` | Fluxo simulado, idempotência, snapshot e hash testados; exportação real indisponível |
| BLUR-004 | `Tools/video/video_processor.py` | `Tools/video/tests/test_video_processor.py` | Ordem, áudio, duração e extração verificados com fixtures |
| BLUR-005, COM-004 | `projects/routes/anonymizationExport.js`, `users/utils/runQuota.js` | `projects/tests/anonymization-export.integration.js`; `users/tests/anonymization-quota.test.js`; `users/tests/anonymization-quota.integration.js` | Aviso, expiração e liquidação testados com MongoDB/serviços simulados |
| BLUR-006, BLUR-008 | Adaptadores de avaliação e métricas | `Tools/video/tests/test_anonymization_metrics.py`; `Tools/video/benchmark_anonymization.py`; resultados em `specs/002-anonymize-video/research.md` | Os testes de métrica sintéticos passam; nenhum candidato satisfaz a aceitação anotada e CPU |
| COM-001, COM-002, COM-003, COM-005 | `projects/utils/video.js`, exportação, pipeline do worker | `projects/tests/video-pipeline.test.js`; `projects/tests/anonymization-validation.test.js`; `Tools/video/tests/test_video_processor.py`; cenários DA-22 do quickstart | Autorização, limites, custo e ordem verificados; cenários assistidos Free/Premium, browser, batch e Compose passaram |

Revisão independente automatizada: agente `code-review`, sem problemas
significativos encontrados no escopo revisto. Não é uma revisão humana nem
substitui a validação do estudante; ver o estado e as limitações em
[tasks.md](../../specs/002-anonymize-video/tasks.md).

### Iteração de modelos de 23/12/2026

A pedido do utilizador, o Codex avaliou novas variantes ONNX e implementou
seguimento experimental por fluxo ótico, métricas por tamanho e partilha da
inferência entre classes. A [DA-21](decisoes.md) e a [avaliação](../../specs/002-anonymize-video/research.md)
registam as falhas de cobertura. Os pesos permanecem fora da distribuição.

### Validação local assistida (DA-22)

Na sequência contínua FaceOcc1, SCRFD 2.5G com fluxo ótico cobriu 731/892
rostos (81,95%); no AGH SRC1, YOLOv9-t cobriu 513/513 matrículas (100%), com
seis deteções sem correspondência. A série CPU repetida no Compose teve
59,375 / 59,085 / 59,000 / 58,921 / 59,230 s, mediana 59,085 s; o controlo
não gerou máscaras. Host Intel Core i7-13650HX, 20 CPUs online, OpenCV
4.12.0 e ONNX Runtime 1.32.0. São clips de primeiro plano separados, uma
classe por clip, e não garantem generalização. A mediana anterior de
58,478 s permanece registada como execução histórica.

Nesta retoma, `python3 -m pytest -q Tools/video/tests` passou (164, 2
ignorados); os testes Compose de exportação, preview/revisão e quota passaram
(3 e 4 testes), e a suite unitária de `projects` passou (32). O ESLint dos
componentes e tipos da revisão assistida passou. `assisted_e2e.py` validou
correção, aprovação, publicação byte a byte e frames corrigidos;
`assisted_e2e.py --browser` passou no Chromium. O lote de dois vídeos chegou
a rascunhos privados com deteções para
ambas as classes, foi cancelado e restituiu a quota. Testes de integração
recusaram leitura e aprovação por outra conta. Os hashes montados foram
confirmados, assim como `docker compose config --quiet` e `git diff --check`.
Os pesos continuam fora do Git e da imagem. Distribuição externa continua
dependente de revisão de licença/proveniência; o leitor não prova atenção do
editor e a validação humana independente ainda é necessária.

## Revalidação com alvos reais

A repetição com as amostras anotadas verificou 742/892 ocorrências
faciais em FaceOcc1 (83,18%) e 513/513 ocorrências de matrícula na AGH
SRC1 (100%). Os resultados referem-se ao alvo principal em cada sequência
de primeiro plano. Não extrapolam para cenas de rua. Os hashes, os tempos
e as contagens sem correspondência estão documentados no
[ensaio de cobertura](../../specs/002-anonymize-video/research.md#repetição-com-as-fontes-anotadas-oficiais).

A DA-28 garante que a consulta de estado pode registar o aviso após
60 segundos mesmo sem nova mensagem de progresso. Um ensaio HTTPS em
Premium verificou a ordenação trim, speed, anonimização com revisão
e extração, preservou a faixa AAC e confirmou a máscara nos dois
fotogramas. O ensaio com clips reais de ambas as classes produziu dois
rascunhos privados e verificou o cancelamento com restituição da quota.
