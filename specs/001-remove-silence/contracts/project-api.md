# Contrato: análise e revisão de silêncios

## Gateway autenticado

O gateway conserva as rotas do projeto e encaminha JWT, caller, versão do projeto e, em projetos partilhados, owner/share:

- `POST /api-gateway/projects/:user/:project/silence-analysis` inicia análise. Body: `{ "video": "<video-id>", "options": { "profile": "balanced", "background_music": false } }`. `X-Project-Version` protege a confirmação inicial e `X-Op-Id` dá identidade idempotente.
- `GET /api-gateway/projects/:user/:project/silence-analysis/:analysis` consulta estado/resultado.
- `DELETE /api-gateway/projects/:user/:project/silence-analysis/:analysis` cancela a análise do caller.
- A seleção confirmada é guardada pela rota de ferramentas existente como `remove_silence` no pipeline do projeto.

O caminho externo exato mantém o prefixo de gateway atual; o serviço `projects` recebe as rotas equivalentes `/:user/:project/silence-analysis[/analysis]`.

## Validação e estado

- Apenas conta Free/Premium com permissão de edição pode iniciar. Confirmar pertença do vídeo, versão de projeto, opções e limites antes de reserva/dispatch.
- `POST` devolve `202` e identidade/estado. Mesma identidade e mesmo pedido devolvem a análise existente; reutilização com conteúdo diferente é conflito.
- `GET` devolve estado; só `ready` contém sugestões e métricas. Uma revisão pronta é recusada com `409` se fonte ou prefixo já não coincidirem.
- `DELETE` termina pedido pendente, remove temporários e liberta uma reserva pendente uma vez.
- Free reserva no máximo 15 análises por conta/dia UTC; Premium não tem esse limite. Preview/análise não consome operação de exportação.

## Revisão de cortes

O editor guarda `imgId`, `analysisId`, intervalos propostos/editados, seleção final e confirmação de remoção superior a 80%. O servidor revalida pertença, análise pronta, opções, fonte, prefixo, ordem/limites e duração; rejeita corte total ou intervalos inválidos antes da exportação.
