# Fase 3 — registo de decisões

Este é o registo canónico das decisões de Fase 3. As descrições detalhadas dos
componentes estão em [arquitetura.md](arquitetura.md). Cada entrada conserva o
ID `DA-nn` e liga alternativas, motivos e consequências para que as escolhas
possam ser revistas sem perder o histórico.

## DA-01 — Partilhar o plano entre pré-visualização, cobrança e exportação

- **Data:** 2026-12-22
- **Requisitos:** COM-001–005, CONCAT-001–007.
- **Contexto:** Uma junção representa uma saída composta, não uma operação repetida em cada fonte. Preview, custo e exportação têm de validar a mesma ordem e conteúdo.
- **Opções consideradas:** Construir a composição no navegador; ou criar no servidor um plano imutável por versão e saída.
- **Decisão:** Usar um plano de servidor partilhado entre preview, reserva de quota e exportação.
- **Porquê:** O servidor precisa de validar fontes e custo, e a repetição da junção por fonte duplicaria custo e resultado.
- **Consequências e riscos:** É necessário adaptar a preview e a chave de cache para incluir fontes ordenadas, versões e passos. O cliente não pode ser a autoridade sobre custo ou elegibilidade.
- **Evidência/seguimento:** Testar preview e exportação com a mesma ordem e plano; confirmar idempotência e custo.

## DA-02 — Executar as ferramentas de vídeo no worker de vídeo

- **Data:** 2026-12-22
- **Requisitos:** COM-002, COM-004, COM-005, SIL-002, SIL-006, SIL-011, SIL-012, BLUR-001–006, BLUR-008, CONCAT-002–004.
- **Contexto:** Cortes, legendagem, anonimização e junção partilham a linha temporal e precisam de preservar a ordem.
- **Opções consideradas:** Criar serviços e filas separados por ferramenta; ou manter as ferramentas de vídeo no worker existente.
- **Decisão:** Manter `video_queue` e separar os algoritmos em módulos dentro de `Tools/video/`.
- **Porquê:** Evita transferir ficheiros intermédios entre serviços e reduz coordenação de filas.
- **Consequências e riscos:** O worker único pode atrasar pedidos curtos e limita a concorrência. Não se pode mover efeitos através de operações que alteram a linha temporal.
- **Evidência/seguimento:** Medir espera e processamento em separado; avaliar réplicas se a carga justificar.

## DA-03 — Separar análise e aplicação de cortes

- **Data:** 2026-12-22
- **Requisitos:** SIL-001–012, COM-001, COM-003.
- **Contexto:** A análise de pausas e a escolha dos cortes têm custos e momentos distintos; o utilizador precisa de rever a seleção.
- **Opções consideradas:** Analisar automaticamente durante a exportação; ou criar análise e revisão explícitas antes de aplicar os cortes.
- **Decisão:** Guardar uma revisão associada à fonte, linha temporal anterior e parâmetros; aplicar apenas os cortes confirmados.
- **Porquê:** Preserva o controlo do utilizador e permite invalidar tempos obsoletos sem cobrar pela análise como exportação.
- **Consequências e riscos:** É necessário validar a revisão contra a fonte e os passos anteriores. Uma nova análise falhada não deve apagar a revisão válida.
- **Evidência/seguimento:** Testar recuperação, invalidação, revisão anterior preservada e cobrança separada.

## DA-04 — Separar deteção, seguimento e aplicação de máscaras

- **Data:** 2026-12-22
- **Requisitos:** BLUR-001–008, COM-004.
- **Contexto:** Deteção, seguimento e máscaras têm estados e critérios de falha diferentes, especialmente em mudanças de plano e fronteiras entre clips.
- **Opções consideradas:** Reutilizar o detetor Haar do MVP; ou usar detetores com pontuação por classe e estado de seguimento por execução.
- **Decisão:** Isolar deteção, seguimento e aplicação; escolher os pesos após ensaios de cobertura e latência em CPU.
- **Porquê:** O MVP Haar não fornece a confiança exigida e o seguimento não pode atravessar inadvertidamente mudanças de plano ou clips.
- **Consequências e riscos:** A escolha final dos modelos depende de evidência; indisponibilidade de um modelo necessário falha a saída em vez de publicar vídeo sem proteção.
- **Evidência/seguimento:** Registar versões e medir cobertura por classe, falsos positivos e latência.

## DA-05 — Reservar e liquidar quota por execução e saída

