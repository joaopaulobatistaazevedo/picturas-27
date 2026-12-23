# Quickstart — validar UC-F3-03

## Pré-requisitos

- Docker Compose, FFmpeg/ffprobe e Python 3 disponíveis.
- Configuração `.env` local conforme o README, incluindo `JWT_SECRET_KEY` partilhada pelos serviços e `INTERNAL_QUOTA_TOKEN` para a integração de quotas.
- Uma instalação de desenvolvimento com nginx, frontend, api_gateway, projects, users, RabbitMQ, MongoDB, SeaweedFS e video_tool saudáveis.
- A conta de teste pode criar um projeto e usar o perfil Free ou Premium.

## 1. Verificar seleção, limites e custo

No editor em modo carrossel, usar **Join videos**.

1. Criar um projeto e carregar 2, 5 ou 20 vídeos válidos conforme o perfil.
2. Abrir a ferramenta de concatenação. Confirmar miniatura, nome, duração, áudio, posição, total e custo.
3. Reordenar dois clips e confirmar que a lista muda, a duração total se conserva e o primeiro clip passa a ser a referência.
4. Verificar rejeição de um clip duplicado, imagem, referência externa, quantidade abaixo do mínimo e quantidade acima do limite.
5. Confirmar que retirar da seleção permite remover uma fonte do projeto.
6. Confirmar que MP4, MOV e WebM com cada codec suportado pelo PictuRAS são aceites quando válidos e que um codec/container fora da lista é recusado.

**Esperado:** entradas válidas são selecionáveis; entradas inválidas não iniciam trabalho nem alteram resultados; não é possível apagar pela API uma fonte ainda selecionada; custo e ordem são atualizados antes da confirmação.

## 2. Executar testes focados do worker e projects

No host, com as dependências de desenvolvimento do worker instaladas:

```bash
cd Tools/video
.venv/bin/python -m pytest -q tests/test_concatenate.py tests/test_video_processor.py
cd ../..
```

No serviço projects com dependências instaladas:

```bash
docker compose exec -T projects node --test tests/concatenate.test.js tests/process-batch.test.js
```

**Esperado:** cobertura de ordem, normalização e barras pretas, diferenças de formatos/FPS, duração por frame, áudio A/B/C e tudo-mudo, limites de perfil, quota insuficiente, duplicados, estado obsoleto, reenvio, falha parcial e resposta tardia.

## 3. Executar integração Compose

Reconstruir os serviços alterados e confirmar saúde:

```bash
docker compose up -d --build frontend api_gateway projects users video_tool brightness_tool
docker compose restart nginx
docker compose ps
```

Executar numa instalação de desenvolvimento. Cada ensaio cria uma conta e um projeto de teste que ficam disponíveis para inspeção.

```bash
cd specs/003-concatenate-videos/tests
python3 -m pip install -r requirements-dev.txt
python3 -m playwright install chromium
python3 selection_e2e.py
python3 concatenate_e2e.py
JOIN_COUNT=5 python3 concatenate_e2e.py
TEST_PROFILE=premium JOIN_COUNT=2 python3 concatenate_e2e.py
TEST_PROFILE=premium python3 concatenate_e2e.py
TEST_PROFILE=premium python3 formats_e2e.py
python3 mixed_e2e.py
cd ../../..
docker compose exec -T projects node tests/composition-expiry.integration.js
```

**Esperado:** um projeto Free concatena dois clips curtos e um projeto Premium aceita uma seleção maior; a saída descarregada tem a ordem confirmada, duração dentro de um frame, resolução/FPS do primeiro clip editado, áudio sincronizado ≤40 ms e limites válidos. O teste também provoca falha numa fonte, quota insuficiente, cancelamento e reenvio; a composição falhada não é publicada, saídas independentes bem-sucedidas e resultados anteriores permanecem e nenhum custo é duplicado.

## 4. Fazer regressão dos pipelines existentes

```bash
PYTHONPATH=Tools Tools/video/.venv/bin/python -m pytest -q Tools/video/tests
docker compose exec -T projects node --test tests/video-pipeline.test.js tests/frame-extraction.test.js tests/process-batch.test.js
```

**Esperado:** testes existentes de vídeo, áudio, preview, legendagem, remoção de silêncios e extração terminal continuam a passar. Um projeto sem concatenação mantém o percurso anterior.

## Registo dos resultados

Guardar no `tasks.md` os comandos, versões, perfil, codecs e dimensões usados, resultados observados, duração/deriva, tempos de fila e processamento, falhas simuladas e lacunas. Não marcar uma tarefa até toda a sua verificação estar concluída.
