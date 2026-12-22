# Fase 3 — arquitetura de integração

Proposta de 22 de dezembro de 2026 sobre o commit `0523102`.
O índice e o registo canónico das decisões estão em [decisoes.md](decisoes.md).
As decisões referem os [requisitos revistos](requisitos.md) pelo sufixo do ID.
Por exemplo, COM-003 corresponde a `REQ-F3-COM-003`. Os contratos abaixo
descrevem a solução a implementar.

## Vista de componentes

Os componentes a alterar aparecem a azul e os módulos novos a verde.
Os módulos verdes pertencem aos serviços indicados nos respetivos grupos.

```mermaid
flowchart LR
  UI[Editor Next.js] --> GW[apiGateway]
  GW --> P
  subgraph projects
    P[Rotas e orquestração] --> Plan[Plano por saída]
    P --> State[Revisões e execução do lote]
  end
  P --> U[users · quotas]
  State --> DB[(MongoDB)]
  U --> DB
  P --> S[imageStorageService] --> Store[(SeaweedFS)]
  P --> Q[video_queue]
  Q --> V
  subgraph video_tool
    V[VideoWorker] --> Pipeline[Processador de vídeo]
    Pipeline --> Sil[Análise e cortes]
    Pipeline --> Blur[Deteção e máscaras]
    Pipeline --> Join[Junção de clips]
  end
  V --> R[project_queue] --> P
  V --> W[ws_queue] --> WS[wsGateway] --> UI
  P --- Vol[(image_data)]
  V --- Vol
  classDef changed fill:#dbeafe,color:#172554,stroke:#2563eb
  classDef added fill:#dcfce7,color:#14532d,stroke:#16a34a
  class UI,GW,P,U,V,Pipeline changed
  class Plan,State,Sil,Blur,Join added
```

A vista concentra-se no percurso de vídeo. O nginx continua a encaminhar
pedidos e eventos. As imagens seguem as filas das ferramentas de imagem.
O editor apresenta a seleção, a revisão e o custo. O servidor valida o
acesso, a versão e os parâmetros mesmo quando o pedido vem de outro cliente.

## Decisões arquiteturais

### DA-01 — Partilhar o plano entre pré-visualização, cobrança e exportação

**COM-001 a 005, CONCAT-001 a 007.** Em `projects/utils/video.js`,
`videoPipeline` filtra passos por vídeo e `videoOps` soma os respetivos
comprimentos. Repetir uma junção por entrada duplicaria o resultado e o custo.

Construir em `projects` um plano imutável por versão, com uma unidade por
saída lógica. Para uma junção, guardar a lista ordenada de fontes, os passos
anteriores de cada uma e os passos posteriores comuns. Os vídeos de fora
continuam individualmente, sem o passo de junção. Sem junção, preservar o
comportamento atual. Uma extração terminal produz vários ficheiros dentro
da mesma unidade. Recalcular o plano no servidor antes de reservar quota.

Alternativa considerada — montar a composição no navegador. Exigiria
transferências adicionais e deixaria o servidor sem uma descrição comum
para validar custos e resultados. O planeamento central exige adaptar o
endpoint de preview, hoje orientado a uma imagem ou vídeo, e a chave da cache.
Esta deve incluir fontes ordenadas e versões, parâmetros, etapas e modo.

### DA-02 — Executar as três ferramentas no worker de vídeo

**COM-002,004,005, SIL-002,006,011,012, BLUR-001 a 006,008, CONCAT-002 a 004.**
Manter `video_queue` e separar os algoritmos em módulos de `Tools/video/`.
O processador agrupa efeitos contíguos compatíveis. Separa etapas quando
se altera a linha temporal ou o conjunto de entradas. Nunca deslocar um
efeito através de cortes, legendagem, junção ou extração para otimizar o
processamento. Preservar o percurso existente dos pedidos antigos.

Processar os clips sequencialmente, normalizar com FFmpeg e usar temporários
isolados por tentativa. Limitar a memória aos fotogramas em processamento.
Na preview, calcular a linha temporal antes de limitar a duração apresentada.
Por exemplo, se o primeiro clip editado durar 1 s, uma preview de 3 s inclui
os primeiros 2 s do segundo clip, se disponíveis.

