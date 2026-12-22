# Contrato: worker de vídeo

## Pedido lógico

O worker recebe a mensagem de vídeo já usada pelo projeto, com URI de entrada/saída, ID correlacionado, deadline, modo `render` e a lista ordenada de ferramentas. A anonimização é um passo da lista:

```json
{
  "procedure": "anonymize_video",
  "params": {
    "classes": ["faces"],
    "method": "mosaic",
    "intensity": "high"
  }
}
```

O worker não decide acesso nem quota. Deve rejeitar opções não suportadas e eliminar saída parcial em qualquer erro.

## Comportamento

- Aplicar detetor/tracker/máscara na posição ordenada, com threshold inclusivo 0,65 para início de alvo.
- Reiniciar tracker em fronteira de clip e mudança de plano; continuar os passos posteriores apenas após conclusão segura.
- Reportar progresso da etapa para permitir aviso único aos 60 s; respeitar o deadline global.
- Se o vídeo completo não tiver alvos e os modelos pedidos terminaram normalmente, devolver resultado tipado `no_targets`; não classificar falha como zero alvos.
- Em sucesso, devolver URI temporária e metadados; o orquestrador valida e publica. Preservar presença/ausência de áudio e duração dentro de um fotograma.
- `extract_frames` deve observar frames depois da máscara. A saída final normal continua MP4 H.264/AAC quando existe áudio.

## Correlação e erro

Todas as respostas usam correlation ID da mensagem original. Erros de leitura, modelo, tracking, encode e expiração são distintos internamente e não incluem stack trace/paths na mensagem apresentada ao utilizador. O worker mantém o original intocado e limpa temporários.
