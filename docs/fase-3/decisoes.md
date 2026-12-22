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