Um serviço por ferramenta permitiria escalar a deteção separadamente, mas
implicaria transferir intermédios e coordenar mais filas. O worker único
com prefetch de um pedido pode atrasar análises curtas. Medir espera e
processamento em separado antes de decidir sobre réplicas.

### DA-03 — Separar a análise de pausas da aplicação dos cortes

**SIL-001 a 012, COM-001,003.** O editor pede uma análise para uma fonte
e recebe um ID. O worker analisa o áudio após os passos precedentes.
Em modo de música, usar deteção de atividade vocal e avaliar com gravações
anotadas. O modo normal mede o nível de áudio. Ambos devolvem intervalos
na linha temporal editada, em milissegundos, com fim exclusivo.

Guardar a revisão em `projects` com fonte, versão do conteúdo, prefixo do
pipeline, parâmetros, intervalos e seleção. Disponibilizar excertos da mesma
linha temporal para audição autorizada. Alterar um passo posterior preserva
a revisão. Uma alteração anterior exige nova análise. Só substituir a
revisão válida quando a nova estiver concluída e confirmada. O cancelamento
dos cortes preserva a revisão. Uma análise automática durante a exportação
impediria a escolha manual das pausas e dificultaria a cobrança separada.

### DA-04 — Separar deteção, seguimento e aplicação de máscaras

**BLUR-001 a 008, COM-004.** Carregar no worker detetores com pontuação por
classe. Isolar o estado de seguimento por execução e reiniciá-lo nas mudanças
de plano e fronteiras entre clips. Transportar essas fronteiras para o passo
de anonimização posterior à junção. Aplicar máscaras nas coordenadas do
fotograma já transformado. Registar versão dos modelos e contagens por classe.

O classificador Haar do MVP não fornece a confiança exigida. A escolha dos
pesos fica condicionada à avaliação de cobertura e latência em CPU. Se um
modelo necessário estiver indisponível, falhar a saída. Zero alvos após
execução completa permite continuar e libertar a operação respetiva.
Uma preview sem alvos não permite inferir o resultado do vídeo completo.

### DA-05 — Reservar e liquidar quota por execução e saída

**COM-003,004, SIL-007, BLUR-003,007, CONCAT-005.** A rota atual de
`users/routes/users.js` recebe uma quantidade. O cancelamento em
`projects/routes/projects.js` usa `pendingAdvancedOps`, que não discrimina
os passos de vídeo. Um simples reembolso pelo custo total duplicaria
devoluções quando uma máscara já tivesse sido dispensada.

Em `users`, reservar atomicamente o total com uma chave única por conta e
execução. Guardar o dia de origem e o detalhe por saída e passo. Liquidar
cada parcela uma vez como consumida ou libertada. Repetir a chave com o
mesmo plano devolve o estado existente. Reutilizá-la com outro plano é
conflito. Usar contador separado para análises Free em UTC. Em projetos
partilhados, distinguir o titular das fontes da conta que executa o pedido.

Persistir a intenção em `projects` antes da reserva. Se a versão mudar,
compensar a reserva e responder com conflito. Após falha de comunicação,
consultar ou repetir pela mesma chave. Reconciliar reservas pendentes com
o estado persistido após reinício. Cobrar só no fim permitiria que pedidos
concorrentes ultrapassassem a quota.

### DA-06 — Publicar por saída e manter uma vista coerente do lote

**COM-004,005, CONCAT-001,005,006, BLUR-007.** Hoje `Process` e `Result`
exigem `img_id` e o projeto usa `activeToken` e `committedToken`.
Adicionar uma identidade de saída e fontes ordenadas. Manter `img_id`
como referência à primeira fonte para compatibilidade. Interpretar registos
antigos sem lista como uma única fonte. Usar o ID de saída para identificar
composições e o ID individual para cada fotograma extraído.

