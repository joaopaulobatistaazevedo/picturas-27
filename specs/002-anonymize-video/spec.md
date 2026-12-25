# Feature Specification: Anonimizar rostos e matrículas

**Feature Branch**: `002-anonymize-video`

**Created**: 2026-12-22

**Status**: Draft.

**Implementação**: modalidade assistida local concluída. A aceitação global e
o release continuam pendentes, como detalhado em DA-22.

**Input**: User description: "002 annymize-video"

**Origem**: PL2-G6/UC-VID-003. Esta revisão aplica REQ-F3-BLUR-001 a 010 e REQ-F3-COM-001 a 005 de [docs/fase-3/requisitos.md](../../docs/fase-3/requisitos.md).

**Gate de modelos** A DA-22 aceita os hashes indicados apenas para ensaio académico local com revisão assistida. A disponibilização externa continua condicionada à validação da licença dos pesos e à revisão independente.

## Clarifications

### Session 2026-12-22

- **DA-08 — Alteração entre confirmação e processamento:** Antes de reservar quota, o servidor revalida a fonte e os efeitos anteriores relevantes para a anonimização. Se esses elementos não mudaram, alterações não relacionadas no projeto não bloqueiam a execução. Se a fonte, a ordem ou um efeito relevante mudou, o pedido é interrompido sem cobrança e o editor pede ao utilizador que confirme a configuração atualizada. A execução iniciada usa o snapshot validado.

## User Scenarios & Testing

### User Story 1 - Configurar e pré-visualizar a anonimização (Priority: P1)

Um editor autorizado seleciona um vídeo do seu projeto, escolhe se quer ocultar rostos, matrículas ou ambos, e escolhe mosaico ou desfocagem gaussiana com intensidade baixa, média ou alta. Antes de aplicar o lote, revê uma pré-visualização representativa da linha temporal editada.

**Why this priority**: O utilizador precisa de indicar que informação quer ocultar e avaliar a aparência da máscara antes de gastar operações de exportação.

**Independent Test**: Num vídeo de teste que contém rostos e matrículas, aplicar cada classe separadamente e ambas em conjunto. Verificar que só as classes selecionadas são ocultadas, que cada máscara tem o estilo e intensidade escolhidos e que combinações inválidas são recusadas.

**Acceptance Scenarios**:

1. **Given** um editor autorizado e um vídeo válido no projeto, **When** seleciona rostos, **Then** a pré-visualização oculta rostos e deixa visíveis as matrículas.
2. **Given** um vídeo com ambas as classes, **When** seleciona apenas matrículas, **Then** as matrículas ficam ocultas e os rostos não recebem máscara.
3. **Given** um vídeo com ambas as classes, **When** seleciona ambos os alvos, um estilo de máscara e uma intensidade, **Then** a pré-visualização apresenta as duas classes com a configuração pedida.
4. **Given** seleção de alvos vazia ou uma opção desconhecida, **When** o utilizador tenta continuar, **Then** o sistema recusa o pedido antes de iniciar processamento ou cobrar.
5. **Given** uma pré-visualização parcial sem deteções, **When** o utilizador consulta o estado, **Then** o sistema não declara que o vídeo integral não contém alvos.

---

### User Story 2 - Ocultar alvos em movimento no vídeo completo (Priority: P1)

O editor aplica a configuração ao vídeo completo. As máscaras acompanham os alvos em movimento, começam apenas quando a confiança da deteção atinge o limiar e não continuam indevidamente após uma mudança de plano ou para outro clip.

**Why this priority**: A privacidade depende de cobrir o alvo durante todo o período em que aparece, não apenas no primeiro fotograma.

**Independent Test**: Usar vídeos anotados com rostos e matrículas em movimento, mudanças de plano, fronteiras entre clips e áudio presente/ausente. Verificar cobertura fotograma a fotograma, duração, áudio e extração de fotogramas.

**Acceptance Scenarios**:

1. **Given** uma deteção com confiança 0,64, **When** o sistema avalia o início do seguimento, **Then** não inicia uma máscara para esse alvo.
2. **Given** uma deteção com confiança 0,65, **When** o sistema avalia o início do seguimento, **Then** inicia a máscara e acompanha o alvo até este sair de cena.
3. **Given** um alvo acompanhado e uma mudança de plano ou fronteira de clip, **When** começa o novo segmento, **Then** o seguimento anterior é reiniciado e uma máscara só começa após uma deteção elegível no novo segmento.
4. **Given** um vídeo com áudio ou sem áudio, **When** a anonimização termina, **Then** a duração difere da entrada em, no máximo, um fotograma e a saída conserva a presença ou ausência de áudio.
5. **Given** uma extração de fotogramas posterior à anonimização, **When** são publicados os fotogramas, **Then** cada fotograma extraído mostra as mesmas máscaras que o vídeo nesse instante.

