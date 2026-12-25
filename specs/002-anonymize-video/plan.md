# Implementation Plan: Anonimizar rostos e matrículas

**Branch**: `002-anonymize-video` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Estender o pipeline de vídeo existente com deteção, seguimento e máscara de rostos e matrículas, mantendo a anonimização dentro do worker `Tools/video`. O orquestrador valida autorização, fonte, opções, snapshot relevante e quota antes de iniciar. Uma falha de privacidade nunca pode publicar uma saída sem todas as classes selecionadas protegidas. Decisões relacionadas: DA-02, DA-04, DA-05, DA-06, DA-08, DA-09, DA-13, DA-16, DA-17, DA-18 e DA-22 em [decisoes.md](../../docs/fase-3/decisoes.md).

## Technical Context

**Language/Version**: JavaScript / Node.js (projects, apiGateway, users); Python 3.11 (video worker); TypeScript (frontend)

**Primary Dependencies**: Express, MongoDB/Mongoose, RabbitMQ, Next.js/React, FFmpeg/ffprobe, Pillow, ONNX Runtime e modelos de deteção fixados por hash para uso assistido local (DA-22)

**Storage**: MongoDB para projeto, execução e resultados; SeaweedFS para originais/saídas; volume temporário partilhado para o worker; modelos persistidos em volume configurado

**Testing**: Node built-in test runner, pytest, verificações ffprobe e cenários de integração/Compose; ensaio CPU definido em BLUR-008 e quickstart

**Target Platform**: Serviços Linux existentes em Docker Compose, acessíveis pelo nginx

**Project Type**: Aplicação web com microserviços e processamento assíncrono de vídeo

**Performance Goals**: CPU, 20 s, 1280×720, 30 fps, ambas classes: mediana máxima de 120 s de processamento, excluindo fila; avaliar pelo menos 100 ocorrências anotadas por classe e cobertura mínima de 80% por classe

**Constraints**: Preservar presença/ausência de áudio e duração dentro de um fotograma; 0,65 inclusive para iniciar seguimento; reiniciar estado em mudança de plano e fronteira de clip; anonimização precede `extract_frames`; não publicar saída desprotegida; manter compatibilidade de pipelines sem anonimização

**Scale/Scope**: Uma configuração de anonimização no pipeline do projeto aplicada aos vídeos abrangidos; imagens ignoram esta etapa e conservam efeitos de imagem; execução e cobrança continuam por vídeo/efeito segundo COM-003

## Constitution Check

### Before Phase 0

- **I. Traceable requirements — PASS.** PL2-G6/UC-VID-003 e REQ-F3-BLUR-001–010, COM-001–005; decisões DA-02, DA-04, DA-05, DA-06, DA-08 e DA-22.
- **II. Compatible pipelines — PASS.** Integração no worker existente; manter ordem, compatibilidade com legendas/cortes e anonimização antes de extração terminal de fotogramas.
- **III. Recoverable processing — PASS.** Snapshot validado antes de reserva, execução idempotente, sem output parcial, preservação de resultados anteriores e compensação por resultado.
- **IV. Evidence before release — PASS.** Cobertura, falsos positivos, desempenho, limites, quota, falhas e regressão têm critérios mensuráveis.
- **V. Accountable AI use — PASS.** A escolha dos modelos fica condicionada a avaliação registada de cobertura, latência e versões; a revisão independente será registada no relatório.

### After Phase 1 Design

- **I. Traceable requirements — PASS.** Modelo e contratos associam requisitos aos estados e validações.
- **II. Compatible pipelines — PASS.** Um único pipeline ordenado no worker preserva cortes, áudio e extração terminal; imagens ignoram anonimização.
- **III. Recoverable processing — PASS.** O resultado só é publicado após as classes pedidas estarem processadas e o ficheiro validado; falha não substitui resultados existentes.
- **IV. Evidence before release — PASS.** [quickstart.md](./quickstart.md) define cenários de verificação reproduzíveis e evidência a guardar.
- **V. Accountable AI use — PASS.** Avaliação e seleção de pesos/modelos ficam explícitas no plano e nos artefactos de investigação.

## Design

1. A UI recolhe classes, estilo e intensidade e pede preview pelo modo de preview já suportado pelo worker. O worker analisa apenas o início limitado por `VIDEO_PREVIEW_SECONDS`; a resposta preview não pode ser tipada como scan integral nem declarar zero alvos. Preview não reserva quota de exportação.
2. `projects` valida acesso, vídeo e perfil; calcula a impressão digital da fonte e dos efeitos anteriores relevantes. DA-08: mudanças alheias não bloqueiam; alterações relevantes interrompem antes de reservar quota e pedem confirmação atualizada.
3. O serviço de quota reserva idempotentemente as operações antes do dispatch. Cada resultado é liquidado uma vez; zero alvos após análise integral sem correção manual liberta apenas o custo da anonimização desse vídeo.
4. `Tools/video` mantém o fluxo decode/process/encode existente. Módulos separados encapsulam detetor, seguimento por classe/clip/plano e máscaras mosaic/blur. Modelos pedidos indisponíveis ou falhas de tracking abortam a saída.
5. A máscara corre antes de `extract_frames`; legendas e restantes passos conservam a ordem validada. A saída é validada por ffprobe antes da publicação.
6. Eventos de progresso têm no máximo um aviso ao atingir 60 s na etapa; deadline global usa COM-004. Idempotência, cleanup e publicação seguem o padrão de execução existente.

