# Retoma autónoma da Fase 3

## Instruções do utilizador

- Trabalhar em modo full auto, sem pedir decisões de rotina, até concluir e
  testar remoção de silêncios e anonimização de rostos e matrículas. A
  concatenação pertence à Fase 3 e fica para depois deste ciclo.
- Usar o Spec Kit oficial já configurado para Codex. Aplicar
  `$speckit-constitution` uma vez e, por funcionalidade,
  `$speckit-specify`, `$speckit-clarify`, `$speckit-plan`,
  `$speckit-tasks`, `$speckit-analyze` e `$speckit-implement`.
- Consultar AGENTS.md, o enunciado, os relatórios e MVPs da Fase 1 e os
  documentos locais de seleção, requisitos e arquitetura. Manter referências
  às equipas, critérios de aceitação, decisões e evidências de uso de IA.
- Só fechar cada funcionalidade após testes. Fazer um minirrelatório por
  funcionalidade com alterações, comandos, resultados e limitações.
- Se o contexto se esgotar, registar o progresso real, as instruções acima,
  o próximo ponto de entrada e os testes ainda em falta. Retomar sem pedir
  ao utilizador para repetir estas instruções.

## Remoção de silêncios — UC-F3-01

[Spec Kit e tarefas](../../specs/001-remove-silence/tasks.md).
O código Python deteta pausas no áudio, aplica cortes e verifica sincronismo.
O callback do worker suporta o modo `silence_analysis`. Dois testes novos
validam a correlação, o resultado com áudio e o erro sem áudio, com a
publicação RabbitMQ substituída por um mock. O teste com trim caracteriza
o deslocamento do intervalo pela edição anterior.

Ponto de retoma: `projects/routes/projects.js` recebe as respostas do
worker no caminho de resultados de ficheiro. Desviar análises para um
registo próprio antes desse caminho. Implementar reserva de quota de
análise em users, persistência de revisão por versão e encaminhamento
pelo gateway. Integrar painel, aplicação dos cortes por vídeo e modo
de música. Validar o fluxo e falhas em Compose.

## Anonimização — UC-F3-02

[Spec Kit e tarefas](../../specs/002-anonymize-video/tasks.md).
Criou-se a especificação com origem e cenários, clarificaram-se o limiar,
a análise integral e o aviso de duração, e geraram-se plano e tarefas.
Os scripts de criação, planeamento, tarefas e pré-requisitos foram
executados no projeto. A revisão documental liga os cenários e tarefas
a BLUR-001 a BLUR-008. Falta escolher e ensaiar os modelos reais, implementar
a ferramenta, integrar quotas e editor e validar a cobertura e latência.
A funcionalidade ativa do Spec Kit volta a ser `001-remove-silence`.

Para consultar cada conjunto de artefactos, executar do diretório PictuRAS
`SPECIFY_FEATURE_DIRECTORY=specs/002-anonymize-video SPECIFY_FEATURE_NO_PERSIST=1 .specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks`
e substituir o diretório para consultar UC-F3-01.

## Resultado de regressão

`env PYTHONPATH=/tmp/ras-video-worker-deps:Tools python3 -m pytest -q Tools/video/tests`
passou 88 testes em 31,31 s. O aviso existente do Pillow vem do teste de
legendagem. A pasta temporária contém pika, pytz e python-dotenv. Pode ser
recriada com `uv pip install --target /tmp/ras-video-worker-deps pika==1.3.2 pytz python-dotenv`.
Este ensaio valida o worker local e o callback com mock, sem ensaiar o
broker ou o fluxo do editor.

## Atualização — percurso de análise pelo gateway

O gateway encaminha POST e GET autenticados de `silence-analysis`. O
serviço projects valida acesso, tipo de conta, fonte e versão, guarda
um registo MongoDB pendente e envia a análise ao worker. O consumidor
desvia respostas com o ID de análise, guarda o estado e tenta remover
a área temporária dedicada. A consulta é limitada ao projeto e ao
autor do pedido. A validação sintática dos três ficheiros JS e
`git diff --check` passaram.

Ponto de retoma atualizado: testar o POST/GET no Compose e acrescentar
reserva diária atómica antes de disponibilizar o painel. Corrigir o
envio para obter confirmação do broker e tratar pedidos pendentes que
excedam o prazo. Em seguida ligar revisão e configuração do pipeline,
validando a impressão digital dos passos anteriores no servidor.
O modelo atual guarda o resultado da análise, mas a revisão editável
ainda não tem fluxo de gravação. Os 88 testes referem-se ao worker
antes desta alteração JS. A anonimização mantém o plano anterior.

## Atualização — confirmações, prazo e ambiente Compose

A publicação da análise espera confirmação RabbitMQ e verifica mensagens
sem rota. O consumidor espera pela persistência em MongoDB antes do ACK.
Uma falha de consumo admite uma reentrega. O pedido tem 15 minutos para
terminar. O worker verifica o prazo antes de ler o ficheiro e o
orquestrador ignora resultados expirados.

Passaram 14 testes focados de análise, corte e callback Python, e oito
testes Node do pipeline, extração e lotes na imagem de projects.
O build completo atingiu ENOSPC e foi cancelado. Isso libertou espaço
e a seleção de serviços para vídeo arrancou. O nginx devolveu HTTP 200.
As imagens devem ser reconstruídas seletivamente para apanhar as
alterações mais recentes antes do ensaio POST/GET. Não repetir o build
completo sem verificar espaço. Falta o teste dedicado ao prazo, cuja
escrita inicial falhou com o disco cheio.

## Editor e música de fundo

