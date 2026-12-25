# Feature Specification: Concatenar vídeos

**Feature Branch**: `003-concatenate-videos`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Concatenar vídeos — UC-F3-03, origem PL3-G1/UC-VID-004. Usa os requisitos CONCAT-001 a CONCAT-007 e COM-001 a COM-005 em docs/fase-3/requisitos.md. Considera limites por perfil, ordem dos clips, normalização de vídeo e áudio, custos, falhas parciais e compatibilidade com o pipeline existente."

## Clarifications

### Session 2026-12-22

- Q: Se o projeto ou os efeitos dos clips mudarem depois de o utilizador confirmar a seleção, mas antes de começar a junção, o que deve acontecer? → A: Revalidar e continuar se a seleção e os efeitos dos clips não mudaram. (DA-07)

## User Scenarios & Testing

### User Story 1 - Selecionar e ordenar clips (Priority: P1)

Um editor autenticado escolhe vídeos do mesmo projeto, ordena-os e confirma a duração total e o custo antes de os juntar.

**Why this priority**: A seleção ordenada e a estimativa permitem decidir se a composição corresponde ao resultado pretendido antes de gastar operações.

**Independent Test**: Num projeto com clips válidos e metadados visíveis, selecionar o mínimo e o máximo permitidos por perfil, reordenar clips e verificar a ordem apresentada, a duração e o custo.

**Acceptance Scenarios**:

1. **Given** um projeto editável com vídeos válidos, **When** um utilizador Free seleciona entre 2 e 5 vídeos distintos, **Then** cada clip aparece com miniatura, nome, duração, presença de áudio e posição, e a interface mostra duração total e custo estimado.
2. **Given** um projeto editável, **When** um utilizador Premium seleciona entre 2 e 20 vídeos distintos, **Then** a seleção é aceite e pode ser reordenada sem perder as fontes escolhidas.
3. **Given** a ordem A, B, **When** o utilizador a altera para B, A, **Then** a nova ordem fica visível e a duração total mantém-se.
4. **Given** uma seleção com clip repetido, referência inexistente, imagem ou vídeo de outro projeto, **When** o utilizador tenta continuar, **Then** a seleção é recusada antes de iniciar trabalho, alterar resultados ou cobrar.
5. **Given** um clip incluído na seleção, **When** o utilizador tenta removê-lo do projeto, **Then** a remoção é impedida até esse clip ser retirado da seleção.

---

### User Story 2 - Juntar e reproduzir a composição (Priority: P1)

O editor confirma uma seleção válida e recebe um único vídeo contínuo, na ordem escolhida, com formato de imagem e som reproduzível.

**Why this priority**: Produzir uma saída reproduzível é o valor principal da funcionalidade.

**Independent Test**: Juntar clips com resoluções, proporções, taxas de fotogramas e faixas sonoras diferentes; verificar ordem, duração, enquadramento, continuidade do áudio e reprodução da saída.

**Acceptance Scenarios**:

1. **Given** clips válidos A e B em ordem, **When** a junção termina, **Then** o vídeo começa por A e continua por B, e a duração difere da soma das durações editadas por, no máximo, um fotograma à taxa de saída.
2. **Given** clips com dimensões ou proporções diferentes, **When** são unidos, **Then** a saída usa as dimensões e a taxa de fotogramas do primeiro clip editado, preserva a proporção de cada imagem e preenche o espaço restante com barras pretas.
3. **Given** A com áudio, B sem áudio e C com áudio, **When** os três clips são unidos, **Then** existe uma faixa sonora contínua, o segmento de B é silencioso e o áudio de C começa sincronizado com C.
4. **Given** clips sem faixa de áudio, **When** são unidos, **Then** a saída não contém faixa sonora.
5. **Given** clips em ordem A, B, **When** o utilizador escolhe B, A, **Then** a saída começa por B e a normalização usa B como referência.

---

### User Story 3 - Aplicar no lote com custo e falhas previsíveis (Priority: P1)

O editor usa a junção no pipeline do projeto e sabe o custo antes da confirmação. Se uma composição falhar, os resultados independentes continuam disponíveis e os resultados anteriores ficam protegidos.