### Revisão assistida (DA-22)

O worker usa SCRFD 2.5G e YOLOv9-t 640 em ONNX Runtime CPU e verifica os bytes antes de abrir cada sessão. O serviço projects confirma os hashes na resposta. A avaliação fica delimitada ao protocolo de primeiro plano de BLUR-006. A descrição dos modelos, origem e limites está em [research.md](research.md).

O vídeo com os efeitos pedidos, exceto a extração terminal, fica em armazenamento temporário privado. A API entrega-o só ao editor que iniciou o pedido. O leitor usa os intervalos reproduzidos para permitir a confirmação. O servidor exige declaração de revisão e reclama atomicamente a revisão identificada. Cada edição manda a lista integral de retângulos ao worker para sobreposição na base automática. A aprovação publica os bytes revistos ou envia essa versão à extração. O prazo inclui revisão. A composição de vários vídeos continua incompatível com a revisão por fonte na mesma execução.

### Project Structure

```text
specs/002-anonymize-video/
  spec.md
  plan.md
  research.md
  data-model.md
  quickstart.md
  contracts/project-api.md
  contracts/video-worker.md
  tasks.md
docs/fase-3/
  relatorio-uc-f3-02.md           # evidência de validação, limitações e revisão
frontend/components/toolbar/
  anonymize-tool.tsx             # opções, preview e confirmação de versão
frontend/lib/
  tool-types.ts                  # tipos de configuração
  mutations/projects.ts          # submissão/estado
frontend/providers/
  project-provider.tsx           # progresso e resultados
apiGateway/routes/projects.js    # forwarding autenticado existente
projects/routes/projects.js      # validação e dispatch de pipeline
projects/controllers/process.js  # execução/commit de resultados existente
projects/controllers/result.js   # validação/publicação do resultado
projects/controllers/project.js  # snapshot e cancelamento
projects/models/
  project.js                     # snapshot da pipeline e metadados existentes
  process.js                     # estado correlacionado da execução
  anonymizationRun.js            # identidade, revisão, estado e quota da execução
projects/utils/
  anonymization.js               # normalização, fingerprint e revalidação
  video.js                       # validação e ordenação de efeitos
  quota.js                       # reserva/liquidação idempotentes
  cacheKey.js                    # fingerprint de fonte e efeitos
Tools/video/
  video_processor.py             # integrar anonimização na pipeline existente
  anonymization.py               # coordenação por classe e segmento
  detection.py                   # interface de deteção
  tracking.py                    # estado por alvo/plano/clip
  masks.py                       # mosaico e desfocagem
  tests/                         # testes unitários de algoritmo e pipeline
  models/README.md               # versões/hashes; pesos ficam fora do Git
  README.md                      # configuração, versões e validação
  tests/fixtures/anonymization/  # fixtures sintéticas anotadas
projects/tests/                  # validação, snapshot, quota e publicação
users/routes/users.js            # reserva/liquidação interna de quota
README.md                        # instruções ao utilizador/operador
```

**Structure Decision**: Alterar os serviços atuais e acrescentar módulos ao worker de vídeo; não criar serviço nem fila nova. Para a modalidade assistida local, usar os modelos fixados por hash em DA-22, sem pesos na imagem; distribuição externa continua sujeita a revisão de licença e proveniência.

**Preview contract**: Reutilizar `preview: true` e `VIDEO_PREVIEW_SECONDS` do worker existente. O resultado de preview é explicitamente parcial, não altera estado/cobrança de exportação e não pode gerar `no_targets`; só o modo `render` integral pode fazê-lo depois de varrer todos os frames com os modelos pedidos operacionais.

## Complexity Tracking

Sem violações constitucionais. A decomposição em detetor, tracking e máscaras é necessária para testar separadamente confiança, reinício por plano/clip e falhas seguras (DA-04).

DA-26 mantém o bloqueio de aprovação e mostra a cobertura de reprodução
calculada a partir dos intervalos do leitor. O teste Chromium cobre o salto
para o fim e a reprodução integral antes de publicar. DA-25 reutiliza os
ensaios assistidos para a demonstração com tempos observados.

DA-28 mantém a informação de atraso persistida por saída e atualiza-a
também na consulta autenticada durante a deteção. Validar o limiar em
integração, incluindo ausência de novas mensagens do worker.
