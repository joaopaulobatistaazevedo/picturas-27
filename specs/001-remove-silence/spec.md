# UC-F3-01 — Rever e remover silêncios

Origem PL2-G6/UC-VID-001 · 2026-12-22 · Em desenvolvimento

## Cenários e aceitação

### US1 — Localizar pausas (P1)
O editor escolhe um vídeo e um perfil ajustável. Uma pausa interior de 2 s no perfil Equilibrado gera uma sugestão de 1,7 s. Sem faixa sonora, apresentar erro. Com mais de 95% de silêncio ou sem candidatos, explicar o motivo da lista vazia. A análise não consome operações de exportação.

### US2 — Rever sugestões (P1)
O editor ouve um segundo de contexto de cada lado e ajusta ou desmarca cortes. A poupança acompanha a seleção. Ao reabrir, recuperar a revisão confirmada. Uma alteração anterior na linha temporal invalida os intervalos.

### US3 — Exportar o lote (P1)
O editor confirma cortes por vídeo. Exigir confirmação adicional acima de 80% e rejeitar remoção total. Retirar 5 s de 30 s produz 25 s com erro máximo de 0,5 s e diferença entre faixas até 40 ms. Cancelar preserva a revisão e os resultados anteriores.

## Requisitos e critérios de sucesso

Aplicam-se integralmente as linhas REQ-F3-COM-001 a 005 e REQ-F3-SIL-001 a 012 dos [requisitos revistos](../../docs/fase-3/requisitos.md), incluindo metas de precisão, tempos e concorrência. US1 cobre SIL-001 a 003, 007, 009, 011 e 012. US2 cobre SIL-004, 005, 008 e 010. US3 cobre SIL-005, 006 e 011.

## Entidades e clarificações

Cada análise pertence a uma versão da entrada. A revisão guarda intervalos e seleção. A execução produz resultados por saída. As imagens ignoram esta operação. O limite de 95% usa a duração silenciosa antes de juntar lacunas ou aplicar margens. Os 80% usam apenas a seleção final. Exatamente 100 ms entre pausas mantém dois intervalos.

Para listas longas, o editor permite saltar entre páginas de pausas. Alterar a página não muda a poupança nem perde edições ou desmarcações. Ao reabrir uma revisão gravada, as edições e a seleção são recuperadas (DA-23).

Uma análise pendente pode ser cancelada no editor. O editor mantém a revisão
anterior enquanto aguarda e se a análise falhar ou for cancelada (DA-27).