**Why this priority**: A junção opera dentro de projetos e lotes existentes; quotas e falhas não podem comprometer trabalho independente.

**Independent Test**: Combinar clips selecionados e vídeos não selecionados, efeitos antes e depois da junção, extração terminal, quota insuficiente, falha numa fonte, cancelamento e repetição do mesmo pedido.

**Acceptance Scenarios**:

1. **Given** dois clips selecionados e quota suficiente, **When** o utilizador confirma a junção, **Then** é cobrada uma operação pela junção e o custo total é apresentado antes de iniciar.
2. **Given** efeitos aplicáveis antes da junção e efeitos aplicáveis à composição, **When** o pipeline é processado, **Then** os primeiros são aplicados a cada clip indicado e os segundos uma única vez à composição.
3. **Given** uma operação dirigida a um clip selecionado colocada depois da junção sem interpretação inequívoca, **When** o utilizador tenta iniciar o lote, **Then** o pipeline é recusado antes de cobrar.
4. **Given** quota insuficiente para o custo integral, **When** o utilizador confirma um lote, **Then** o lote é recusado por inteiro, sem iniciar processamento nem cobrar parcialmente.
5. **Given** uma fonte inválida ou uma falha durante a junção, **When** o lote contém também vídeos independentes, **Then** a composição não é publicada parcialmente, mas saídas independentes bem-sucedidas podem ser publicadas.
6. **Given** um pedido repetido, cancelado ou cuja resposta chega depois de expirar, **When** o sistema trata o evento, **Then** não duplica custos nem resultados, remove temporários e preserva originais e resultados anteriormente publicados.
7. **Given** uma composição seguida de extração de fotogramas, **When** o pipeline é aplicado, **Then** os fotogramas são extraídos da composição final e a extração continua a ser a última operação.

### Edge Cases

- A seleção tem menos de dois clips, excede o limite do perfil ou contém referências duplicadas, inexistentes, removidas ou pertencentes a outro projeto.
- Um clip deixa de cumprir formato, codec, duração, tamanho ou resolução permitidos entre a seleção e o processamento.
- A soma das durações editadas excede o limite de duração do perfil ou a saída ultrapassa o limite de tamanho.
- Os clips têm proporções, dimensões, taxas de fotogramas ou durações distintas; incluem taxas variáveis; ou os efeitos anteriores alteram a duração.
- Apenas algumas fontes têm áudio, o áudio começa ou termina fora da imagem, ou nenhuma fonte contém áudio.
- Uma fonte falha durante a leitura, normalização ou junção, incluindo depois de já existirem resultados de outros vídeos do lote.
- O utilizador cancela, o pedido expira, a resposta chega tarde ou o mesmo pedido é entregue mais do que uma vez.
- A quota é insuficiente, muda entre pré-visualização e confirmação, ou uma execução repetida tenta cobrar novamente.
- A extração de fotogramas aparece antes da junção ou existe mais de uma junção no pipeline.

## Requirements

### Functional Requirements

