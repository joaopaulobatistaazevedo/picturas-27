# Research: Rever e remover silêncios

## Decisões de integração

### Análise separada da exportação
- **Decision:** A análise assíncrona produz sugestões persistidas; só a revisão confirmada entra no pipeline de exportação.
- **Rationale:** O editor precisa rever e selecionar intervalos antes de cobrar o processamento de exportação.
- **Alternatives considered:** Detetar e cortar automaticamente durante a exportação; separar análise, revisão e aplicação.
- **Follow-up:** DA-03 em [arquitetura.md](../../docs/fase-3/arquitetura.md); confirmar persistência, recuperação e invalidação nos testes T005/T006.

### Deteção sem música e com música
- **Decision:** O worker usa `silencedetect` para áudio sem música e VAD de `faster-whisper` quando a opção de música está ativa.
- **Rationale:** Música pode manter o nível de áudio alto durante pausas da fala; a via VAD procura lacunas de fala.
- **Alternatives considered:** Um único limiar de energia para ambos os cenários; duas vias selecionadas pelo utilizador.
- **Follow-up:** T003 e REQ-F3-SIL-009 documentam corpus sintético, critérios e limitações; gravações anotadas reais continuam recomendadas.

### Quota e execução recuperável
- **Decision:** Reservar a vaga diária Free de análise por pedido idempotente em UTC; autenticar a chamada interna e liquidar/libertar a reserva uma vez.
- **Rationale:** Limita análises concorrentes sem gastar quota de exportação e torna a repetição segura.
- **Alternatives considered:** Cobrar análise como efeito exportado; verificar limite apenas ao terminar.
- **Follow-up:** DA-05 e tarefas T004/T008; concorrência e liquidação idempotente têm evidência, mas expiração e falha do broker permanecem por verificar.

### Aplicação dos cortes
- **Decision:** Aplicar intervalos confirmados em ordem sobre a linha temporal editada, alinhando limites à grelha de frames e ajustando áudio à duração final.
- **Rationale:** A primeira exportação real revelou deriva entre áudio e vídeo; o alinhamento e limite de áudio corrigiram o caso medido.
- **Alternatives considered:** Manter tempos de corte sem alinhamento; aplicar os limites comuns pela grelha de frames e cortar áudio ao fim do vídeo.
- **Follow-up:** DA-02/06 e T007; regressão geral e cenários de lote ainda constam de T008/T009.

## Evidência do repositório

- `Tools/video/silence.py` calcula sugestões em milissegundos, valida parâmetros e cobre áudio sem faixa como erro.
- `projects/routes/silence.js` fornece análise assíncrona, consulta/cancelamento, autenticação, controlo de versão, deadline e liquidação de quota.
- `projects/utils/review.js` valida a fonte e o prefixo de pipeline e valida os cortes selecionados.
- `frontend/components/toolbar/silence-tool.tsx` permite editar intervalos, ouvir contexto e recuperar uma revisão guardada.
- A evidência executada, os comandos, as limitações e o estado atual das tarefas estão em [tasks.md](./tasks.md) e no [minirrelatório](../../docs/fase-3/relatorio-uc-f3-01.md).