- **Data:** 2026-12-22
- **Requisitos:** COM-003, COM-004, SIL-007, BLUR-003, BLUR-007, CONCAT-005.
- **Contexto:** Um lote pode ter saídas independentes e compostas, partes do custo que deixam de ser devidas e respostas repetidas.
- **Opções consideradas:** Reembolsar o custo total ao falhar; ou reservar uma vez e liquidar parcelas identificadas por execução, saída e passo.
- **Decisão:** Reservar atomicamente com chave idempotente e liquidar cada parcela uma única vez como consumida ou libertada.
- **Porquê:** Um reembolso total pode devolver operações já consumidas e pedidos concorrentes podem exceder a quota se só houver cobrança no fim.
- **Consequências e riscos:** É preciso persistir intenção, recuperar reservas pendentes e reconciliar após reinícios; o titular da fonte e quem executa podem ser contas diferentes.
- **Evidência/seguimento:** Testar concorrência, repetição, compensação, reinício e liquidação por saída.

## DA-06 — Publicar por saída e manter uma vista coerente do lote

- **Data:** 2026-12-22
- **Requisitos:** COM-004, COM-005, CONCAT-001, CONCAT-005, CONCAT-006, BLUR-007.
- **Contexto:** A publicação atual identifica resultados por imagem/vídeo; uma composição tem várias fontes, e falhas independentes não devem apagar sucessos.
- **Opções consideradas:** Substituir globalmente os resultados pelo token mais recente; ou publicar atomicamente cada saída completa num manifesto do lote.
- **Decisão:** Identificar saídas e fontes explicitamente, registar unidades antes do envio e publicar cada unidade apenas depois de validar todos os seus ficheiros.
- **Porquê:** Uma substituição global pode perder saídas independentes válidas; publicar por saída evita expor composição parcial.
- **Consequências e riscos:** É necessário manter compatibilidade com registos antigos sem lista de fontes, controlar respostas tardias e limpar apenas objetos sem referência.
- **Evidência/seguimento:** Testar falhas parciais, cancelamento, repetição, recuperação após reinício e leitura de resultados anteriores.

## DA-07 — Revalidar a seleção confirmada antes da junção

- **Data:** 2026-12-22
- **Requisitos:** CONCAT-001, CONCAT-005, COM-001, COM-002, COM-003.
- **Contexto:** O projeto pode mudar entre a confirmação da seleção e o início do processamento. Bloquear por qualquer alteração cria fricção; ignorar alterações às fontes pode produzir uma composição inesperada.
- **Opções consideradas:** Rejeitar sempre que muda a versão do projeto; processar sempre o estado confirmado sem revalidar; ou revalidar fontes, ordem, perfil e efeitos relevantes.
- **Decisão:** Revalidar os elementos que afetam a composição. Se permanecerem iguais, continuar apesar de alterações não relacionadas; se uma fonte, ordem ou efeito relevante mudou, recusar antes de cobrar e pedir nova confirmação.
- **Porquê:** Evita bloquear por edições não relacionadas e impede que mudanças relevantes sejam aplicadas sem consentimento.
- **Consequências e riscos:** O servidor precisa de comparar a seleção confirmada com as fontes e efeitos atuais antes da reserva; alterações concorrentes após o início pertencem ao snapshot já validado.
- **Evidência/seguimento:** Testar mudanças não relacionadas, alteração de fonte, reordenação e alteração de efeitos entre confirmação e processamento.

## DA-08 — Revalidar alterações antes de anonimizar

- **Data:** 2026-12-22
- **Requisitos:** BLUR-009, COM-001, COM-002, COM-003, COM-004.
- **Contexto:** A fonte ou os efeitos anteriores podem mudar depois de o utilizador confirmar a configuração de anonimização e antes do início do processamento. Bloquear por qualquer edição do projeto acrescenta fricção; processar uma versão diferente sem avisar pode invalidar a revisão do utilizador.
- **Opções consideradas:** Exigir nova confirmação em qualquer alteração à versão do projeto; processar sempre o snapshot confirmado; ou revalidar a fonte e os efeitos anteriores relevantes e pedir nova confirmação apenas quando estes mudarem.
- **Decisão:** Revalidar a fonte e os efeitos anteriores relevantes antes de reservar quota e iniciar. Se estiverem iguais, continuar apesar de alterações não relacionadas; se mudaram, interromper antes de cobrar e pedir confirmação atualizada.
- **Porquê:** Esta opção reduz interrupções desnecessárias e mantém a confirmação ligada ao vídeo que será efetivamente processado, protegendo a confiança do utilizador sem esconder alterações relevantes.
- **Consequências e riscos:** O servidor precisa de identificar e comparar a revisão da fonte e a configuração/ordem dos efeitos relevantes. Alterações posteriores ao início não alteram o snapshot validado da execução.
- **Evidência/seguimento:** Testar alterações não relacionadas, substituição da fonte e alterações/ordenação de efeitos anteriores entre confirmação e início; verificar que só as alterações relevantes pedem confirmação e não geram cobrança.