- **REQ-F3-CONCAT-001**: O sistema MUST permitir selecionar e ordenar clips de vídeo distintos do mesmo projeto. Free aceita de 2 a 5 clips e Premium de 2 a 20. A seleção MUST rejeitar duplicados, imagens, referências inexistentes ou externas e quantidades fora do limite. Um clip selecionado MUST poder ser removido do projeto apenas depois de ser retirado da seleção. A interface MUST apresentar miniatura, nome, duração, presença de áudio, posição, duração total e custo estimado.
- **REQ-F3-CONCAT-002**: O sistema MUST unir os clips por corte direto na ordem confirmada. A saída MUST usar a resolução e a taxa de fotogramas do primeiro clip após os efeitos anteriores, preservar a proporção de cada fonte com barras pretas e manter a duração dentro de um fotograma da soma das durações editadas. Inverter a ordem MUST alterar o início da saída e a fonte de referência da normalização.
- **REQ-F3-CONCAT-003**: Se pelo menos uma fonte tiver áudio, o sistema MUST produzir áudio contínuo sincronizado e segmentos silenciosos para as fontes sem áudio. Se nenhuma fonte tiver áudio, a saída MUST permanecer sem faixa sonora. A saída MUST ser reproduzível e transferível como MP4 H.264, com AAC quando tiver áudio.
- **REQ-F3-CONCAT-004**: A composição MUST respeitar, após a junção, os limites de duração e tamanho do perfil aplicável. Com os limites base, Free aceita uma saída até 60 s e 100 MB, Premium até 600 s e 1024 MB, sem exceder os limites de resolução do perfil. O sistema MUST validar conteúdo, formato, codec e limites tanto na submissão como antes de processar, e MUST recusar a saída que exceda qualquer limite.
- **REQ-F3-CONCAT-005**: O projeto MUST permitir no máximo uma junção por pipeline. Os clips selecionados MUST formar uma única saída lógica. Os restantes vídeos do projeto MUST manter resultados próprios; imagens não participam na composição. Antes de iniciar a junção, o sistema MUST revalidar as fontes selecionadas, a ordem, o perfil e os efeitos aplicados a cada clip. Se estes elementos permanecerem iguais aos confirmados, alterações não relacionadas no projeto MUST não bloquear o processamento. Se uma fonte, a ordem ou um efeito relevante tiver mudado, o sistema MUST recusar a execução antes de cobrar e pedir confirmação de uma nova seleção. Uma falha MUST preservar originais e resultados anteriores e MUST remover temporários da execução.
- **REQ-F3-CONCAT-006**: Os efeitos anteriores à junção MUST ser aplicados às fontes correspondentes e os efeitos posteriores MUST ser aplicados uma única vez à composição. Operações dirigidas a clips selecionados, incluindo trim, speed e remoção de silêncios, MUST ocorrer antes da junção. O sistema MUST recusar posições ambíguas, extração de fotogramas não terminal e junções adicionais antes de iniciar ou cobrar. A extração terminal MUST operar sobre a composição já editada.
- **REQ-F3-CONCAT-007**: A seleção MUST mostrar, para cada clip, miniatura, nome, duração e presença de áudio. Alterar a ordem MUST atualizar a sequência apresentada e conservar a duração total. O custo MUST ser mostrado antes da confirmação e recalculado quando muda a seleção ou a ordem. A interface MUST permitir confirmar ou cancelar antes do processamento.
- **REQ-F3-COM-001**: O sistema MUST validar autorização de edição e pertença de cada fonte ao projeto antes de iniciar. Utilizadores anónimos e identificadores externos MUST ser recusados sem trabalho, alteração de resultados ou cobrança. Num lote misto, imagens MUST receber apenas efeitos que lhes sejam aplicáveis e nunca integrar a composição.
- **REQ-F3-COM-002**: O sistema MUST aceitar containers MP4 (`.mp4`), MOV (`.mov`) e WebM (`.webm`) com codec de vídeo H.264 (`h264`), HEVC (`hevc`), VP8 (`vp8`), VP9 (`vp9`), AV1 (`av1`) ou MPEG-4 Part 2 (`mpeg4`), em combinações legíveis pelo PictuRAS. Aplicam-se os limites configurados no PictuRAS: Free até 60 s, 100 MB e 1920×1080; Premium até 600 s, 1024 MB e 3840×2160. Os limites MUST ser verificados em cada fonte e na saída, na submissão e novamente no processamento; qualquer valor acima MUST ser recusado.
- **REQ-F3-COM-003**: O sistema MUST calcular e apresentar o custo antes do arranque. A junção MUST contar como uma operação; cada efeito adicional MUST ser cobrado uma vez por vídeo ao qual se aplica. Quota insuficiente MUST recusar o lote inteiro. Repetir a mesma execução MUST retornar ou preservar o seu estado sem duplicar cobrança ou resultados.
- **REQ-F3-COM-004**: O sistema MUST apresentar progresso e estado final por resultado. Em falha, cancelamento ou expiração, MUST remover temporários e libertar uma única vez a quota reservada para resultados não publicados. Respostas tardias MUST ser ignoradas. Originais, resultados anteriores e saídas independentes que tenham sido concluídas com sucesso MUST ser conservados.
- **REQ-F3-COM-005**: O sistema MUST preservar a ordem do pipeline existente. A extração de fotogramas MUST permanecer única e terminal. Sem extração, cada saída de vídeo MUST estar disponível como MP4 H.264 com AAC se houver som; a pré-visualização MUST mostrar o início da saída editada até ao limite de duração configurado e não substituir o resultado integral.