---

### User Story 3 - Tratar ausência de alvos, falhas e execução do lote (Priority: P1)

O editor recebe progresso e um resultado final por vídeo. Uma análise completa sem alvos pode prosseguir com os outros efeitos do lote, mas uma falha de deteção não pode publicar vídeo sem proteção. Uma repetição recupera a execução original sem cobrar ou publicar duas vezes.

**Why this priority**: Estados claros e resultados recuperáveis protegem a privacidade e evitam custos duplicados ou perda de saídas independentes.

**Independent Test**: Executar um lote com deteção válida, vídeo sem alvos, falha de modelo, falha parcial noutro vídeo, reenvio do mesmo pedido, cancelamento e resposta tardia; verificar estados, resultados e quota.

**Acceptance Scenarios**:

1. **Given** a análise completa de um vídeo sem alvos nem correções manuais e outros efeitos válidos no lote, **When** o resultado termina, **Then** o editor é avisado, apenas a operação de anonimização desse vídeo é devolvida e os outros efeitos podem ser publicados.
2. **Given** uma falha do modelo ou do seguimento num vídeo, **When** o lote termina, **Then** não é publicado um resultado desse vídeo sem proteção e saídas independentes bem-sucedidas podem ser conservadas.
3. **Given** uma etapa de anonimização que continua ativa, **When** atinge 60 segundos desde o início dessa etapa, **Then** o editor recebe um aviso uma única vez; aos 59 segundos não recebe esse aviso.
4. **Given** um pedido reenviado com a mesma identidade, **When** o processamento está ativo ou concluído, **Then** o sistema devolve o estado ou resultado dessa execução sem duplicar cobrança ou saída.
5. **Given** quota insuficiente, cancelamento ou expiração, **When** o lote não pode concluir um resultado, **Then** a quota reservada para o resultado não publicado é libertada uma única vez, temporários são removidos e resultados anteriores são preservados.

### Edge Cases

- Seleção de nenhuma classe, classe desconhecida, estilo ou intensidade inválidos.
- Vídeo sem faixa de vídeo, formato, codec, duração, tamanho ou resolução fora dos limites do perfil.
- Deteção abaixo ou exatamente no limiar de 0,65; alvo a sair da imagem; oclusão; mudança de plano; mudança de clip; e deteção falsa no vídeo de controlo sem alvos.
- Uma das classes pedidas está ausente, embora a outra esteja presente.
- Pré-visualização sem deteções seguida de deteções no vídeo integral; deteção integral sem alvos; falha ou indisponibilidade de apenas um dos modelos pedidos.
- Áudio ausente ou presente, e vídeo com taxa de fotogramas ou duração diferente entre fontes do projeto.
- Extração de fotogramas antes da anonimização, não terminal ou repetida no pipeline.
- Pedido repetido, cancelamento, expiração, resposta tardia, falha após reserva e falha de um vídeo num lote com saídas independentes.
- Mudança da fonte ou de efeitos anteriores entre confirmação e processamento.

## Requirements

### Functional Requirements