## DA-09 — Pré-selecionar detetores CPU sem aprovar pesos antes da avaliação

- **Data:** 2026-12-22
- **Requisitos:** BLUR-001, BLUR-002, BLUR-006, BLUR-008.
- **Contexto:** A anonimização precisa de detetores por classe, scores para o limiar 0,65, cobertura anotada e desempenho CPU. O MVP Haar/contornos não demonstra esses critérios e dependências/pesos têm implicações de licença e distribuição.
- **Opções consideradas:** Reutilizar os detetores Haar/heurísticos do MVP; usar pacote/pesos Ultralytics YOLO sob AGPL-3.0 ou licença Enterprise; pré-selecionar YuNet para faces e LPD-YuNet para matrículas do OpenCV Zoo, ambos ONNX com licenças declaradas MIT/Apache-2.0.
- **Decisão:** Usar YuNet e LPD-YuNet apenas como candidatos iniciais à comparação CPU; não aprovar nem empacotar pesos até medir cobertura por classe com dados anotados próprios/regionalmente relevantes e fixar hashes.
- **Porquê:** Evita herdar o licenciamento AGPL do Ultralytics e permite inferência CPU através de ONNX. A documentação do LPD-YuNet declara treino em matrículas chinesas; esse desfasamento impede usá-lo como detetor de placas europeias sem evidência.
- **Consequências e riscos:** T001 permanece aberta; T012 e T025 não podem fechar a escolha de modelos/dependências. Se os candidatos falharem 98% de cobertura ou 60 s de mediana, avaliar outro modelo ou manter a entrega bloqueada. Confirmar a licença e o hash do artefacto exato antes de distribuição.
- **Evidência/seguimento:** Registar versões, hashes e benchmark em `specs/002-anonymize-video/research.md` e `Tools/video/models/README.md`; comparar pelo menos 100 ocorrências anotadas por classe e completar as cinco medições definidas em T026.

## DA-10 — Aplicar máscaras limitadas à caixa e escalar intensidade por dimensão

- **Data:** 2026-12-22
- **Requisitos:** BLUR-001, BLUR-003, BLUR-004.
- **Contexto:** A máscara deve oferecer mosaico ou desfocagem em três níveis e respeitar caixas parcialmente fora do frame sem modificar pixels fora da região alvo.
- **Opções consideradas:** Aplicar o efeito ao frame inteiro; expandir caixas com uma margem fixa; ou recortar a caixa válida e dimensionar a força relativamente ao seu lado menor.
- **Decisão:** Recortar e limitar a caixa ao frame. Para gaussiana, usar raio mínimo de 2 px e 12%, 20% ou 30% do lado menor. Para mosaico, reduzir cada dimensão a 30%, 20% ou 12% e ampliar por vizinho mais próximo. Menos amostras produzem blocos maiores nos níveis mais fortes.
- **Porquê:** O cálculo relativo adapta os três níveis a rostos/placas de tamanhos diferentes e a caixa limitada impede acesso fora do frame ou alterações fora do alvo.
- **Consequências e riscos:** As frações são parâmetros iniciais de produto, não prova de ilegibilidade/anonymização. Devem ser revistos com exemplos representativos antes de declarar cobertura de privacidade.
- **Evidência/seguimento:** Testes sintéticos confirmam os seis modos, caixas inválidas e preservação de pixels fora da caixa; validar visualmente em dados anotados antes da release.

## DA-11 — Associar deteções entre fotogramas e reiniciar em mudanças de plano

- **Requisitos:** BLUR-003, BLUR-006.
- **Opções consideradas:** Deteção independente por fotograma, associação por sobreposição na mesma classe ou seguimento com um segundo modelo.
- **Decisão:** Usar associação por IoU no mesmo clip e plano. Uma deteção com confiança inferior a 0,65 pode continuar uma trajetória existente, usando a caixa medida. O worker estima cortes pela diferença média entre miniaturas consecutivas.
- **Porquê:** Permite testar continuidade após uma falha breve da deteção sem introduzir uma segunda dependência de inferência.
- **Consequências e seguimento:** O limiar de corte e a janela de associação são provisórios. Um fotograma sem deteção não recebe máscara por previsão. Medir cobertura e falsos positivos em cenas reais antes de disponibilizar a ferramenta.

## DA-12 — Ordenar efeitos temporais e preservar o formato de resposta do worker