### Key Entities

- **Seleção de clips**: conjunto ordenado de dois ou mais vídeos distintos do mesmo projeto, associado à versão do projeto e ao perfil que determina os limites.
- **Fonte selecionada**: vídeo do projeto com identificador, duração, resolução, taxa de fotogramas, presença de áudio e efeitos anteriores aplicáveis.
- **Plano de pipeline**: ordem confirmada da seleção, efeitos por fonte, junção, efeitos da composição e, opcionalmente, extração terminal.
- **Execução da composição**: pedido idempotente que regista fontes ordenadas, estado, progresso, custo reservado, cancelamento e falhas.
- **Resultado composto**: saída única publicada para o grupo selecionado, com metadados de duração, dimensões, áudio e associação às fontes.
- **Resultado independente**: saída de vídeo do lote que não pertence à composição e pode concluir mesmo se esta falhar.

## Success Criteria

### Measurable Outcomes

- **SC-001**: 100% das seleções válidas nos limites Free e Premium são aceites; toda seleção fora dos limites, duplicada, inexistente ou externa é recusada antes de iniciar processamento.
- **SC-002**: Em todos os testes de ordem, a saída reproduz os clips na sequência confirmada e a duração total difere da soma editada em, no máximo, um fotograma.
- **SC-003**: Em todos os testes com resoluções e proporções diferentes, a saída conserva a proporção das fontes, usa como referência o primeiro clip editado e não corta conteúdo para preencher o enquadramento.
- **SC-004**: Em todos os testes de áudio, fontes com áudio mantêm sincronismo com diferença máxima de 40 ms; fontes mudas correspondem a silêncio e saídas de fontes totalmente mudas não contêm faixa sonora.
- **SC-005**: Em 100% dos testes, a cobrança corresponde ao custo apresentado, uma junção conta uma operação, lote sem quota é recusado integralmente e repetição não cria débitos nem resultados duplicados.
- **SC-006**: Em 100% dos testes de falha parcial, cancelamento e expiração, não é publicada uma composição incompleta, originais e resultados anteriores permanecem disponíveis e saídas independentes bem-sucedidas são preservadas.
- **SC-007**: Todas as saídas publicadas respeitam os limites do perfil e podem ser reproduzidas e transferidas; os pipelines sem junção mantêm o comportamento existente, incluindo a extração única e terminal.

## Assumptions

- Só podem ser unidos vídeos do mesmo projeto que o utilizador pode editar; não há repetição de um clip na mesma seleção.
- A junção é por corte direto, sem transições, sobreposição ou edição independente de faixas sonoras.
- A referência de resolução e taxa de fotogramas é o primeiro clip na ordem confirmada, depois dos seus efeitos anteriores.
- A duração e os limites de perfil são verificados também para a saída composta. A taxa de fotogramas da saída define a tolerância de um fotograma.
- Se alguma fonte tiver áudio, os trechos mudos são preenchidos com silêncio para manter uma faixa contínua; isso não implica criar áudio quando todas as fontes são mudas.
- A composição é uma unidade de saída e uma operação de junção. Efeitos aplicados às fontes mantêm o custo por vídeo definido em COM-003.
- A pré-visualização não consome operações de exportação. A quota e o modelo de perfil existentes no PictuRAS são a fonte dos limites efetivos.
- Em caso de falha de uma fonte, não se publica uma composição parcial; saídas independentes concluídas podem ser conservadas.

Implementation evidence for the existing criteria is tracked in [tasks.md](tasks.md)
and [DA-20](../../docs/fase-3/decisoes.md).

A [demonstração de DA-25](../../docs/fase-3/demo.md#defesa-da-concatenação) torna verificáveis a normalização, a ordem, a integração com remoção de silêncios e o isolamento de falhas nas saídas independentes.