- **REQ-F3-BLUR-001**: O sistema MUST permitir selecionar rostos, matrículas ou ambas as classes, e escolher mosaico ou desfocagem gaussiana com intensidade baixa, média ou alta. MUST recusar seleção vazia e opções desconhecidas antes do processamento. Num vídeo com ambas as classes, MUST aplicar máscara apenas às classes selecionadas.
- **REQ-F3-BLUR-002**: O sistema MUST iniciar seguimento apenas com confiança de deteção igual ou superior a 0,65, por classe. Uma pontuação de 0,64 MUST não iniciar uma máscara e 0,65 MUST iniciar. A máscara MUST acompanhar o alvo nos fotogramas em que permanece visível; o seguimento MUST ser reiniciado em mudanças de plano e fronteiras entre clips.
- **REQ-F3-BLUR-003**: Só depois da análise integral com todos os modelos pedidos operacionais, zero alvos MUST gerar aviso e, se o editor não acrescentar máscaras, devolução de apenas uma operação de anonimização para esse vídeo; outros efeitos válidos podem prosseguir. Uma falha do detetor ou do seguimento MUST falhar esse resultado e impedir a publicação de vídeo sem proteção. Uma pré-visualização parcial MUST não ser tratada como prova de zero alvos.
- **REQ-F3-BLUR-004**: A saída MUST conservar a duração dentro de um fotograma e conservar a presença ou ausência de áudio. As máscaras MUST ser aplicadas antes da extração de fotogramas. Fotogramas extraídos de uma saída anonimizada MUST mostrar as mesmas máscaras visíveis no vídeo no mesmo instante.
- **REQ-F3-BLUR-005**: Se a etapa de anonimização continuar ativa aos 60 segundos desde o início dessa etapa, o editor MUST receber exatamente um aviso. Aos 59 segundos não deve haver aviso. Ao atingir o tempo máximo configurado, o sistema MUST aplicar COM-004.
- **REQ-F3-BLUR-006**: A avaliação MUST abranger pelo menos 100 alvos anotados por classe, contando cada ocorrência por fotograma. Cada ocorrência e deteção MUST participar em, no máximo, uma correspondência; uma correspondência exige interseção sobre união de pelo menos 0,5. A cobertura mínima MUST ser 80% por classe. Falsos positivos MUST ser contados separadamente e um vídeo de controlo sem alvos MUST produzir zero máscaras.
- **REQ-F3-BLUR-007**: Reenviar a mesma identidade de execução MUST devolver o estado ou resultado dessa execução. Uma nova execução explicitamente solicitada com opções iguais MUST processar de novo e aplicar COM-003 e BLUR-003.
- **REQ-F3-BLUR-008**: Em CPU, processar 20 segundos de vídeo 720p a 30 fps com ambas as classes selecionadas MUST demorar no máximo 120 segundos, excluindo o tempo em fila. O ficheiro completo publicado MUST poder ser reproduzido no projeto.
- **REQ-F3-BLUR-009**: Antes de reservar quota e iniciar, o sistema MUST revalidar a revisão da fonte e os efeitos anteriores relevantes para a anonimização. Alterações não relacionadas MUST não bloquear o pedido. Se a fonte, a ordem ou um efeito relevante mudou desde a confirmação, o sistema MUST interromper sem cobrar e pedir confirmação atualizada; uma execução iniciada MUST usar o snapshot validado.
- **REQ-F3-BLUR-010**: Cada vídeo fica privado até revisão integral e confirmação explícita pelo editor que iniciou o pedido. A revisão inclui os casos sem deteções. O editor pode desenhar máscaras opacas adicionais por intervalo, removê-las e rever a versão corrigida. Uma alteração invalida a aprovação anterior. Apenas o ficheiro revisto pode ser publicado ou usado em extração terminal. Cancelamento e expiração libertam reservas sem publicar rascunhos.
- **REQ-F3-COM-001**: O sistema MUST validar acesso de edição e pertença de cada vídeo ao projeto antes de iniciar. Utilizadores anónimos e IDs externos MUST ser recusados sem processamento, alteração de resultados ou cobrança. Num lote misto, fotografias MUST receber apenas efeitos de imagem aplicáveis e MUST ser ignoradas pela anonimização de vídeo.
- **REQ-F3-COM-002**: O sistema MUST validar cada fonte na submissão e novamente antes de processar. Aceitar MP4 (`.mp4`), MOV (`.mov`) e WebM (`.webm`) com codec de vídeo `h264`, `hevc`, `vp8`, `vp9`, `av1` ou `mpeg4`, em combinações legíveis pelo PictuRAS. Free MUST respeitar 60 segundos, 100 MB e 1920×1080; Premium, 600 segundos, 1024 MB e 3840×2160, segundo os limites configurados. Valores acima do limite MUST ser recusados.
- **REQ-F3-COM-003**: O sistema MUST calcular o custo antes do arranque e cobrar uma operação por efeito aplicado por vídeo. Quota insuficiente MUST recusar o lote inteiro antes de iniciar. Reenvio da mesma execução MUST não duplicar débitos ou resultados. Análise ou pré-visualização MUST não consumir operações de exportação.
- **REQ-F3-COM-004**: O sistema MUST apresentar progresso e estado final por resultado. Em erro, cancelamento ou expiração, MUST remover temporários e libertar uma única vez a quota de resultados não publicados; MUST ignorar respostas tardias. MUST conservar originais, resultados anteriores e saídas independentes bem-sucedidas.
- **REQ-F3-COM-005**: O sistema MUST conservar a ordem do pipeline. A extração de fotogramas MUST permanecer única e terminal, e operar sobre a saída anonimizada. Sem extração, cada saída de vídeo MUST estar disponível como MP4 H.264, com AAC se houver som. A pré-visualização MUST mostrar o início da saída editada até ao limite configurado, sem substituir a exportação integral.

### Key Entities