- **Requisitos:** BLUR-003, BLUR-004, COM-004, COM-005.
- **Opções consideradas:** Aplicar todos os cortes e velocidades na mesma descodificação ou abrir uma nova etapa quando essa junção inverter a ordem.
- **Decisão:** Separar a descodificação quando houver um efeito temporal depois da anonimização ou um corte depois de uma alteração de velocidade na mesma etapa. Agrupar os efeitos espaciais sempre que possível.
- **Porquê:** O detetor recebe o fotograma no ponto definido na pipeline. O caso comum continua a precisar de uma única passagem sem legendas ou efeitos temporais posteriores.
- **Opções de resposta:** Alterar o estado principal das mensagens ou manter o formato atual e acrescentar o resultado tipado nos metadados. Foi escolhida a segunda opção para preservar os consumidores existentes. A saída da anonimização é preparada num diretório temporário por execução antes de confirmar o prazo e responder.
- **Evidência e limitações:** Há testes de ordem, correlação, zero alvos, falha e expiração. Um preview que depende de um corte posterior pode ainda exigir processar fotogramas anteriores ao excerto final. A ligação do resultado tipado à quota, publicação e recuperação no orquestrador continua pendente.

## DA-13 — Rejeitar os pesos iniciais para exportação e permitir avaliação optativa

- **Requisitos:** BLUR-001, BLUR-003, BLUR-006, BLUR-008, COM-003.
- **Opções consideradas:** Ativar os candidatos depois do ensaio de tempo, experimentar uma resolução de entrada maior, ou restringir os pesos à avaliação.
- **Decisão:** Fixar os pesos por hash para avaliação e manter a exportação desativada. Expor a pré-visualização apenas quando o operador a ativa. O preview usa o mesmo fluxo da ferramenta e uma pasta de trabalho isolada, sem reservar operações de exportação.
- **Porquê:** YuNet e LPD-YuNet falharam a triagem anotada tanto na resolução base como no dobro da resolução. O LPD-YuNet também mascarou zonas no controlo sem matrículas.
- **Consequências e seguimento:** O preview usa um excerto e não serve de garantia de anonimização. A seleção requer outros candidatos e validação em sequências contínuas anotadas. Os resultados de cobertura, falsos positivos e tempo estão no `research.md` da 002.

## DA-14 — Usar o contador diário existente para reservar e liquidar lotes

- **Requisitos:** COM-003, COM-004, BLUR-003, BLUR-007.
- **Opções consideradas:** Contador independente para lotes de anonimização, atualizar quota e recibos em pedidos separados, ou atualizar ambos em conjunto na conta.
- **Decisão:** Guardar as reservas e as suas parcelas na conta do utilizador. Usar uma revisão atómica para coordenar reservas, liquidações e operações antigas sobre o contador diário, e recusar liquidações contraditórias.
- **Porquê:** Permite que reservas concorrentes respeitem o mesmo limite e que um reenvio devolva a decisão anterior sem repetir o débito ou o reembolso.
- **Consequências e seguimento:** A alteração do contador está testada em MongoDB. O orquestrador ainda tem de enviar as reservas e liquidar cada saída, incluindo a libertação das parcelas em falha, cancelamento e expiração.

## DA-15 — Publicar os resultados por fonte após liquidação

- **Requisitos:** BLUR-003, BLUR-005, BLUR-007, BLUR-009, COM-003, COM-004, COM-005.
- **Opções consideradas:** Reutilizar o commit único do lote existente ou guardar execuções e saídas por fonte.
- **Decisão:** Persistir a confirmação e a reserva do lote e associar cada fonte a uma execução com prazo, correlação e estado. Guardar os artefactos no estado de liquidação, sem os mostrar até confirmação da quota. Só uma saída concluída substitui a correspondente fonte na lista de resultados.
- **Porquê:** Uma falha ou cancelamento local não apaga outras saídas nem as versões anteriores. Se a resposta do serviço de quota se perder, a liquidação pode ser repetida com a mesma identidade.
- **Consequências e seguimento:** O cancelamento disputa a transição para liquidação. Uma vez em liquidação, preservar a intenção evita uma cobrança ou devolução contraditória. A publicação continua bloqueada pelo registo vazio de modelos aprovados. Verificar sob RabbitMQ e armazenamento reais antes da release.

## DA-16 — Manter os modelos em avaliação e verificar os hashes no resultado

