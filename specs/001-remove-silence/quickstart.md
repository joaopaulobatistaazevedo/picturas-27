# Quickstart: validar remoção de silêncios

## Pré-requisitos

- Docker Compose com `users`, `projects`, `video_tool`, `api_gateway`, nginx, RabbitMQ, MongoDB e armazenamento ativos.
- `INTERNAL_QUOTA_TOKEN` configurado de forma igual e externa em `users` e `projects`.
- Conta Free e Premium e projeto editável com vídeo com áudio, vídeo sem áudio e vídeo com pausas anotadas.
- Para testes Python no host, ffmpeg/ffprobe no PATH e dependências do worker disponíveis.

## Cenários

1. **Análise sem música:** iniciar perfil Equilibrado num vídeo com pausas e confirmar estado assíncrono, intervalos em ms e áudio de revisão; repetir sem faixa de áudio e esperar erro.
2. **Análise com música:** ativar `background_music`; confirmar deteção de pausas na fala com acompanhamento audível. Usar corpus anotado de SIL-009 e registar precisão/cobertura por grupo.
3. **Vazio e limites:** testar material >95% silencioso, ausência de pausas elegíveis, limites de parâmetros, timeout e prazo expirado; não confundir estes resultados.
4. **Quota:** testar limite Free de 15 por dia UTC, duas reservas concorrentes perto do limite, repetição idempotente e libertação em falha/cancelamento. Validar 401 sem token interno e 403 para token errado. Falha de broker e expiração continuam pendentes de validação enquanto não houver evidência nova.
5. **Revisão:** reabrir ferramenta e recuperar cortes/seleção; alterar fonte, opções ou prefixo e confirmar invalidação; testar intervalos inválidos, remoção total e >80% sem confirmação.
6. **Exportação:** combinar cortes com trim, speed, legendagem e extração terminal; usar ffprobe para confirmar duração/sincronismo e reprodução. Preservar saídas anteriores em falha/cancelamento.
7. **Editor:** abrir em Chromium, configurar parâmetros, ouvir cada sugestão com contexto, alterar/desmarcar intervalos, guardar e recarregar. Medir a atualização da poupança com 2000 intervalos e 30 alterações (SIL-010).
8. **Lote/perfil:** testar lote misto imagem/vídeo, quota insuficiente, falha parcial, repetição e cancelamento. Avaliar cinco análises em projetos distintos e métricas de fila/processamento conforme SIL-012.

## Comandos de validação

```bash
env PYTHONPATH=/tmp/ras-video-worker-deps:Tools python3 -m pytest -q Tools/video/tests
docker compose exec -T projects node --test tests/silence.test.js tests/video-pipeline.test.js tests/frame-extraction.test.js tests/process-batch.test.js
docker compose exec -T users node tests/silence-quota.integration.js
python3 specs/001-remove-silence/tests/gateway_e2e.py
python3 specs/001-remove-silence/tests/editor_e2e.py
```

Os dois últimos testes exigem serviços Compose ativos; o teste do editor também exige Playwright no Python que o executa. Não marcar cenários pendentes como concluídos só porque os testes de worker passaram.

## Evidência e estado

Registar comando, ambiente, resultado observado e limitações no [tasks.md](./tasks.md) e no [minirrelatório](../../docs/fase-3/relatorio-uc-f3-01.md). A lista de tarefas autoritativa conserva T001–T003 e T007 concluídas; T004–T006, T008 e T009 permanecem em aberto enquanto as verificações indicadas não forem completadas.