Registar todas as unidades antes do envio. Preparar fontes por unidade,
isolando falhas de descarga. Guardar objetos em caminhos próprios da
execução. Só publicar uma unidade quando todos os seus ficheiros estiverem
validados. Ao fechar o lote, publicar por atualização condicional da versão
um manifesto com os sucessos e as referências anteriores das saídas que
falharam, assinaladas como anteriores. Ler pelo token antigo quando faltar
manifesto. Uma substituição global pelo novo token perderia saídas válidas.

Cancelar invalida o token para novas respostas, conserva unidades já concluídas
e fecha as pendentes. Uma resposta repetida ou tardia não altera o manifesto.
Eliminar apenas temporários e objetos sem referência. Recuperar após reinício
os envios pendentes e as liquidações por concluir.

## Contratos de integração propostos

| Fronteira | Dados e comportamento |
| --- | --- |
| Editor → gateway → projects | Pré-visualizar custo e ordem, criar e consultar análise, guardar revisão e aplicar lote. Enviar versão esperada e chave do pedido. Responder com 202 para trabalho aceite, 403 para acesso ou quota, 409 para versão obsoleta e 422 para combinação inválida. |
| projects → video_queue | Preservar o pedido de vídeo simples. Para pedidos novos incluir versão do contrato, modo, execução, token, saída, fontes ordenadas, passos por fonte e passos finais. Caminhos internos são resolvidos pelo servidor. |
| Worker → project_queue | Correlacionar por mensagem e saída. Devolver intervalos, vídeo ou manifesto de fotogramas, métricas e passos sem alvos. Em erro devolver código e etapa. Uma falha nunca equivale a zero deteções. |
| Worker → ws_queue → editor | Progresso por execução, saída e etapa. Após reconexão consultar o estado persistido. O aviso dos 60 s de anonimização conta a partir do início dessa etapa. |

## Sequência de concatenação com anonimização posterior

```mermaid
sequenceDiagram
  actor E as Editor
  participant P as projects via gateway
  participant U as users
  participant Q as RabbitMQ
  participant V as video_tool
  participant S as imageStorageService
  E->>P: Aplicar A + B e anonimizar a composição
  P->>P: Validar fontes, versão e plano
  P->>U: Reservar 2 operações com chave da execução
  alt Quota insuficiente
    U-->>P: Recusada
    P-->>E: 403 sem envio à fila
  else Reserva aceite
    U-->>P: Reserva identificada
    P->>P: Registar todas as unidades e preparar fontes
    P->>Q: Uma unidade com A e B ordenados
    P-->>E: 202 e ID de execução
    Q->>V: Processar composição
    V->>V: Normalizar, juntar, anonimizar e validar
    V-->>Q: Resultado ou erro correlacionado
    Q-->>P: Resposta da unidade
    P->>P: Verificar token e estado da unidade
    alt Resultado válido e execução ativa
      P->>S: Guardar composição
      S-->>P: Chave do objeto
      P->>P: Publicar manifesto quando o lote fechar
      P->>U: Confirmar junção e liquidar máscara conforme deteções
    else Falha sem publicação
      P->>U: Libertar parcelas ainda reservadas
    end
    E->>P: Consultar resultado
    P-->>E: Estado e referências publicadas
  end
```

## Verificação prevista antes da entrega

| Cenário | Resultado a demonstrar |
| --- | --- |
| Projeto antigo, imagem e vídeo sem novas ferramentas | Mesmos efeitos, custos e leitura de resultados da base. |
| Retirar 4 s a A de 20 s e juntar B de 10 s | Resultado de 26 s dentro da tolerância. Alterar a velocidade antes dos cortes invalida a revisão. |
| A e B agrupados, C independente, imagem D | Uma falha de leitura de B impede a composição. C e D podem concluir. Não publicar A isoladamente. |
| Falha após reserva, reenvio, cancelamento e resposta tardia | Um único saldo final por parcela, sem novo débito ou resultado tardio. |
| Anonimizar depois da junção e extrair fotogramas | Máscaras nas imagens finais, sem seguimento herdado do clip anterior. |

O Codex comparou os 32 requisitos com o código de orquestração, modelos,
worker e rotas de quota. A revisão é documental. O desempenho dos modelos,
a recuperação de falhas e a compatibilidade das mensagens requerem ensaios.