- **Data:** 2026-12-23.
- **Requisitos:** BLUR-003, BLUR-006, BLUR-008, COM-004.
- **Contexto:** Em seguimento contínuo, o melhor resultado facial no FaceOcc1 cobriu 469/892 alvos. O YOLOv9-t cobriu 513/513 no AGH SRC1, mas apenas 96/248 no PP4AV de Paris com regiões. A configuração por regiões também ultrapassou o orçamento de tempo nas medições concluídas.
- **Opções consideradas:** Aprovar pela sequência mais favorável, usar regiões no runtime, ou manter os detetores apenas em avaliação e retomar com pesos mais robustos.
- **Decisão:** Manter as listas de produção vazias. Sempre que houver pesos aprovados, o serviço projects guarda os hashes esperados com a execução e aceita a resposta apenas se a contagem abranger as classes pedidas e se os hashes declarados pelo worker forem os da execução.
- **Porquê:** O bom resultado num cenário restrito não demonstra cobertura geral. A verificação elimina a publicação de respostas incoerentes ou produzidas com uma versão diferente.
- **Consequências e seguimento:** O preview de avaliação continua independente da exportação. A validação final requer detetores aprovados nos ensaios e revisão independente. Ver também DA-09 e DA-13.

## DA-17 — Não promover EULPR sem avaliação reproduzível

- **Data:** 2026-12-23.
- **Requisitos:** BLUR-006, BLUR-008, COM-002.
- **Contexto:** Na procura de candidatos para matrículas europeias foi encontrado o EULPR, baseado em YOLOv12n. O model card anuncia 100% de deteção e 7,6 FPS, mas não descreve o tamanho/composição do conjunto de teste, IoU, limiar, falsos positivos, hardware ou protocolo que sustenta os números. A licença é uma variante Modified MIT com condição adicional para produtos de grande escala; a licença/proveniência do dataset e dos pesos precisa de confirmação independente.
- **Opções consideradas:** Adotar os resultados publicados como evidência; ou manter o modelo fora do runtime até fixar o artefacto e reproduzir a avaliação nos dados e critérios deste projeto.
- **Decisão:** Não baixar nem promover o candidato nesta execução; considerar a alegação insuficiente para T003/T026 e manter a exportação fechada.
- **Porquê:** Uma alegação agregada sem protocolo e sem falsos positivos não demonstra cobertura ≥98% por ocorrência com IoU ≥0,5, nem o limite de CPU do projeto. A resolução de licença e proveniência também não está concluída.
- **Consequências e seguimento:** Se voltar a ser considerado, registar revisão exata, hash, licenças do código, peso e dataset, depois executar a avaliação PP4AV/contínua e cinco corridas CPU. A triagem pública não altera os pesos aprovados nem os critérios. Ver [research.md](../../specs/002-anonymize-video/research.md).

## DA-18 — Avaliar EULPR localmente sem aprovar o candidato

- **Data:** 2026-12-23.
- **Requisitos:** BLUR-006, BLUR-008, COM-002.
- **Contexto:** Após autorização para descarregar recursos públicos, foi fixado o EULPR YOLOv12n pelo SHA-256 `e1847e05deb8da3392b9a3a03b17b7ef0458e76609792ee631bcfecfb2a7b010`. A triagem reproduzível em 66 imagens PP4AV de Paris (102 rostos, 248 matrículas) obteve 0/248 correspondências de matrícula com score ≥0,65 e IoU ≥0,5, com 71 deteções sem correspondência. A metadata ONNX declara AGPL-3.0, em conflito com a licença Modified MIT descrita pelo repositório do candidato.
- **Opções consideradas:** Usar as métricas publicadas pelo candidato; descarregá-lo e avaliá-lo apenas em dados locais; ou descartar a avaliação. A primeira opção não tem protocolo verificável; a última não produziria evidência local.
- **Decisão:** Avaliar os pesos apenas como candidato de investigação e rejeitá-los para runtime/exportação. Manter `APPROVED` vazio e não alterar os critérios de cobertura, falsos positivos ou tempo.
- **Porquê:** O resultado não atinge cobertura mínima e a divergência de licença impede assumir que os pesos são distribuíveis. A amostra de imagens também não demonstra desempenho de tracking contínuo nem o orçamento de vídeo.
- **Consequências e riscos:** Apenas 66 imagens foram extraídas por pedidos HTTP Range do arquivo PP4AV; o ZIP completo de imagens não foi descarregado. Modelo e dados permanecem fora do Git e não são redistribuídos. Conservar a triagem anterior DA-17 como decisão válida à data em que foi tomada; DA-18 regista a autorização e a evidência posteriores.
- **Evidência/seguimento:** Resultado e comando reproduzível em [research.md](../../specs/002-anonymize-video/research.md). Qualquer candidato futuro exige licenças/proveniência resolvidas, sequência contínua anotada e cinco medições CPU antes de aprovar.

## DA-19 — Rejeitar novos candidatos que falharam a triagem anotada