- **Configuração de anonimização**: classes selecionadas, estilo e intensidade aplicáveis a cada vídeo do projeto.
- **Alvo detetado**: ocorrência por fotograma, classe, pontuação, região e instante; usado para iniciar ou acompanhar uma máscara.
- **Segmento acompanhado**: sequência de ocorrências de um alvo dentro de um clip e plano; termina quando o alvo sai de cena ou o contexto muda.
- **Execução do lote**: identidade idempotente, versão de projeto, custo reservado, estado e progresso por resultado.
- **Resultado anonimizado**: vídeo publicado, fontes, duração, áudio, classe(s) mascarada(s), estado e erros seguros para o utilizador.
- **Fotograma extraído**: resultado de imagem derivado da saída anonimizada, associado à fonte e ao instante correspondentes.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Em todos os testes de configuração, o sistema mascara apenas as classes selecionadas; 100% das seleções vazias e opções inválidas são recusadas antes de iniciar trabalho ou cobrar.
- **SC-002**: Em testes com pontuação controlada, 0,64 não inicia seguimento e 0,65 inicia; cada alvo acompanhado permanece mascarado nos fotogramas anotados em que está visível, sem seguimento entre mudanças de plano ou clips.
- **SC-003**: Na avaliação de pelo menos 100 alvos anotados por classe, a cobertura atinge pelo menos 80% por classe com correspondência de um para um e interseção sobre união ≥0,5; o vídeo de controlo sem alvos produz zero máscaras.
- **SC-004**: Em todos os testes, a duração final difere da fonte por no máximo um fotograma; a presença de áudio é conservada; e fotogramas extraídos mostram as máscaras correspondentes ao instante.
- **SC-005**: Em cinco execuções do ensaio com CPU, a mediana do tempo de processamento de vídeos de 20 segundos, 720p e 30 fps com ambas as classes é no máximo 120 segundos, excluindo a fila.
- **SC-006**: Um aviso é apresentado exatamente uma vez aos 60 segundos da etapa, e nenhum aviso é apresentado aos 59 segundos; o tempo máximo configurado termina a execução com a compensação prevista.
- **SC-007**: Em todos os testes de quota e falha, a cobrança corresponde aos efeitos aplicados, zero alvos sem correção manual devolve apenas a operação de anonimização desse vídeo, reenvios não duplicam resultados e resultados independentes bem-sucedidos permanecem acessíveis.
- **SC-008**: Todos os pedidos não autorizados, fontes inválidas e limites de perfil excedidos são recusados antes de produzir uma saída ou cobrar; projetos sem anonimização mantêm o comportamento existente, incluindo extração terminal.
- **SC-009**: Entre confirmação e início, alterações não relacionadas permitem prosseguir; alterações à fonte, ordem ou efeitos relevantes interrompem o pedido sem débito e solicitam confirmação atualizada. Alterações após o início não alteram o snapshot da execução.

## Assumptions

- A anonimização é exclusiva de vídeo. Fotografias no mesmo projeto não entram na análise, mas podem continuar a receber efeitos de imagem aplicáveis.
- O utilizador pode editar o projeto e a execução aplica a configuração a cada vídeo abrangido pelo pipeline, não apenas a uma pré-visualização.
- O limiar 0,65 aplica-se ao início do seguimento por classe. Mudanças de plano e fronteiras entre clips iniciam contexto novo.
- Zero alvos só pode ser declarado após analisar o vídeo integral com todos os modelos pedidos operacionais; sem correções manuais, essa conclusão devolve apenas a operação de anonimização do vídeo sem alvos.
- Limites e codecs efetivos são os configurados no PictuRAS e podem ser mais restritivos que os valores base documentados.
- A pré-visualização não substitui nem valida a cobertura do vídeo integral e não consome operações de exportação.
- Resultados independentes podem ser publicados quando outra saída do lote falha; uma saída de vídeo sem as máscaras pedidas nunca é considerada sucesso.
- No ensaio de desempenho, 720p corresponde a 1280×720 píxeis e 30 fps significa 30 fotogramas por segundo. Na avaliação de deteção, uma sobreposição de 0,5 significa que a área comum corresponde a pelo menos metade da área combinada do alvo anotado e da deteção.


### Modalidade assistida (DA-22)

A meta automática continua a ser 98%. O mínimo para assistência é 80% por
classe em vídeo contínuo de primeiro plano, com lado menor de pelo menos
32 px para rosto e 16 px para matrícula no original, sem excluir oclusões
ou falhas dentro da sequência. Para esta versão usar FaceOcc1 e AGH SRC1
integrais, um alvo principal anotado por fotograma. Registar separadamente
o PP4AV completo da amostra anterior, incluindo objetos distantes. Estes
ensaios de desenvolvimento já conhecidos não provam generalização. A
mediana CPU de 120 s cobre deteção e codificação, exclui fila e revisão
humana. Mantém-se o aviso aos 60 s. O início calibrado para ambos os modelos
é 0,65. A aplicação avisa que a deteção automática pode falhar.

A revisão admite até 100 retângulos temporizados por vídeo. Uma ou mais correções usam a mesma operação de anonimização reservada. Sem máscaras nem outros efeitos, não é gerado um novo resultado.

O leitor mostra a percentagem do rascunho efetivamente reproduzida. Saltar para o fim não habilita a confirmação de revisão integral. Uma nova revisão requer nova reprodução (DA-26).
