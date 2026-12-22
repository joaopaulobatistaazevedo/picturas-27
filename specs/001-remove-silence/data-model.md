# Modelo de dados: remoção de silêncios

## Opções de análise

### SilenceOptions

| Campo | Tipo/regra | Requisito |
|---|---|---|
| `profile` | `gentle`, `balanced`, `aggressive`; default `balanced` | SIL-001 |
| `background_music` | boolean; default `false` | SIL-009 |
| `threshold_db` | número finito entre −60 e −20 dB | SIL-001 |
| `minimum_ms` | inteiro entre 300 e 5000 ms | SIL-002 |
| `margin_ms` | inteiro entre 0 e 1000 ms | SIL-003 |

Defaults por perfil: gentle (−40 dB, 1000 ms, 250 ms), balanced (−35 dB, 700 ms, 150 ms), aggressive (−30 dB, 400 ms, 80 ms). Não são aceites chaves desconhecidas.

## Entidades persistidas

### SilenceAnalysis

| Campo | Tipo/regra | Descrição |
|---|---|---|
| `_id` | string de pedido `silence-analysis-<UUID>` | Identidade idempotente |
| `owner`, `project`, `video`, `caller` | strings obrigatórias | Proprietário, projeto, vídeo e conta executora |
| `sourceKey` | string obrigatória | Identifica a fonte observada |
| `sourceHash` | string opcional | Hash do conteúdo observado |
| `options` | `SilenceOptions` validado | Configuração usada na análise |
| `requestVersion` | número opcional | Versão de projeto esperada no início |
| `prefix` | fingerprint obrigatório | Efeitos aplicados antes da análise |
| `directory` | caminho temporário obrigatório | Recursos da análise; removidos no settlement |
| `status` | `pending`, `finishing`, `ready`, `failed`, `cancelled` | Ciclo da análise |
| `deadline` | data obrigatória | Limite da análise |
| `quotaDay` | data UTC opcional | Dia da reserva Free |
| `quotaSettled`, `cleaned` | booleanos opcionais | Idempotência de compensação e limpeza |
| `result` | objeto opcional | Sugestões `cuts`, `durationMs`, `reason`, áudio de revisão transitório |
| `metrics` | objeto opcional | `queueTime`, `processingTime` |
| `error` | string opcional | Falha não bem-sucedida |

O registo tem índice por `status` e `deadline`. A análise só fica `ready` depois de o resultado estar validado e a reserva ter sido liquidada.

### SilenceQuota

| Campo | Tipo/regra | Descrição |
|---|---|---|
| `_id` | `user:YYYY-MM-DD` em UTC | Conta e dia |
| `requests` | lista de reservas | Vagas da análise diária Free |
| `requests[].id` | ID de pedido | Idempotência |
| `requests[].expiresAt` | data | Expiração da reserva |
| `requests[].completed` | boolean | Reserva consumida ou ainda pendente |

O limite é 15 análises concluídas/em reserva por conta e dia UTC. Libertar uma reserva pendente não a conta como concluída.

## Revisão e execução no projeto

### ProjectTool

Uma ferramenta `remove_silence` guarda `params.imgId`, `params.analysisId`, `params.cuts`, a revisão opcional `params.intervals` (intervalos e seleção booleana) e `params.confirmLargeCut`. `cuts` contém 1–2000 intervalos inteiros `[startMs,endMs]`, ordenados, disjuntos e dentro de `durationMs`; a seleção tem de coincidir com os intervalos marcados. Remoção total é recusada; acima de 80% exige confirmação explícita.

Os cortes são associados à fonte e ao fingerprint dos passos anteriores. Alterar entrada, opções ou prefixo invalida a revisão. A execução de exportação permanece no pipeline e o resultado por vídeo mantém a gestão existente de `Process`/`Result`.