- **Data:** 2026-12-23.
- **Requisitos:** BLUR-006, BLUR-008, COM-002.
- **Contexto:** Após a pergunta sobre concluir o restante, foram avaliados dois candidatos faciais RetinaFace ONNX e o RF-DETR-Large ONNX para matrículas. A RetinaFace MobileNetV2 cobriu 734/892 rostos no FaceOcc1 (82,29%), mas 35/102 rostos na amostra PP4AV de Paris (34,31%); dobrar a resolução reduziu FaceOcc1 para 546/892. RetinaFace ResNet34 cobriu 559/892 no FaceOcc1 (62,67%). RF-DETR cobriu 28/248 matrículas PP4AV (11,29%).
- **Opções consideradas:** Adotar os modelos pelo resultado mais favorável de uma sequência; usar maior resolução ou variante mais pesada; ou rejeitar candidatos que não demonstrem a cobertura requerida em dados de domínio e manter o gate fechado.
- **Decisão:** Rejeitar todos estes candidatos para o runtime. Manter os pesos apenas em avaliação fora do Git e não alterar `APPROVED`.
- **Porquê:** Nenhum candidato demonstra 98% de cobertura por classe. Resultados positivos apenas numa sequência controlada não provam generalização. A documentação pública indica WIDER Face como origem do RetinaFace, cuja licença deve ser conciliada com o uso dos pesos; o modelo RF-DETR tem licença Apache declarada, mas o próprio card descreve dados de treino CC-BY-NC/sintéticos, enquanto a API dos datasets associados declara CC-BY-4.0. Essa discrepância requer revisão antes de distribuição.
- **Consequências e riscos:** A funcionalidade permanece não aprovada para exportação. Os tempos destas triagens não são o benchmark de aceitação de 20 s/720p/30 fps com as duas classes; não permitem concluir BLUR-008.
- **Evidência/seguimento:** Métricas, hashes, ambiente e ressalvas em [research.md](../../specs/002-anonymize-video/research.md). Prosseguir apenas com modelos/licenças e dados de validação adequados; não relaxar os critérios de cobertura.

## DA-20 — Integrar a composição com a quota e os resultados existentes

- **Data** 2026-12-23. **Âmbito** UC-F3-03, REQ-F3-CONCAT-001–007 e REQ-F3-COM-001–005.
- **Contexto** O lote pode produzir uma composição, fotogramas e saídas independentes. As ferramentas anteriores já fornecem quota por execução e transferência ZIP.
- **Opções e motivos** Criar uma coleção de reservas exigiria coordenar duas contagens diárias. Reutilizou-se a reserva atómica de `users` com uma unidade por saída paga, identificada pela primeira fonte disjunta dentro da execução. Guardar as saídas no documento da execução permite registar o lote antes do envio e publicar por transição condicional. Registos soltos exigiriam uma barreira de publicação adicional.
- **Normalização** A cópia direta de streams exige formatos idênticos. Codificar e arredondar cada segmento isoladamente pode acumular erros. O grafo FFmpeg normaliza cada fonte, arredonda fronteiras cumulativas e codifica a composição uma vez. Os efeitos anteriores e posteriores podem exigir passagens adicionais. O pico de recursos cresce com o número de entradas.
- **Compatibilidade** A consulta GET com `X-Run-Id` devolve estado JSON. Sem esse cabeçalho mantém o ZIP para os clientes existentes. A pré-visualização usa o plano guardado e armazenamento isolado. O custo é uma junção mais os efeitos de cada entrada e os efeitos da composição uma vez. O cancelamento impede publicação tardia. Uma liquidação já iniciada é reconciliada pela mesma identidade para evitar débitos ambíguos.
- **Evidência** DA-01 e DA-07 correspondem aos testes de seleção, confirmação e preview. DA-02 cobre a fila e os ensaios FFmpeg. DA-03 conserva a revisão prévia de cortes. DA-04 mantém o bloqueio de anonimização sem modelos aprovados. DA-05 e DA-06 correspondem a quota, idempotência, publicação parcial e expiração. Ver [ensaios](../../specs/003-concatenate-videos/tasks.md) e [relatório](relatorio-uc-f3-03.md).

## DA-21 — Avaliar deteção conjunta, tamanho dos alvos e seguimento em oclusões

- **Data** 2026-12-23. **Âmbito** UC-F3-02, REQ-F3-BLUR-002/003/006/008.
- **Contexto** O utilizador pediu outra tentativa de atingir os mínimos antes de rever os requisitos.
- **Opções** Um detetor conjunto reduz inferências repetidas. Modelos específicos com grelhas ampliam alvos pequenos e aumentam o trabalho. O fluxo ótico pode prolongar uma máscara ao perder o alvo, com risco de desvio. Baixar a meta para 80% continuaria a deixar a amostra de Paris abaixo da meta nas duas classes.
- **Decisão e motivo** Manter as variantes no avaliador. A melhoria de 63 ocorrências em FaceOcc1 e o aumento de cobertura de matrículas para 66,53% em Paris não demonstram os 98% exigidos. Não retirar alvos pequenos do denominador nem aprovar pesos com base numa única sequência.
- **Consequências** A exportação continua bloqueada. Para uma eventual modalidade assistida, propor revisão do vídeo completo, correção de máscaras e confirmação antes da publicação. Essa mudança exige critérios próprios e não garante anonimização automática.
- **Evidência** [Medições e versões](../../specs/002-anonymize-video/research.md) e [tarefas](../../specs/002-anonymize-video/tasks.md).

