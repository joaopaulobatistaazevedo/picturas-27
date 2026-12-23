# Modelo de dados: anonimização de vídeo

## Configuração da etapa

Representada como ferramenta ordenada do projeto (sem coleção autónoma).

### PipelineTool

| Campo | Tipo/regra | Requisito |
|---|---|---|
| `procedure` | enum inclui `anonymize_video` | BLUR-001 |
| `params.classes` | conjunto não vazio de `faces`, `plates` | BLUR-001 |
| `params.method` | `mosaic` ou `gaussian` | BLUR-001 |
| `params.intensity` | `low`, `medium` ou `high` | BLUR-001 |
| `position` | inteiro; único dentro da pipeline | COM-005 |

Parâmetros desconhecidos ou enum inválido são recusados no servidor antes de reservar quota.

## Snapshot de execução

Persistido numa entidade dedicada de execução, separada dos `Process` de etapas do worker.

### AnonymizationRun

| Campo | Tipo/regra | Descrição |
|---|---|---|
| `runId` | string não vazia, única por caller | Identidade idempotente |
| `caller`, `project` | IDs obrigatórios e não nulos | Conta que pediu e projeto |
| `sourceId`, `sourceKey`, `sourceHash` | obrigatórios e não nulos para execução confirmada | Fonte e revisão do conteúdo |
| `prefixFingerprint` | hash não vazio | Efeitos anteriores relevantes |
| `optionsFingerprint` | hash não vazio | Classes, método e intensidade confirmados |
| `projectVersion` | inteiro não negativo | Diagnóstico; alterações não relacionadas não invalidam por si só |
| `quotaReservation` | referência idempotente, não nula depois de reservar | Reserva e dia de quota |
| `status` | enum do ciclo abaixo | Estado da execução |
| `deadline` | timestamp não nulo | Limite de processamento e revisão |
| `progress` | percentagem 0–100 ou evento conhecido | Progresso por resultado |
| `warningSentAt` | timestamp nullable | Garantia de aviso único aos 60 s |
| `outputReference` | URI nullable | Saída publicada apenas após validação |
| `metadata` | objeto nullable | Duração, áudio, contagens/classe e versões dos modelos |
| `error` | código seguro nullable | Falha apresentada sem dados internos |
| `cleanupState` | `pending`, `complete` ou `not_required` | Estado de remoção de temporários |

## Transições

`validated → reserved → queued → processing → uploading → review → uploading → settling → succeeded | no-targets | failed | cancelled | expired`.

- Em `review`, `metadata` guarda base automática, rascunho atual, revisão UUID, duração, máscaras e relatório de deteção. Caminhos internos nunca saem na API. A correção regressa a `queued`, ou restaura a base com nova revisão se a lista estiver vazia. A extração aprovada também passa por `queued`.
- Só há publicação após confirmação da versão validada com ffprobe. A revisão não se aplica a imagens independentes.
- `no-targets` requer análise integral, todos os modelos operacionais e ausência de correção manual; liberta apenas o custo da anonimização. Os outros efeitos aprovados podem produzir saída.
- Falhas de modelo/tracking nunca passam a `succeeded`; apagar temporários e liquidar reserva uma única vez.
- Reenvio com a mesma chave devolve a execução existente; nova intenção explícita cria nova execução sujeita a quota.

## Alvo e segmento (dados transitórios)

### DetectedTarget

| Campo | Regra |
|---|---|
| `class` | enum `faces` ou `plates` |
| `score` | número finito entre 0 e 1; inicia tracking se ≥0,65 |
| `box` | coordenadas finitas; caixa positiva e dentro do frame |
| `timestamp` | instante não negativo e índice de frame válido |
| `trackerState` | estado transitório não publicado |

### TrackedSegment

| Campo | Regra |
|---|---|
| `clip` | ID de clip não vazio |
| `shot` | ID de plano não vazio |
| `targets` | lista não vazia de ocorrências `DetectedTarget` |
| `timestamps` | lista ordenada de instantes não negativos |

O segmento termina na mudança de plano, fronteira de clip ou desaparecimento conforme a regra de tracking escolhida. Dados transitórios não são publicados; conservar apenas métricas necessárias e versão do modelo.