Existe um painel no editor para iniciar análise, escolher perfil e modo de
música, consultar o estado e editar ou desmarcar intervalos. O servidor
valida análise, fonte e assinatura do prefixo antes de aceitar cortes e
revalida a assinatura na pré-visualização e exportação. O modo de música
usa a deteção de atividade vocal já distribuída com faster-whisper.
Mantêm-se pendentes audição com contexto, recuperação da revisão no painel,
metas com corpus anotado e ensaio completo.

Os 14 testes focados passaram. A primeira compilação seletiva identificou
um erro TypeScript de nulabilidade, corrigido. O segundo build seletivo
de frontend, projects, video_tool e api_gateway usa o log
`/tmp/ras-phase3-build.log`. Não repetir build global. Se o disco encher,
o utilizador autorizou `docker builder prune -af && docker image prune -f`.

A revisão automática rejeitou a proposta de endpoints de quota do users
porque o desenho não autenticava o chamador. O patch foi rejeitado.
A solução a implementar deve autenticar a comunicação de serviço e limitar
cada liquidação ao pedido reservado, com chave de execução e dia UTC.
A anonimização mantém os artefactos do Spec Kit e aguarda implementação.

## Atualização — quota autenticada e exportação real

O build seletivo anterior terminou com sucesso para frontend, gateway,
projects e video_tool. Foi acrescentado INTERNAL_QUOTA_TOKEN a users e
projects, com configuração externa, validação em tempo constante e
rejeição quando indisponível. A quota Free usa reserva atómica por conta,
dia UTC e pedido, com sucesso ou libertação processados por resposta.
O ensaio HTTP interno verificou 401 sem token e 403 com token errado.
O teste unitário verifica também aceitação da credencial correta.

O ensaio via nginx, gateway, projects, RabbitMQ, worker e armazenamento
submete uma conta Free e um vídeo sintético, aguarda a análise, grava a
seleção, exporta e descarrega o ZIP. O primeiro ensaio expôs a diferença
entre os cortes ao nível da amostra e a grelha de fotogramas. Os cortes
passaram a usar limites comuns arredondados à grelha e o áudio é ajustado
à duração de cada segmento. O ensaio repetido verificou duração de vídeo
em torno de 2,3 s e diferença áudio/vídeo até 40 ms. Os 14 testes focados
passaram. Para repetir, executar
`python3 specs/001-remove-silence/tests/gateway_e2e.py` com os serviços
seletivos ativos e INTERNAL_QUOTA_TOKEN configurado para ambos.

Ainda faltam verificar a 15.ª/16.ª análise e concorrência, o fluxo no
navegador e música com amostras anotadas. Falta a audição dos cortes
com contexto e a recuperação da revisão no painel. A anonimização mantém
os artefactos do Spec Kit. O MVP Haar tem limitações que exigem escolher
detetores com pontuação por classe.

## Estado corrente

AGENTS.md exige a sequência Spec Kit em todo o trabalho da Fase 3.
O histórico acima documenta momentos anteriores. Consultar o estado corrente
nas [tarefas de silêncios](../../specs/001-remove-silence/tasks.md) e
nas [tarefas de anonimização](../../specs/002-anonymize-video/tasks.md). Para
concatenação, a lista autoritativa está em
[`specs/003-concatenate-videos/tasks.md`](../../specs/003-concatenate-videos/tasks.md).

### 2026-12-23 — Atualização conjunta UC-F3-02 e UC-F3-03

A [anonimização](../../specs/002-anonymize-video/tasks.md) mantém T003, T012,
T025, T026 e T037 abertas até obter cobertura, desempenho e exportação com
pesos aprovados. A [concatenação](../../specs/003-concatenate-videos/tasks.md)
já tem editor, processamento e testes Compose. Consultar o
[relatório UC-F3-03](relatorio-uc-f3-03.md). A revisão do estudante continua
pendente antes da entrega.

### 2026-12-25 — Revisão, demonstração e próximos passos

- **Silêncios.** O editor conserva a revisão ao falhar ou cancelar uma nova
  análise. As alterações e desmarcações são restauradas após recarregar.
  O ensaio com 2000 pausas registou máximo de 30,4 ms. A avaliação sintética
  de fala com música deu 99,00% de precisão e 97,06% de cobertura.
  Ver [tarefas e comandos](../../specs/001-remove-silence/tasks.md).
- **Anonimização.** A modalidade assistida está integrada. A repetição com
  amostras anotadas verificou 83,18% de cobertura facial em FaceOcc1 e 100%
  de cobertura de matrículas em AGH SRC1. O aviso de atraso também é
  registado na consulta de estado. A meta automática de 98% e a cobertura
  em cenas de rua continuam por demonstrar. Ver [tarefas e comandos](../../specs/002-anonymize-video/tasks.md).
- **Composição.** Mantém-se na solução. Os ensaios incluem seis codecs,
  20 clips, cortes de silêncio antes da junção e preservação de resultados
  após falha parcial. Ver [tarefas e comandos](../../specs/003-concatenate-videos/tasks.md).
- O [guião da demonstração](demo.md) gera HTML com tempos e vídeos sintéticos.
  A demonstração focada nas duas primeiras funcionalidades passou cinco
  cenários no Compose e no Chromium. Passaram 168 testes Python e 37 testes
  Node na última regressão registada.
- O [checklist de fecho](../../AGENTS.md#phase-3-work-remaining) reúne as
  tarefas restantes, incluindo configuração de credenciais, validação em
  checkout limpo, validação do estudante e os três ficheiros da entrega.
  O reenquadramento com keyframes fica como opção para uma avaliação
  posterior. O trabalho atual não depende dessa troca.