## DA-22 — Anonimização assistida e revisão de cada vídeo

- **Data** 2026-12-23. UC-F3-02, REQ-F3-BLUR-002, 003, 006, 008 e 010.
- **Opções** Manter a exportação bloqueada a 98%, reduzir o limiar e publicar automaticamente ou exigir revisão integral com correções. Os resultados de DA-21 mostram demasiadas omissões para publicação automática. O utilizador aceitou a terceira opção e os novos mínimos.
- **Critérios** Manter 98% como objetivo. Para assistência académica local, exigir 80% por classe nas sequências contínuas de primeiro plano definidas na especificação. Manter a amostra de rua como diagnóstico separado. Admitir mediana até 120 s para 20 s a 720p30 em CPU e avisar aos 60 s. A margem permite executar os dois modelos no worker existente.
- **Modelos** SCRFD 2.5G a 640 com fluxo ótico até 12 fotogramas recupera falhas curtas. YOLOv9-t 640 cobre as matrículas de AGH SRC1 sem o custo de grelhas. Manter 0,65 para iniciar cada seguimento. Pesos externos verificados por hash. A aceitação técnica local não autoriza distribuição dos pesos.
- **Correções** Sobrepor retângulos opacos temporizados à base automática preserva as proteções iniciais e permite retirar correções sem acumular recodificações. Limitar a 100 por vídeo para limitar o tamanho dos filtros. O iniciador confirma cada revisão privada, mesmo com zero deteções. A extração só lê a versão aprovada. A correção manual usa a operação reservada, sem custo extra por revisão. Sem máscaras finais, devolver essa operação.
- **Limites** O servidor valida identidade e declaração expressa. O leitor verifica os intervalos reproduzidos, sem poder comprovar atenção humana. As duas sequências conhecidas não validam novos ambientes. Manter a proteção existente contra junção na mesma execução até haver revisão da composição.
- **Evidência** [Ensaios e limitações](../../specs/002-anonymize-video/research.md) e [execuções](../../specs/002-anonymize-video/tasks.md). A modalidade assistida local cobriu 731/892 rostos no FaceOcc1 (81,95%) e 513/513 matrículas no AGH SRC1 (100%). A repetição Compose registou 59,375 / 59,085 / 59,000 / 58,921 / 59,230 s (mediana 59,085 s), sem máscaras no controlo; host Intel Core i7-13650HX, 20 CPUs online, OpenCV 4.12.0 e ONNX Runtime 1.32.0. O Compose confirmou hashes, revisão no Chromium, correções, aprovação, publicação exata, extração, isolamento por conta e cancelamento/reembolso. A medição anterior de 58,478 s fica como evidência histórica. Estes resultados não demonstram generalização nem removem o gate de licença/proveniência e revisão humana independente.

## DA-23 — Revisão paginada de silêncios e seleção persistida

- **Data** 2026-12-25. REQ-F3-SIL-004, 005, 008 e 010.
- **Contexto** O editor excedeu 100 ms numa corrida isolada com 2000 pausas. A gravação omitia as desmarcações, apesar de a API já aceitar os intervalos revistos e a seleção.
- **Opções** Manter as 2000 linhas memoizadas conserva o scroll único, mas não limita o trabalho de renderização. A virtualização conserva scroll contínuo, com mais código de foco e navegação. Páginas de 50 linhas com acesso direto limitam a renderização e mantêm controlos nativos.
- **Decisão** Paginar listas longas, guardar os intervalos com a seleção e validar pelo vídeo na gravação. Para dados antigos, recuperar os cortes guardados. O worker recebe os cortes selecionados no formato anterior.
- **Evidência** Testar desmarcação e edição preservadas após recarregar, navegação até à pausa 2000 e 30 medições entre clique e pintura no Chromium.

## DA-24 — Arranque de users após disponibilidade do MongoDB

