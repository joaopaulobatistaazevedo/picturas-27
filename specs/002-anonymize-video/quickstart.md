# Quickstart: verificar anonimização

## Pré-requisitos

- Serviços Compose disponíveis e modelos de teste fixados com versão/hash registados.
- Vídeos anotados de rostos e matrículas, vídeo sem alvos, clipes com movimento/oclusão/mudança de plano, e amostras com e sem áudio.
- Anotação de ocorrências por fotograma e scripts de medição definidos antes do ensaio.

## Cenários

1. **Opções e perfil:** chamar fluxo autenticado como Free/Premium; selecionar cada classe, ambas, estilo/intensidade e inputs inválidos. Esperar validação do servidor, custo apresentado e rejeição antes da cobrança para opções inválidas. Anonymous e IDs externos são recusados.
2. **Confirmação obsoleta (DA-08):** confirmar, alterar metadado não relacionado e iniciar (prossegue); repetir alterando fonte, efeito anterior ou ordem (conflito sem débito e pedido de reconfirmação). Alterar depois do início não muda o snapshot desta execução. Verificar os mesmos casos com edição autorizada e tentativa com ID/caller externo.
3. **Deteção/tracking:** usar pontuações sintéticas 0,64/0,65; verificar que só 0,65 inicia. Avaliar seguimento por frame e reinício em corte de plano/fronteira entre clips.
4. **Cobertura:** para cada classe, anotar pelo menos 100 ocorrências. Correspondência um-para-um por IoU ≥0,5; esperar cobertura ≥80%. Contar falsos positivos separadamente e verificar zero máscaras no controlo sem alvos.
5. **Zero alvo e falha:** vídeo integral sem alvos nem correções liberta apenas custo de anonimização; falha/ausência de modelo ou tracker não publica vídeo desprotegido. Verificar saídas independentes e resultados prévios.
6. **Áudio, duração e pipeline:** testar com/sem áudio; combinar trim, speed, efeitos ordinários, subtitles e extract_frames. Confirmar duração ±1 frame, áudio conservado, máscaras antes de frames extraídos e ordem dos restantes passos.
7. **Progresso e recuperação:** controlar relógio em 59/60 s; exatamente um aviso ao atingir 60 s. Reenviar ID, cancelar, expirar e simular resposta tardia; verificar idempotência, compensação única, limpeza e preservação.
8. **Desempenho CPU:** cinco execuções de 20 s, 1280×720, 30 fps, ambas classes. Excluir fila; mediana ≤120 s e cobertura ≥80% por classe. Se qualquer limiar falhar, a tarefa fica aberta, a release bloqueada e a escolha/configuração é iterada antes de repetir. Guardar hardware, versões de modelos/dependências, CPU, duração, FPS, memória e tempos de fila/processamento.

## Evidência

Executar pytest em `Tools/video/tests`, testes Node em `projects/tests`, verificações de contrato/API e integração Compose conforme forem implementadas. Guardar comando, resultado observado, ambiente e limitações em `tasks.md`; não marcar tarefas de teste como concluídas sem resultado registado. Confirmar novamente os fluxos de vídeo sem anonimização e de imagem.

### Reproduzir a triagem e o seguimento

O ensaio em imagens usa os dois arquivos do PP4AV sem alterar a seleção
pseudoaleatória (seed 2026). `--grid 2` adiciona quatro regiões sobrepostas ao
fotograma inteiro. `--plate-model` e `--face-model` aceitam os pesos alternativos
fixados no código de avaliação. Para estas opções é preciso ter ONNX Runtime,
e para YOLOv9 também `open-image-models[onnx]==0.5.1`, no ambiente de avaliação.

```bash
python Tools/video/evaluate_anonymization_stills.py images.zip annotations.zip /path/to/models --grid 2 --plate-model /path/to/yolov9.onnx
python Tools/video/benchmark_anonymization.py sequence.mp4 /path/to/models --coverage-only faces --annotations sequence.json --repetitions 1
```

O JSON de anotações é uma lista de objetos com `class`, `index` iniciado
em zero e `box` com coordenadas xyxy no espaço do vídeo. Para o AGH,
os quatro cantos de cada linha definem o menor retângulo que os inclui.
Converter o AVI para MP4 sem interpolar nem remover fotogramas. Em
FaceOcc1, converter xywh para xyxy e preservar a ordem dos JPEG.
`--coverage-only` mede uma classe à resolução da fonte e não produz
uma medição elegível para BLUR-008. Mantenha vídeo, anotações e pesos
fora do repositório.

