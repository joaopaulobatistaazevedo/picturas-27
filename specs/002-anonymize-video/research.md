# Research: Anonimizar rostos e matrículas

## Decisões

### Pré-seleção de detetores para avaliação
- **Decision:** Comparar YuNet face detection e OpenCV Zoo LPD-YuNet para matrículas como candidatos CPU/ONNX. Não os aprovar para entrega nem inferir cobertura local dos AP publicados.
- **Rationale:** Ambos têm artefactos ONNX pequenos e as licenças declaradas nos diretórios dos modelos permitem avaliar sem introduzir a dependência AGPL do pacote/pesos Ultralytics. O LPD-YuNet é treinado com matrículas chinesas, um risco de domínio para as amostras usadas no PictuRAS.
- **Alternatives considered:** Reutilizar Haar/contornos do MVP; usar Ultralytics YOLO; usar OpenCV Zoo YuNet + LPD-YuNet.
- **Follow-up:** DA-09 documenta a pré-seleção, não uma aprovação. T001 continua aberta até haver avaliação anotada por classe, hashes das versões fixadas e benchmark CPU neste repositório. As licenças declaradas são MIT para face YuNet e Apache-2.0 para LPD-YuNet; confirmar licença e hash do artefacto exato antes de redistribuir pesos.
- **Fontes consultadas:** [YuNet model card e resultados WIDER Face](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/README.md), [LPD-YuNet model card e limite regional](https://github.com/opencv/opencv_zoo/blob/main/models/license_plate_detection_yunet/README.md), [licença Ultralytics](https://www.ultralytics.com/license).

### Deteção e seguimento
- **Decision:** Não reutilizar diretamente o worker `privacy_blur` como etapa final; integrar uma implementação modular no worker `Tools/video`, com interfaces de deteção, tracking e máscaras.
- **Rationale:** O worker atual já descodifica uma vez, aplica efeitos numa ordem e codifica uma vez. O MVP PL2-G6 usa Haar e heurísticas de contorno e não expõe pontuações calibradas para satisfazer o limiar 0,65 nem o alvo de cobertura 98%.
- **Alternatives considered:** Reutilizar Haar/contornos; delegar para o worker original separado; incorporar módulos no worker atual.
- **Follow-up:** Comparar candidatos e pesos com dados anotados e o ensaio CPU antes de fixar a dependência e versão. Nenhum modelo é aprovado por este plano sem essa evidência.

### Local de execução e pipeline
- **Decision:** Usar `video_queue` e `Tools/video/video_processor.py`; inserir anonimização como etapa ordenada no processamento por fotograma.
- **Rationale:** O worker preserva áudio, já suporta efeitos ordenados, legendas e extração terminal; um serviço separado exigiria ficheiros intermédios e ordenação inter-serviços.
- **Alternatives considered:** Criar serviço/fila própria; usar o worker e pipeline existentes.
- **Follow-up:** Verificar invariantes de áudio/duração e ordem com trim, speed, subtitles e extract_frames.

### Snapshot e revalidação
- **Decision:** Fingerprint da fonte e dos efeitos anteriores relevantes, validar antes de reservar quota, bloquear só alterações relevantes.
- **Rationale:** Reutiliza o padrão de revisão/fingerprint existente e concretiza DA-08 com menos confirmações sem sacrificar consentimento.
- **Alternatives considered:** invalidar por qualquer versão de projeto; processar snapshot sem comparar; revalidar conteúdo e contexto relevantes.
- **Follow-up:** Testar substituição de fonte, mudança de efeito/ordem, edição não relacionada e corrida imediatamente antes do dispatch.

### Quota e publicação
- **Decision:** Usar reserva idempotente por execução e liquidar por vídeo/etapa; publicar apenas output validado.
- **Rationale:** Evita dupla cobrança e resultados desprotegidos; zero alvos após análise integral liberta só a parcela de anonimização desse vídeo.
- **Alternatives considered:** cobrar no final; reembolsar todo o lote; reserva/liquidação discriminada por saída.
- **Follow-up:** Reutilizar o contrato planeado em DA-05 e exercitar falhas e reinícios.

## Evidência do repositório

- `Tools/video/video_processor.py` processa vídeo com pipeline e codifica MP4; `Tools/video/video.py` faz dispatch RabbitMQ e progresso.
- `projects/utils/video.js` define os formatos, codecs, limites e efeitos suportados; `projects/utils/review.js` já calcula fingerprint da fonte, hash e prefixo para análises de silêncio.
- O MVP em `picturas-27-fase1/equipas/PL2-G6/solucao-ext-mvp/Tools/privacy_blur/` usa OpenCV Haar para faces/matrículas e contornos para matrículas; não constitui evidência de cumprir BLUR-002/006/008.
- `docs/fase-3/arquitetura.md` e DA-02/04/05/06/08 definem integração, segurança, quota e recuperação.

### Dados para a avaliação dos detetores

- [PP4AV](https://github.com/Fsoft-AIC/PP4AV/blob/main/DATASET.md) disponibiliza imagens de condução anotadas para rostos e matrículas, incluindo cenários europeus. É candidato à triagem por imagem. A amostragem de fotogramas deixa por medir a continuidade do tracking, as mudanças de plano e a latência de vídeo integral.
- [ChokePoint](https://arma.sourceforge.net/chokepoint/) fornece sequências de rostos para investigação não comercial. A avaliação por IoU requer caixas verificadas por fotograma. O conjunto não cobre matrículas.
- Mantém-se a necessidade de sequências contínuas anotadas, incluindo matrículas relevantes para o projeto. Não foram descarregados dados nem avaliados modelos nesta sessão.

### Avaliação dos candidatos em CPU

Os dois pesos foram obtidos do OpenCV Zoo e verificados pelos hashes registados em
[Tools/video/models/README.md](../../Tools/video/models/README.md). O ensaio correu
em Intel Core i7-13650HX com OpenCV 4.12.0, duas threads OpenCV e FFmpeg em CPU.

Na triagem de 66 imagens do subconjunto Paris do PP4AV, a ordem de amostragem foi
fixada com seed 2026 antes da inferência e a seleção terminou quando ambas as
classes passaram 100 anotações. A correspondência foi por imagem e por classe,
com IoU ≥0,5 e início a 0,65. O código de avaliação lê os dois arquivos locais.
Os resultados de imagem medem deteção e não cobertura de tracking em vídeo.

| Entrada | Rostos detetados | Falsos positivos rostos | Matrículas detetadas | Falsos positivos matrículas |
|---|---:|---:|---:|---:|
| Base | 38/102 (37,25%) | 40 | 1/248 (0,40%) | 1 |
| Dobro da resolução | 36/102 (35,29%) | 118 | 14/248 (5,65%) | 5 |

No vídeo sintético FFmpeg `testsrc2`, sem rostos nem matrículas, as cinco
execuções integrais de 20 s a 720p/30 fps demoraram 35,782, 35,685, 35,295,
34,761 e 34,742 s. A mediana excluindo fila foi 35,295 s. Houve 600
máscaras de matrícula por execução e zero máscaras de rosto. O controlo falhou.
O ensaio temporal não tinha alvos reais anotados.

**Decisão:** rejeitar estes pesos para exportação. Manter a pré-visualização
de avaliação optativa. Voltar a medir cobertura em sequências contínuas
anotadas com outros candidatos. Ver DA-13.

### Terceiro candidato a matrículas

Foi avaliado o artefacto `yolo-v9-t-640-license-plates-end2end.onnx` da
[release assets de open-image-models](https://github.com/ankandrew/open-image-models/releases/tag/assets),
SHA-256 `c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076`.
Usou-se `open-image-models 0.5.1`, ONNX Runtime 1.32.0 em CPU (duas threads
intra-op, uma inter-op) e o pré e pós-processamento do fornecedor. Nas mesmas
66 imagens PP4AV de Paris, com confiança 0,65 e IoU ≥0,5, houve 39
correspondências em 248 matrículas (15,73%), 209 falhas e 1 falso positivo.
O candidato também foi rejeitado. Não foi incluído nas dependências nem no
registo de modelos do worker. Confirmar a licença e origem específicas dos
pesos antes de qualquer proposta de adoção. Com base neste resultado, um
novo ensaio integral com este candidato não pode fechar o critério de cobertura.

### Sequências contínuas e regiões sobrepostas (2026-12-23)

Repetiu-se a triagem nas mesmas 66 imagens de Paris com YuNet para rostos e
YOLOv9-t-640 para matrículas. Cada detetor recebeu o fotograma inteiro e quatro
regiões sobrepostas. As caixas foram remapeadas e a deduplicação usou IoU 0,45.
A correspondência de avaliação manteve IoU ≥ 0,5 e início de seguimento a 0,65.
Nesta configuração foram cobertos 39/102 rostos (38,24%, 39 deteções sem
correspondência) e 96/248 matrículas (38,71%, 3 sem correspondência). A alternativa
melhorou a triagem de matrículas, mas ficou abaixo dos 98% em ambas as classes.

Para verificar o seguimento em fotogramas consecutivos, foram avaliadas duas
sequências independentes, cada uma com anotações de uma só classe:

| Sequência | Detetor | Fotogramas / alvos | Correspondências | Deteções sem correspondência |
|---|---|---:|---:|---:|
| FaceOcc1 (OTB, sequência de rostos com oclusões) | YuNet, fotograma inteiro | 892 / 892 | 469 (52,58%) | 360 |
| FaceOcc1 (OTB) | YuNet, fotograma inteiro e regiões | 892 / 892 | 241 (27,02%) | 1113 |
| AGH SRC1 (parque de estacionamento, Leszczuk et al.) | YOLOv9-t-640, fotograma inteiro | 513 / 513 | 513 (100%) | 6 |

FaceOcc1 tem um único alvo anotado por fotograma. Uma deteção sem
correspondência não é necessariamente um falso positivo, pois a anotação
não é exaustiva. Os JPEG foram convertidos para um MP4 com 892 fotogramas
a 25 fps e as caixas xywh foram convertidas para xyxy. O ensaio AGH usou
a versão MP4 transcodificada sem mudar os 513 fotogramas a 25 fps. A caixa
é o retângulo que contém os quatro cantos anotados. Estes dois ensaios
isolam o seguimento por classe. Não são um ensaio simultâneo de aceitação
e não substituem a diversidade da amostra de Paris.

Referências: [Object Tracking Benchmark, FaceOcc1](https://rvlab.snu.ac.kr/research/tracker_benchmark),
[Parking Database, AGH](https://qoe.agh.edu.pl/parking-database/) e
[PP4AV](https://github.com/Fsoft-AIC/PP4AV).

O candidato facial RFB-640 do
[Ultra-Light-Fast-Generic-Face-Detector-1MB](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB/tree/dffdddda9794a50607cba8f318507a28c1c27cab)
foi avaliado no FaceOcc1 com ONNX Runtime 1.32.0 em CPU. O repositório indica
licença MIT. O peso tem SHA-256
`8f4c659275977e7a3bfbfa339a9c769ad793df50f9c0baa8c14b11baa1646430`.
Com entrada 640×480 e início a 0,65, as máscaras corresponderam a 386 dos
892 alvos anotados (43,27%), com 347 deteções sem correspondência. O YuNet
sem regiões manteve o melhor resultado facial das variantes medidas no
FaceOcc1. O RFB-640 permanece limitado aos programas de avaliação.

A medição de tempo com YuNet e YOLOv9-t-640 no controlo sintético usou
OpenCV 5.1.0, ONNX Runtime 1.32.0, duas threads OpenCV e duas threads
intra-op ONNX. Houve processamento de avaliação concorrente durante
parte da experiência. Por isso, os tempos são observações da
configuração e ambiente locais. Nenhum modelo foi promovido.

### Triagem pública adicional: EULPR (2026-12-23)

O [model card EULPR](https://huggingface.co/0xnu/european-license-plate-recognition)
descreve um detetor YOLOv12n orientado a matrículas europeias e anuncia 100%
de deteção e 7,6 FPS. Não apresenta no card um protocolo verificável, número
de ocorrências de teste, IoU, limiar, falsos positivos ou hardware. O
[repositório](https://github.com/0xnu/eulpr) identifica a licença como
Modified MIT, cuja cláusula adicional requer atribuição em certos produtos
comerciais de grande escala. A página do
[dataset associado](https://huggingface.co/datasets/0xnu/european-licence-plate)
não identifica uma licença nos metadados apresentados. Não se descarregaram
os pesos nem se verificou o hash; esta não é uma avaliação do modelo.

**Conclusão:** não usar a alegação publicada para aprovação. O candidato fica
fora do runtime e não altera T003/T026; qualquer avaliação futura exige
licenças e proveniência verificadas e medições reproduzíveis no conjunto e
protocolo do projeto. Ver DA-17.

### Seguimento autorizado: EULPR em PP4AV (2026-12-23)

Após autorização para obter recursos públicos, foram descarregados o peso
EULPR e as anotações PP4AV. Não foi descarregado o arquivo completo de imagens
PP4AV (4,51 GB): `RemoteZip` extraiu por HTTP Range apenas as 66 imagens da
amostra determinística de Paris. Os ficheiros permaneceram fora do Git. O
hash das anotações usadas é
`aca1fed529a6f00598db63a1c685c3915d33d420430bad252a2822bac4b6609c4`;
o ZIP esparso com as 66 imagens tem SHA-256
`5d3fd77635ddce4e45a5fb05dc4594210104748bae6b99c2ba2b17c907ef2f0b`
(86.648.283 bytes);
o hash do peso é
`e1847e05deb8da3392b9a3a03b17b7ef0458e76609792ee631bcfecfb2a7b010`.

O avaliador usou Python 3.14, ONNX Runtime 1.32.0 e OpenCV 4.12.0. A seleção
usa a seed 2026 e termina quando há pelo menos 100 anotações de cada classe
(66 imagens; 102 rostos e 248 matrículas). Para matrículas, com score ≥0,65,
descodificação ONNX YOLO e correspondência um-para-um por IoU ≥0,5, o resultado
foi 0/248 correspondências, 248 falhas e 71 deteções sem correspondência.
O ensaio é triagem de imagens, não tracking nem benchmark de vídeo. O código
reproduzível está em `Tools/video/evaluation_detectors.py` e
`Tools/video/evaluate_anonymization_stills.py`:

```bash
PYTHONPATH=Tools/video python3 Tools/video/evaluate_anonymization_stills.py \
  /path/to/pp4av-paris-66.zip /path/to/annotations.zip /path/to/empty-model-dir \
  --target plates --eulpr-model /path/to/eulpr.onnx
```

O modelo ONNX anuncia `AGPL-3.0` nos metadados, enquanto o repositório do
candidato descreve Modified MIT. Esta divergência carece de resolução; a
licença PP4AV é CC BY-NC-ND 4.0. Nenhum dos artefactos é incorporado ou
redistribuído. O candidato foi rejeitado e continua fora do runtime; ver DA-18.

### Outros candidatos avaliados após a triagem EULPR (2026-12-23)

Foi avaliado o RetinaFace MobileNetV2 ONNX do repositório
[yakhyo/retinaface-pytorch](https://github.com/yakhyo/retinaface-pytorch),
release `v0.0.1`, SHA-256
`3ca44c045651cabeed1193a1fae8946ad1f3a55da8fa74b341feab5a8319f757`.
O repositório declara MIT para o código e reporta treino/avaliação em WIDER
Face; a licença/proveniência dos pesos exatos ainda requer confirmação para
distribuição. Com ONNX Runtime 1.32.0 CPU, 2 threads e score ≥0,65, cobriu
35/102 rostos (34,31%) no mesmo subconjunto PP4AV de 66 imagens, com 50
deteções sem correspondência. Com a configuração base no vídeo FaceOcc1,
correspondeu a 734/892 alvos (82,29%) e produziu 119 deteções sem
correspondência em 12,48 s para 892 frames de 352×240. Dobrar a entrada
reduziu a cobertura para 546/892 (61,21%), com 283 deteções sem
correspondência e 50,27 s. O tempo é específico desse clip/resolução e não
é o benchmark BLUR-008.

Também foi avaliado RetinaFace ResNet34 ONNX, release `v0.0.1`, SHA-256
`bd0263dc2a465d32859555cb1741f2d98991eb0053696e8ee33fec583d30e630`.
Na mesma sequência FaceOcc1, a 0,65, cobriu 559/892 (62,67%), com 331
deteções sem correspondência e tempo de 64,76 s. A anotação FaceOcc1 cobre
um alvo por frame e pode não ser exaustiva; deteções não correspondidas não
são necessariamente falsos positivos. Mesmo assim, nenhum dos dois RetinaFace
atinge os critérios de cobertura e a variação entre FaceOcc1 e PP4AV impede
aprovação por um único clip favorável.

Para matrículas, foi avaliado o [RF-DETR-Large de Rickkosse](https://huggingface.co/Rickkosse/rfdetr_licences_plate_detector),
ONNX SHA-256
`f2f6f93c64c5844246ed343b00b298b4dc01ba377912d462bc4882da0816c012`
(123 MB). A implementação de inferência seguiu o model card (resize RGB
768×768, normalização ImageNet, boxes normalizadas cxcywh e scores de labels),
com ONNX Runtime 1.32.0 CPU, 2 threads, score ≥0,65. Na amostra PP4AV obteve
28/248 correspondências (11,29%), 220 falhas e 8 deteções sem correspondência;
as 66 inferências demoraram 56,1 s, incluindo inicialização e leitura. O card
declara Apache-2.0 para o modelo, mas também descreve dados de treino
CC-BY-NC/sintéticos; a API dos datasets associados declara CC-BY-4.0. A
licença/proveniência divergente precisa de revisão antes de distribuição.

Os três artefactos adicionais foram mantidos fora do Git e não foram copiados
para o container. A avaliação confirma rejeição dos candidatos, não aprovação
de qualquer modelo. Ver DA-19.

### Série completa de cinco execuções com regiões sobrepostas

Na série YuNet e YOLOv9-t com grelha 2×2 mais imagem completa, o controlo negativo
não produziu máscaras. O tempo mediano de 191,552 s corresponde a 3,19 vezes o
limite de 60 s. No PP4AV a cobertura ficou em 39/102 rostos e 96/248 matrículas.
A grelha não satisfaz T026. Os tempos individuais constam das [tarefas](tasks.md).

### Novos candidatos, resolução e seguimento (2026-12-23, DA-21)

Reutilizámos os mesmos 66 fotogramas de Paris do [PP4AV](https://github.com/Fsoft-AIC/PP4AV/blob/main/DATASET.md)
a 1280×720, seed 2026, 102 rostos e 248 matrículas, sem excluir alvos por
tamanho. O limiar de início foi 0,65, IoU mínima 0,5 e correspondência um
para um. A grelha inclui a imagem completa e regiões com sobreposição.
Os ficheiros ONNX ficaram em armazenamento temporário fora do Git. O ensaio
usou CPU, duas threads por sessão, OpenCV 5.1.0 e ONNX Runtime 1.32.0.

| Candidato | Rostos | Matrículas | Deteções sem correspondência (rostos / matrículas) |
|---|---:|---:|---:|
| Meridian Blur 1 INT8 | 18/102 | 71/248 | 19 / 0 |
| Meridian Blur 1 FP32 | 21/102 | 71/248 | 22 / 0 |
| SCRFD 2.5G, 640 | 3/102 | — | 4 / — |
| SCRFD 10G, 640 | 6/102 | — | 8 / — |
| SCRFD 10G, 1280 | 21/102 | — | 43 / — |
| SCRFD 2.5G, grelha 3×3 | 28/102 | — | 44 / — |
| YOLOv9-t-640, grelha 3×3 | — | 134/248 | — / 8 |
| YOLOv9-t-640, grelha 5×5 | — | 165/248 | — / 24 |

O SCRFD 10G a 1280 produziu avisos ONNX de dimensões de saída diferentes
das declaradas para 640. Esse resultado é exploratório. As deteções de cada
classe do Meridian partilham a inferência do mesmo fotograma. O relatório por
tamanho usa as correspondências globais, sem voltar a atribuir a mesma
deteção a outra faixa. Para YOLOv9-t com grelha 5×5, por lado menor em píxeis,
houve 37/105 abaixo de 8, 91/102 de 8 a menos de 16, 36/40 de 16 a menos de
32 e 1/1 a partir de 32. Mesmo retirando os alvos abaixo de 8, o resultado
exploratório seria 128/143 (89,51%). O valor de aceitação mantém todos os
alvos. A grelha 5×5 requer 26 inferências por imagem e não foi aprovada
para o worker. As imagens estáticas são triagem, sem seguimento entre elas.

Pesos verificados por SHA-256, em ordem de apresentação:

- [Meridian Blur 1](https://huggingface.co/ordnaryai/meridian-1-nano/tree/98269e3b466fc64fa29aef777d6d7de6d537ffbb)
  INT8 `c568b10b917f23ca77287a8f9128ae3242d1a67383d41a655d0d90f4d9fd5f00`,
  FP32 `6622239719386f7cd675f874b43d6f8167529e2fc48f83e63af28efbd1bd95cb`.
- [SCRFD ONNX](https://huggingface.co/RuteNL/SCRFD-face-detection-ONNX/tree/3d9a1b3bc9f8a50635817929118fb9184f5bc30b)
  2.5G `3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e`,
  10G `5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91`.
- YOLOv9-t-640, o peso da triagem anterior `c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076`.

Em FaceOcc1, SCRFD 2.5G a 640 registou 668/892 (74,89%) e 158 caixas sem
correspondência. A propagação por fluxo ótico Lucas–Kanade com verificação
de ida e volta e máximo de 12 fotogramas recuperou 63 ocorrências, para
731/892 (81,95%) e 161 caixas sem correspondência. Foram produzidas 892
caixas, mas em 161 ocorrências faltou uma correspondência com IoU ≥ 0,5.
No YuNet manteve-se 469/892 e as caixas sem correspondência passaram de 360
para 372. O fluxo exige seguimento ativo e atribui pontuação zero à
previsão, pelo que uma previsão isolada não inicia uma máscara. O ensaio
de uma classe a 352×288 não mede BLUR-008. Sem cobertura suficiente
não se repetiu a série formal de desempenho para estes candidatos.

### Validação local da modalidade assistida (DA-22)

Na sequência contínua FaceOcc1 (352×288, 25 fps, 892 frames), SCRFD 2.5G
com fluxo ótico até 12 frames obteve 731/892 correspondências (81,95%),
892 deteções e 161 deteções sem correspondência. A anotação contém um alvo
principal por frame e não é exaustiva; deteções não correspondidas não são
necessariamente falsos positivos. No AGH SRC1 (1280×720, 25 fps, 513 frames),
YOLOv9-t 640 obteve 513/513 correspondências (100%), 519 deteções e seis
sem correspondência. As duas sequências são distintas, uma por classe, e
não constituem um ensaio simultâneo nem demonstram generalização para cenas
urbanas, alvos distantes ou outros ambientes.

A série de aceitação de desempenho foi repetida no serviço `video_tool` do
Compose com ambas as classes e o controlo sintético H.264
`/tmp/picturas-002-benchmark.mp4` (1280×720, 30 fps, 20 s, 600 frames).
O comando foi:

```bash
docker compose run --rm --no-deps -T \
  -v /tmp/picturas-002-benchmark.mp4:/data/control.mp4:ro \
  video_tool python benchmark_anonymization.py /data/control.mp4 \
  /models/anonymization --assisted --repetitions 5
```

Os cinco tempos foram 59,375 / 59,085 / 59,000 / 58,921 / 59,230 s;
mediana 59,085 s. Nenhuma execução produziu máscara de rosto ou matrícula.
O SHA-256 da entrada foi
`0d747e4266c8111fc6e99131f64d254416dca1f343f76f87a917efd61b82d0e3`.
O host era Intel Core i7-13650HX (20 CPUs online); no worker, OpenCV 4.12.0,
duas threads OpenCV e ONNX Runtime 1.32.0. O tempo exclui fila e inclui
deteção/processamento/encode do benchmark.

As medições por classe foram repetidas com os mesmos modelos no worker
Compose em modo `--coverage-only`: FaceOcc1 levou 29,433 s e AGH SRC1
31,274 s. As anotações FaceOcc1 vieram de `FaceOcc1/groundtruth_rect.txt`
no arquivo da sequência, convertidas de xywh para xyxy e alinhadas à ordem
dos 892 frames. O controlo, estas sequências de primeiro plano e a amostra
PP4AV medem cenários diferentes; a baixa cobertura da amostra de rua continua
diagnóstica e não é substituída pelos resultados de primeiro plano.

Os hashes montados em `/models/anonymization` foram verificados: SCRFD 2.5G
`3f1ac54e769cb5fd76eda11ac3c088eed78d1f51a935a839d04d49b0e770219e` e
YOLOv9-t 640
`c3c1026ca7d0585dd88084d68182dd897113712fa734ae1557ca70174440c076`.
Os pesos permanecem fora da imagem e do Git; a licença/proveniência ainda
não autoriza distribuição externa.

O fluxo local foi exercitado com o Compose: revisão integral no Chromium,
edição de máscara, aprovação e publicação; a integração API verificou
publicação byte a byte da versão revista e extração de frames corrigidos.
Um lote de dois vídeos produziu drafts privados com deteções para as duas
classes e foi cancelado, sem publicação e com quota devolvida. Os testes de
integração de `projects` verificam também que outra conta não consegue ler
ou aprovar o draft. A revisão é obrigatória mesmo com zero deteções, mas
não prova que o editor prestou atenção ao vídeo.

## Repetição com as fontes anotadas oficiais

Foram recuperados [FaceOcc1](https://rvlab.snu.ac.kr/research/tracker_benchmark)
e [AGH SRC1 e anotações oficiais](https://qoe.agh.edu.pl/parking-database/)
para análise local. Os dados ficaram fora do Git e da demonstração publicada.
Os JPEG de FaceOcc1 foram codificados em H.264 a 25 fps e as anotações XYWH
convertidas para XYXY. O AVI da AGH foi transcodificado para H.264, mantendo
513 fotogramas a 25 fps. Cada anotação de matrícula usa os extremos dos
quatro cantos fornecidos. Aplicaram-se os hashes de pesos de DA-22 e a
correspondência um a um com IoU ≥ 0,5.

| Fonte | Anotações | Correspondências | Deteções sem correspondência | Cobertura |
| --- | ---: | ---: | ---: | ---: |
| FaceOcc1 | 892 | 742 | 150 | 83,18% |
| AGH SRC1 | 513 | 513 | 5 | 100,00% |

As anotações são por classe e alvo principal. Uma deteção sem
correspondência pode incidir sobre um elemento não anotado. Os tempos foram
29,716 s e 27,076 s, respetivamente, em `--coverage-only --repetitions 1`.
Estas corridas de cobertura não fazem parte das cinco medições de BLUR-008.

| Ficheiro derivado | SHA-256 |
| --- | --- |
| FaceOcc1 MP4 | `397481584d771cbb215bbbc2f5118b99e2a8ea525fafa1ae5799d75430d41593` |
| AGH SRC1 MP4 | `49515a0a8a10c3ea582fbd6ca3975acdfb4ba246a67c6fa3b9538049a0a213a9` |

A repetição usa recodificações com hashes próprios e conserva a medição de
DA-22 como evidência anterior. Ambos os resultados ultrapassam os 80% da
modalidade assistida nos conjuntos definidos. As cenas de rua e o objetivo
automático de 98% continuam por demonstrar.