- **Data** 2026-12-25. REQ-F3-COM-004.
- **Contexto** Na retoma do Compose, users ficou com o nodemon ativo após falha do processo, e o registo devolveu HTTP 500 até reinício manual.
- **Opções** Envolver a ligação MongoDB numa nova rotina de retentativas ou usar o health check e a política de reinício que o Compose já tem. O segundo caminho preserva a execução local e delega o reinício ao runtime. Para evitar pedidos no intervalo entre arranque e prontidão, acrescenta-se um health check próprio.
- **Decisão** Esperar pelo health check e usar `nodemon --exitcrash`, para o erro do processo ativar `restart: on-failure`. O endpoint de saúde devolve 204 apenas com ligação à base e o Compose pode aguardar por ele. Uma falha da base continua a indisponibilizar operações que dependem dela.
- **Evidência** Validar configuração, estado dos serviços e registo de contas pelos ensaios HTTPS.

## DA-25 — Demonstração reproduzível com métricas e resultados

- **Data** 2026-12-25. REQ-F3-SIL-010/011, REQ-F3-BLUR-006/008 e REQ-F3-CONCAT-001–007.
- **Opções** Preparar vídeo gravado, repetir comandos manualmente ou reutilizar os ensaios num único guião. A execução guiada preserva as asserções e mede o ambiente presente; um relatório prévio continua disponível quando o processamento não cabe no tempo da defesa.
- **Decisão** Mostrar tempos observados, vídeos sintéticos e veredictos no terminal e num HTML local. Separar tempos do worker, fila, navegador e duração total do ensaio. Ensaios positivos de anonimização usam caminhos locais opcionais e mantêm os rascunhos privados.
- **Evidência** Executar o guião completo, verificar os vídeos e documentar os dados de controlo. A demonstração de concatenação verifica heterogeneidade, limite Premium e isolamento de falha parcial.

## DA-26 — Progresso de reprodução na revisão assistida

- **Data** 2026-12-25. REQ-F3-BLUR-010.
- **Opções** Manter apenas a confirmação desativada, mostrar a posição atual do leitor ou apresentar a percentagem realmente reproduzida. Usar a posição atual daria a impressão de revisão completa após um salto para o fim.
- **Decisão** Mostrar a cobertura dos intervalos reproduzidos, atualizada também no fim do vídeo. Manter a confirmação dependente de um intervalo contínuo que cubra o vídeo, incluindo a tolerância anterior. Uma nova revisão volta a exigir reprodução.
- **Evidência** O teste Chromium começa junto ao fim de um rascunho corrigido, confirma o bloqueio, volta ao início e só aprova depois de o indicador chegar a 100%.

## DA-27 — Preservar a revisão durante análise de silêncios

- **Data** 2026-12-25. REQ-F3-SIL-005, 007 e 008.
- **Contexto** O editor apagava da interface a revisão anterior ao pedir uma análise, ainda que o novo pedido falhasse. A API já permitia cancelar um pedido pendente e libertar a reserva.
- **Opções** Recarregar a revisão depois de uma falha envolve um pedido extra. Manter a revisão mostrada em paralelo com o pedido pendente permite recuperá-la sem rede e evita aceitar um resultado de outro vídeo após navegação.
- **Decisão** Separar o pedido pendente da revisão e disponibilizar cancelamento no editor. Substituir as pausas só quando uma nova análise termina com sucesso. Uma falha transitória de consulta pode ser repetida. Um erro definitivo termina a consulta e mantém a revisão.
- **Evidência** Chromium com falha e cancelamento simulados. A integração de projetos testa autorização, libertação de quota, limpeza e resposta tardia sobre MongoDB.

## DA-28 — Mostrar atraso da anonimização mesmo sem mensagens de progresso

- **Data** 2026-12-25. REQ-F3-BLUR-005 e REQ-F3-COM-004.
- **Contexto** Se o worker deixasse de emitir progresso após começar a deteção, o aviso de 60 segundos só aparecia quando chegasse outra mensagem.
- **Opções** Criar um temporizador dedicado ou aplicar a transição condicional na consulta de estado que o cliente já faz. O temporizador mantém trabalho adicional no servidor e precisa de sobreviver a reinícios.
- **Decisão** Usar também a consulta autenticada para registar atomicamente o aviso de uma etapa ativa aos 60 segundos. Manter a via de progresso e a condição de aviso ainda não registado.
- **Evidência** Teste de integração a 59 segundos sem aviso, após o limiar sem nova mensagem de progresso, e repetição sem alteração do instante do aviso.

## Modelo para decisões futuras

```markdown
## DA-nn — Título da decisão
- **Data:** YYYY-MM-DD
- **Requisitos:** REQ-F3-...
- **Contexto:** problema e restrições observadas.
- **Opções consideradas:** alternativas viáveis e seus trade-offs.
- **Decisão:** opção escolhida.
- **Porquê:** valor e critérios que determinaram a escolha.
- **Consequências e riscos:** impactos, custos e limitações.
- **Evidência/seguimento:** teste, medição ou revisão necessária.
```