### Reproduzir DA-21

Com os pesos locais identificados em [research.md](research.md) e as
dependências de avaliação, executar a partir da raiz. Definir IMAGES, LABELS,
WEIGHTS, OCC e BOXES com os caminhos dos arquivos de imagens, anotações,
diretório de modelos, MP4 FaceOcc1 e anotações JSON desse vídeo.

```bash
for variant in meridian-blur-1.onnx meridian-blur-1-int8.onnx; do
  python3 Tools/video/evaluate_anonymization_stills.py "$IMAGES" "$LABELS" "$WEIGHTS" --meridian "$WEIGHTS/$variant"
done
for grid in 3 5; do
  python3 Tools/video/evaluate_anonymization_stills.py "$IMAGES" "$LABELS" "$WEIGHTS" --target plates --plate-model "$WEIGHTS/yolov9.onnx" --grid "$grid"
done
python3 Tools/video/evaluate_anonymization_stills.py "$IMAGES" "$LABELS" "$WEIGHTS" --target faces --scrfd "$WEIGHTS/2.5g_bnkps.onnx" --grid 3
python3 Tools/video/evaluate_anonymization_stills.py "$IMAGES" "$LABELS" "$WEIGHTS" --target faces --scrfd "$WEIGHTS/10g_bnkps.onnx" --scrfd-size 1280
for gap in 0 12; do
  python3 Tools/video/benchmark_anonymization.py "$OCC" "$WEIGHTS" --annotations "$BOXES" --coverage-only faces --repetitions 1 --scrfd "$WEIGHTS/2.5g_bnkps.onnx" --flow-gap "$gap"
done
```

### Reproduzir DA-22

Seguir [a instalação dos modelos](../../Tools/video/models/README.md) e definir o token de quota partilhado. Ativar a modalidade assistida local. O teste `export_gate.py` destina-se exclusivamente ao ambiente desativado. A partir da raiz, definir `DATA` como diretório local absoluto com `control.mp4` (testsrc2 H.264, 20 s, 720p30, sem áudio), `face.mp4`, `plate.mp4`, `faces.json` e `plates.json` preparados conforme acima. Os testes usam contas locais descartáveis, requests, FFmpeg e Chromium do Playwright.

Instalar as dependências de teste no ambiente Python do host; para o cenário
de browser, instalar também o Chromium gerido pelo Playwright:

```bash
python3 -m pip install -r Tools/video/requirements-dev.txt
python3 -m playwright install chromium
```

```bash
docker compose up -d --build users projects api_gateway frontend video_tool
docker compose restart nginx
docker compose run --rm --no-deps -T -v "$DATA:/data:ro" video_tool python benchmark_anonymization.py /data/control.mp4 /models/anonymization --assisted
docker compose run --rm --no-deps -T -v "$DATA:/data:ro" video_tool python benchmark_anonymization.py /data/face.mp4 /models/anonymization --assisted --coverage-only faces --annotations /data/faces.json --repetitions 1
docker compose run --rm --no-deps -T -v "$DATA:/data:ro" video_tool python benchmark_anonymization.py /data/plate.mp4 /models/anonymization --assisted --coverage-only plates --annotations /data/plates.json --repetitions 1
docker compose exec -T projects node tests/anonymization-export.integration.js
docker compose exec -T projects node tests/anonymization-preview.integration.js
python3 specs/002-anonymize-video/tests/assisted_e2e.py
TEST_PROFILE=premium python3 specs/002-anonymize-video/tests/assisted_e2e.py
python3 specs/002-anonymize-video/tests/assisted_e2e.py --browser
python3 specs/002-anonymize-video/tests/assisted_batch.py "$DATA/face.mp4" "$DATA/plate.mp4"
```

Em **Apply**, rever o custo e iniciar a revisão. Desenhar uma máscara temporizada, aplicar e confirmar que a nova versão exige reprodução integral. Verificar no ZIP a identidade do vídeo aprovado e a máscara nos dois PNG. No lote de referência, confirmar deteções nas duas fontes, ausência de publicação e restituição ao cancelar. O leitor mede reprodução e o servidor regista a decisão pela transição de estado. Nenhum destes mecanismos comprova a atenção do editor.
