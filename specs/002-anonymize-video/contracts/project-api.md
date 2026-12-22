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
