# Contrato: worker de vídeo para análise e cortes

## Análise

O pedido usa o envelope correlacionado da fila `video_queue`, `procedure: "video"`, `parameters.mode: "silence_analysis"`, URI de entrada, pipeline prefixo, `options`, dados de progresso e `deadlineMs`.

- Áudio sem música usa `silencedetect`; com `background_music: true`, usa VAD de fala.
- Sugestões e duração são devolvidas em milissegundos. Razões de lista vazia distinguem material maioritariamente silencioso de ausência de pausas elegíveis.
- O worker não altera a fonte. Falta de áudio, timeout, decode inválido e opções inválidas são falhas, não resultados vazios.
- Resposta correlacionada `silence_analysis` contém `cuts`, `durationMs` e `reason`, e métricas de fila/processamento.

## Aplicação

`remove_silence` corre como etapa de vídeo na posição ordenada e recebe os cortes confirmados para o vídeo. Intervalos usam início inclusivo/fim exclusivo na linha temporal corrente. A implementação alinha cortes à grelha de frames, aplica fades de 10 ms ao áudio PCM e valida sincronismo/duração antes de publicar MP4/H.264 com áudio AAC quando aplicável.

Extração terminal continua depois dos cortes e observa o vídeo editado. Em falha, cancelar sem substituir a fonte nem resultados anteriores e remover saída temporária.
