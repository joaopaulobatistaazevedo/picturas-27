# Contrato: pedido de anonimização em projects

Este contrato estende as rotas existentes autenticadas: `POST /:user/:project/process` para exportação e `GET /:user/:project/preview/:img` para preview. O gateway continua a validar JWT e `projects` valida caller, permissão e pertença antes de processar.

## Configuração da ferramenta

```json
{
  "procedure": "anonymize_video",
  "position": 2,
  "params": {
    "classes": ["faces", "plates"],
    "method": "gaussian",
    "intensity": "medium"
  }
}
```

`classes` aceita `faces`, `plates` ou ambos; `method` aceita `mosaic` ou `gaussian`; `intensity` aceita `low`, `medium` ou `high`. Pedido inválido devolve erro de validação antes de reserva/dispatch.

## Validação de início

1. Verificar JWT/caller, permissão de edição e pertença do vídeo.
2. Verificar fonte atual, perfil, codecs e limites existentes.
3. Comparar hash/chave da fonte, opções e fingerprint dos efeitos anteriores com a confirmação.
4. Se relevante mudou, responder conflito de versão sem reservar quota, incluindo indicação para rever e confirmar; mudanças de outros campos não bloqueiam.
5. Reservar idempotentemente segundo COM-003; só depois publicar trabalho.

## Resposta/estado

O estado por resultado contém identidade de execução, status, percentagem, aviso opcional, resultado publicado ou erro seguro. Reenvio da mesma identidade devolve esse estado. Estado `no-targets` só é possível após varrimento integral; não equivale a erro do modelo nem a preview vazia.

Preview usa o modo/limite parcial já existente (`VIDEO_PREVIEW_SECONDS`), não reserva quota de exportação e nunca pode devolver estado integral `no-targets`.

## Segurança e falhas

IDs de utilizador/projeto/fonte não substituem a autorização. Timeout, falha do modelo ou tracking produzem erro, não output. A quota da parcela não publicada é libertada uma única vez; resultados existentes mantêm-se. Respostas tardias não podem alterar execução cancelada/expirada.

## Interface de confirmação e estado da exportação

- `GET /:user/:project/anonymization-export` calcula o custo e devolve a confirmação para os vídeos e efeitos filtrados da pipeline atual.
- `POST /:user/:project/process` aceita `{ "anonymization": { "requestId": "<uuid>", "confirmation": "<token>" } }`. O editor reutiliza o identificador ao repetir o mesmo pedido. A API recusa o arranque enquanto nenhum conjunto de pesos tiver aprovação.
- `GET /:user/:project/anonymization-export/:requestId` devolve estado, aviso, progresso e saída por fonte para a conta que criou a execução. `DELETE` no mesmo recurso cancela os resultados ainda em execução. Uma saída que já entrou em liquidação segue até um estado terminal.
- `uploading` e `settling` são estados de trabalho. O primeiro guarda artefactos ainda invisíveis; o segundo persiste o custo final para repetir a chamada ao serviço de quota depois de um reinício.

## Revisão assistida por fonte (BLUR-010)

Em `review`, o estado inclui `sourceId`, `revision`, `duration` em segundos, `masks`, `counts` e `outcome`. A raiz é `/:user/:project/anonymization-export/:requestId/review/:sourceId`.

- GET na raiz acrescida de `/:revision` entrega o MP4 privado com `Cache-Control: private, no-store`. Requer acesso de edição e a conta iniciadora.
- POST na raiz com `{action:"correct", revision, masks}` substitui a lista de correções. Cada máscara contém `[x,y,width,height,start,end]` com coordenadas normalizadas, origem superior esquerda e segundos no vídeo final. Máximo de 100 retângulos. Lista vazia restaura a base automática. Cada alteração exige nova revisão.
- POST com `{action:"approve", revision, reviewed:true}` aprova o vídeo ou a extração. A declaração é obrigatória. O servidor rejeita revisão obsoleta (409), parâmetros inválidos (422) e pedido de outra conta. A revisão partilha o prazo do lote e a reserva da operação. Cancelar descarta rascunhos pendentes.
