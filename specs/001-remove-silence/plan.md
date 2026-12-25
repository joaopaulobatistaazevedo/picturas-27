# Plano de integração — UC-F3-01

Base 0523102. Aplicar DA-01, 02, 03, 05 e 06 da [arquitetura](../../docs/fase-3/arquitetura.md).

## Percurso técnico
1. Isolar o cálculo em Tools/video/silence.py. Analisar áudio com FFmpeg e devolver sugestões em ms. Testar com faixas sintéticas e reservar avaliação da música para fala anotada.
2. Integrar o pedido assíncrono em video.py e projects. Validar versão e acesso antes de reservar quota em users. Persistir revisões separadas dos resultados.
3. Expor análise e revisão via apiGateway. Integrar o editor em frontend/components/toolbar. Apresentar poupança, contexto e confirmação.
4. Aplicar intervalos confirmados em video_processor.py sobre a linha temporal revista. Validar com ffprobe antes da publicação.

## Constituição
Preservar pedidos sem cortes e extração terminal. Verificar quotas concorrentes, repetição, cancelamento e falhas parciais. Bloquear a entrega até obter evidência de testes e atualizar a documentação operacional.

## Integração implementada e validação restante

O gateway encaminha a análise para projects, que guarda o pedido em MongoDB
e publica com confirmação RabbitMQ. O editor consulta o estado e guarda a
seleção como um passo de vídeo referenciado à análise. O worker verifica
a duração das faixas antes da publicação. O modo com música usa deteção
de atividade vocal. A reserva Free é feita em users através de um endpoint
interno com INTERNAL_QUOTA_TOKEN. O token deve ser provisionado externamente
nos dois serviços. Os limites sob concorrência e a recuperação de falhas
continuam sujeitos aos testes de T004 e T008. Consultar tasks.md para o estado
e a evidência de cada requisito.

## Iteração de verificação com Spec Kit

A análise de consistência encontrou cobertura documental dos 17 requisitos,
mas faltavam medições de voz, editor e concorrência, recuperação da seleção
e compensação no percurso de exportação. Para US1, gerar um corpus de
controlo com anotações por amostra antes de aplicar margens e medir espera
no worker. Para US2, guardar os intervalos revistos e a seleção separadamente
dos cortes enviados ao worker. Para US3, aplicar DA-05 e DA-06 às execuções
com cortes, com liquidação autenticada por saída, manifesto e recuperação
após falha. Preservar o percurso anterior sem cortes. Registar medições
e limites da avaliação em `tasks.md` e no minirrelatório.

DA-23 limita a renderização a 50 linhas, conserva a seleção no conjunto
completo e reaproveita o formato de intervalos já validado pelo servidor.
As gravações validam pelo vídeo alvo. O teste SIL-010 mede no relógio do
Chromium, do clique até um ciclo de pintura após a atualização.
O arranque de users usa a prontidão MongoDB e a política de reinício do
Compose (DA-24). Consultar também o guião de demonstração de DA-25.

Para DA-27, separar o ID do pedido pendente da revisão visível no editor.
Reutilizar DELETE para cancelar e a compensação de quota existente. Verificar
o estado no Chromium e testar respostas tardias no orquestrador.
