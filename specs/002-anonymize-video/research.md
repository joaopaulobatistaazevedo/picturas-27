# Research: Anonimizar rostos e matrículas

## Decisões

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
