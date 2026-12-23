# Fase 3 — revisão dos requisitos de vídeo

Seleção concluída em 22 de dezembro de 2026. Revisão documental sobre a base
`0523102`. Os critérios abaixo são propostas para validação antes da implementação.
Os 74 testes da base não verificam estas funcionalidades.

| Caso revisto | Origem e secções do relatório | Resultado esperado |
| --- | --- | --- |
| UC-F3-01 | PL2-G6/UC-VID-001, §§4.1, 5, 7.3 e 10.3 | Rever as pausas de um vídeo e aplicar apenas os cortes confirmados. |
| UC-F3-02 | PL2-G6/UC-VID-003, §§4.3, 5, 7.3 e 10.3 | Ocultar rostos e/ou matrículas em movimento, mantendo o áudio. |
| UC-F3-03 | PL3-G1/UC-VID-004, §§4.4, 5.1.5 e 7.3 | Ordenar vários vídeos do projeto e produzir um único vídeo contínuo. |

Cada referência abreviada na coluna Origem herda a equipa e o prefixo
`REQ-VID-` do caso respetivo. Por exemplo, SIL-001 significa
`PL2-G6/REQ-VID-SIL-001`. Os números separados por vírgulas têm o mesmo prefixo.
Os requisitos COM são transversais aos três casos.

## Regras comuns e compatibilidade

O utilizador autenticado abre um projeto que pode editar, configura ferramentas,
pré-visualiza e aplica o lote. O projeto mantém a ordem das operações.
As três ferramentas são exclusivas de vídeo por dependerem de uma sequência
temporal, de áudio sincronizado ou de vários clips. A deteção em fotografia
fica fora do âmbito de UC-F3-02.

| ID | Regra e critério de aceitação | Base ou conflito resolvido |
| --- | --- | --- |
| REQ-F3-COM-001 | Verificar acesso e pertença de cada entrada ao projeto antes de iniciar. Recusar anónimos e IDs externos sem iniciar trabalho, alterar resultados ou cobrar. Num lote misto, as imagens recebem apenas os efeitos que lhes são aplicáveis. | Perfis e lote da base. |
| REQ-F3-COM-002 | Validar conteúdo, formato, codec e limites do perfil na submissão e revalidar a entrada ao processar. Aceitar MP4, MOV e WebM com codec permitido pela base. Com os valores de origem da base, aceitar até 60 s, 100 MB e 1920×1080 em Free ou 600 s, 1024 MB e 3840×2160 em Premium. Testar cada limite e um valor acima, incluindo configuração alterada. | SIL-003,004 e BLUR-002,010. Prevalecem os limites configurados no PictuRAS. |
| REQ-F3-COM-003 | Calcular o custo antes do arranque. Cobrar uma operação por efeito aplicado por vídeo e uma por junção. Recusar o lote inteiro por quota insuficiente. Analisar pausas e pré-visualizar não consome operações de exportação. Uma repetição da mesma execução não duplica débitos nem resultados. | A contagem atual por vídeo precisa de distinguir uma junção de N efeitos independentes. |
| REQ-F3-COM-004 | Mostrar progresso e estado final por resultado. Em erro, cancelamento ou expiração do tempo configurado, eliminar temporários, libertar a quota do resultado não publicado uma única vez e ignorar respostas tardias. Conservar originais, resultados anteriores e saídas independentes bem-sucedidas. | Falhas parciais e cancelamento. Simular falha após reserva e repetir a notificação. |
| REQ-F3-COM-005 | Conservar a ordem do pipeline. A extração de fotogramas continua única e terminal. Sem extração, disponibilizar MP4 H.264 com AAC se houver som, para reprodução e descarga. A pré-visualização mostra o início do resultado editado até ao limite configurado, sem substituir a exportação. | SIL-022,025 e BLUR-008. Manter o conteúdo sonoro admite recodificação para AAC. |

## UC-F3-01 — Remover silêncios e pausas

O utilizador escolhe um vídeo, analisa o áudio, revê os intervalos propostos e
confirma a seleção. Cada vídeo do lote tem a sua própria revisão.

| ID | Regra e critério de aceitação | Origem |
| --- | --- | --- |
| REQ-F3-SIL-001 | Aceitar limiar de −60 a −20 dBFS, pausa mínima de 0,3 a 5 s e margem de 0 a 1000 ms, inclusive. Rejeitar números não finitos e valores exteriores. Disponibilizar Suave (−40, 1, 250), Equilibrado (−35, 0,7, 150) e Agressivo (−30, 0,4, 80), editáveis. | SIL-001,002 |
| REQ-F3-SIL-002 | Recusar análise sem faixa de áudio. Unir intervalos abaixo do limiar separados por menos de 100 ms, retirar a margem em cada extremo e descartar durações inferiores ao mínimo. No perfil Equilibrado, uma pausa isolada de 2 s propõe 1,7 s de corte. | SIL-005,007,008. Ordem explicitada para evitar unir cortes depois de proteger a fala. |
| REQ-F3-SIL-003 | Sem candidatos ou com mais de 95% da duração em silêncio antes das margens, informar e não propor cortes. Permitir nova análise. Testar 95% e 96% separadamente. | SIL-014,015 |
| REQ-F3-SIL-004 | Mostrar progresso, início, fim e poupança total. Ouvir com 1 s de contexto de cada lado, limitado às extremidades do vídeo. Permitir ajustar e desmarcar. Recusar intervalos vazios, sobrepostos ou fora da duração. Desmarcar 2 s reduz a poupança em 2 s. | SIL-009 a 012 |
| REQ-F3-SIL-005 | Exigir seleção não vazia e confirmação adicional acima de 80% de corte. Impedir remoção integral. Cancelar preserva a revisão. Alterar a fonte ou um passo anterior como trim ou speed invalida a análise e exige nova revisão antes de aplicar. | SIL-013,014,016,020 e integração com a base |
| REQ-F3-SIL-006 | Cortar áudio e imagem nos mesmos instantes e suavizar junções durante 10 ms. Antes do passo seguinte, rejeitar diferença de duração entre faixas superior a 40 ms ou desvio superior a 0,5 s face à duração prevista. Para 30 s com 5 s removidos, esperar 25 s ± 0,5 s. | SIL-021,023 |

## UC-F3-02 — Anonimizar rostos e matrículas

O utilizador seleciona os alvos e a máscara, revê a pré-visualização e aplica
a configuração a cada vídeo do projeto. O seguimento recomeça em cada clip.

| ID | Regra e critério de aceitação | Origem |
| --- | --- | --- |
| REQ-F3-BLUR-001 | Permitir rostos, matrículas ou ambos, com mosaico ou desfocagem gaussiana e intensidade baixa, média ou alta. Rejeitar seleção vazia e opções desconhecidas. Num vídeo com ambos os tipos, mascarar apenas a classe pedida. | BLUR-001 |
| REQ-F3-BLUR-002 | Iniciar seguimento com confiança ≥ 0,65. Num teste com pontuações controladas, 0,64 não inicia uma máscara e 0,65 inicia. A máscara acompanha o alvo até sair de cena. Verificar fotograma a fotograma um alvo em movimento e uma mudança de plano. | BLUR-007. O MVP não aplica o limiar declarado. |
| REQ-F3-BLUR-003 | Se a análise completa encontrar zero alvos, avisar e exigir revisão. Sem máscaras manuais, devolver apenas o custo da anonimização e prosseguir com os outros efeitos. As correções usam a operação reservada. Uma falha do detetor interrompe o resultado afetado e impede a publicação de vídeo sem proteção. | BLUR-009,010 |
| REQ-F3-BLUR-004 | Conservar a duração com tolerância de um fotograma e a presença ou ausência de áudio. Aplicar a máscara antes da extração. Os fotogramas extraídos de um vídeo anonimizado devem mostrar as mesmas máscaras do vídeo nesse instante. | BLUR-008 e regra terminal |
| REQ-F3-BLUR-005 | Avisar uma vez aos 60 s se o trabalho continuar ativo. Ao atingir o tempo máximo configurado aplicar COM-004. Um trabalho de 59 s não emite aviso. | BLUR-012. A ficha original menciona 45 e 60 s. |
| REQ-F3-BLUR-006 | Medir por classe em pelo menos 100 alvos anotados por classe, contando cada ocorrência por fotograma. Associar uma deteção por alvo com interseção sobre união ≥ 0,5. Na modalidade assistida exigir ≥80% por classe em vídeo contínuo de primeiro plano (DA-22). Manter 98% como objetivo e reportar cenas de rua em separado. Registar falsos positivos separadamente e exigir zero máscaras no vídeo de controlo sem alvos. | BLUR-022 e falha TST-BLUR-03. Ver DA-22. |
| REQ-F3-BLUR-007 | Reenviar o mesmo pedido devolve o estado ou resultado dessa execução. Uma nova execução explícita com opções iguais volta a processar e segue COM-003 e BLUR-003. Testar reenvio durante e depois do processamento. | BLUR-011. Exclui-se reutilização automática entre execuções distintas porque a fonte ou os efeitos anteriores podem mudar. |
| REQ-F3-BLUR-008 | Em CPU, processar 20 s de vídeo a 720p e 30 fps com ambas as classes selecionadas em até 120 s de processamento, excluindo a fila. Reproduzir o ficheiro completo no projeto para rever a cobertura. | BLUR-016. DA-22 revê 3× para 6× em CPU. O objetivo de 0,5× pressupunha GPU. |
| REQ-F3-BLUR-009 | Antes de reservar quota, revalidar a fonte e os efeitos anteriores relevantes comparando-os com o que o utilizador confirmou. Alterações não relacionadas não bloqueiam. Se fonte, ordem ou efeito relevante mudou, interromper sem cobrar e pedir confirmação atualizada; a execução iniciada usa o snapshot validado. Testar alteração não relacionada, alteração relevante e ausência de débito no conflito. | Decisão DA-08, baseada na experiência de confirmação para UC-F3-02. |
| REQ-F3-BLUR-010 | Reter em privado cada vídeo integral, incluindo zero deteções. Permitir acrescentar e remover máscaras opacas temporizadas. Exigir confirmação da versão revista antes da publicação ou extração. Cancelar ou expirar sem publicar. | DA-22, modalidade assistida. |

## UC-F3-03 — Concatenar vídeos

O utilizador escolhe e ordena clips do mesmo projeto, verifica duração e custo
e confirma a junção. A base processa atualmente cada vídeo de forma independente.

| ID | Regra e critério de aceitação | Origem |
| --- | --- | --- |
| REQ-F3-CONCAT-001 | Mostrar miniaturas, ordem e contador. Aceitar de 2 a 5 vídeos distintos em Free ou 2 a 20 em Premium. Rejeitar duplicados e referências em falta. Impedir a remoção de uma fonte referenciada até a retirar da seleção. | CONCAT-002,004,008,009,017. Seleção simplificada sem repetição de clips. |
| REQ-F3-CONCAT-002 | Unir por corte direto na ordem escolhida. Normalizar para a resolução e taxa de fotogramas do primeiro clip já editado, preservando proporções com barras pretas. Inverter a seleção deve mudar o início e o formato de referência. | CONCAT-011,013. A resolução passa a ser determinada pelo primeiro clip. |
| REQ-F3-CONCAT-003 | Se algum clip tiver som, preencher com silêncio os segmentos sem faixa. Se nenhum tiver som, produzir vídeo sem faixa de áudio. Para A com som, B mudo e C com som, verificar retoma no início de C. | CONCAT-015 |
| REQ-F3-CONCAT-004 | À saída da junção, exigir a soma das durações editadas com tolerância de um fotograma à taxa de saída. Aplicar também à saída os limites de duração e tamanho do perfil. Em Free com os valores por omissão, 30 + 30 s cabe no limite temporal e 30 + 31 s excede-o. | CONCAT-016 e limites da base. Restrição adicional proposta para a saída. |
| REQ-F3-CONCAT-005 | Permitir uma junção por pipeline. Os clips selecionados geram um resultado conjunto. Os restantes vídeos mantêm resultados próprios. Uma fonte inválida impede a publicação da junção completa. A falha durante o processamento não bloqueia vídeos independentes. | CONCAT-010,011 e lote da base |
| REQ-F3-CONCAT-006 | Aplicar efeitos anteriores por entrada e posteriores uma vez por saída. Exigir que trim, speed e cortes de silêncio dirigidos a clips agrupados precedam a junção. Recusar posições ambíguas antes da cobrança. Extração posterior opera sobre a composição. | Integração com UC-F3-01 e regras de identificação da base |

## Decisões de âmbito e requisitos adicionais

Estas escolhas de projeto completam a especificação. As metas de desempenho
são critérios de aceitação propostos para a Fase 3. A sua medição fica para
os testes. A [justificação da seleção](selecao.md) descreve os utilizadores
afetados e os cenários que motivam estas escolhas.

| ID | Regra e critério de aceitação | Origem e decisão |
| --- | --- | --- |
| REQ-F3-SIL-007 | Permitir 15 análises concluídas por conta Free e dia UTC. Reservar uma vaga ao iniciar e libertá-la se houver erro ou cancelamento. Com 14 consumidas e dois pedidos simultâneos, aceitar apenas um. Repor à meia-noite UTC. Premium pode concluir a 16.ª análise. | SIL-006. Manter um contador separado protege a capacidade de análise e preserva a quota de exportação. |
| REQ-F3-SIL-008 | Guardar no projeto a revisão confirmada pelo editor, incluindo parâmetros, intervalos e seleção. Ao reabrir noutra sessão autorizada, recuperar a mesma revisão. Invalidá-la se mudar a entrada, a configuração de análise ou qualquer passo anterior. Se uma nova análise falhar, preservar a última revisão com a configuração anterior. | SIL-013,014. Evita repetir trabalho manual e aplicar tempos desatualizados. |
| REQ-F3-SIL-009 | No perfil Equilibrado, avaliar separadamente fala limpa e fala com música, ativando a opção de música no segundo grupo. Usar pelo menos três gravações por grupo com 100 pausas anotadas por grupo. Marcar pausas de fala de duração ≥ 0,7 s. Antes das margens, emparelhar uma previsão por pausa com erro ≤ 100 ms em cada extremo. Exigir pelo menos 95% de pausas encontradas e 95% de previsões corretas em cada grupo. | SIL-007,033. Com música, procurar pausas na voz mesmo com acompanhamento audível. Medir antes das margens evita penalizar a proteção da fala. |
| REQ-F3-SIL-010 | Com 2000 intervalos de teste, cada uma de 30 alterações de seleção deve atualizar a poupança visível em até 100 ms. Medir da interação à atualização apresentada no navegador. | SIL-035. Teste isolado da interface com dados sintéticos. |
| REQ-F3-SIL-011 | Num vídeo de fala de 60 s a 720p e 30 fps, analisar em até 6 s e gerar 40 s de saída em até 20 s. Medir separadamente cada etapa desde o início do processamento até ao resultado, excluindo a fila. | SIL-028,029. Adota-se o limite de análise do MVP e a meta de exportação da especificação original. |
| REQ-F3-SIL-012 | Submeter cinco análises simultâneas de vídeos válidos em projetos distintos com quota disponível. Todas devem terminar com o resultado associado ao pedido correto, sem perdas ou duplicados. Medir também o tempo em fila. | SIL-030. Dimensionamento inicial para o worker único da base. A meta de 50 pedidos com escalabilidade automática fica fora desta entrega. |
| REQ-F3-CONCAT-007 | Mostrar por clip miniatura, nome, duração e presença de áudio. Ao reordenar, atualizar a sequência e conservar a duração total. Indicar o custo antes da confirmação. | CONCAT-002,009. Dispensa-se a forma de onda porque a junção é por clips inteiros, sem edição de faixas independentes. |

Para SIL-011 e BLUR-008, usar a instalação Docker Compose da base sem outros
pedidos, com modelos carregados. Executar cinco vezes e comparar a mediana
com o limite. Registar todos os tempos, CPU, memória, recursos atribuídos,
versões, ficheiros e parâmetros usados para permitir a reprodução do ensaio.

## Verificação cruzada

- **Custo e ordem.** Com dois vídeos, anonimizar ambos e juntar custa três operações. Juntar e anonimizar a composição custa duas. Acrescentar extração terminal custa mais uma em ambos os casos. Rejeitar a junção depois da extração. A função atual `videoOps` soma os passos de cada vídeo e precisa de acomodar esta diferença.
- **Linha temporal.** Para A com 20 s e B com 10 s, retirar 4 s a A e depois juntar produz 26 s. Uma legenda gerada depois dos cortes usa a nova linha temporal. O áudio de B começa aos 16 s. Uma imagem no mesmo lote não entra na composição.
- **Quota e ausência de alvos.** Os custos acima pressupõem deteções em todos os vídeos. Se apenas A tiver alvos, anonimizar A e B antes de juntar reserva três operações e devolve uma. Se a junção falhar, libertar o restante custo dessa saída sem duplicar o reembolso.
- **Pausas e margens.** Uma pausa identificada com 0,8 s conta para a avaliação da deteção. Com margens de 150 ms sobram 0,5 s. O perfil Equilibrado descarta esse corte, pois o mínimo após margens é 0,7 s.

## Evidência da revisão

O Codex extraiu as tabelas dos relatórios com `pdftotext` e comparou-as com
`projects/utils/video.js` (limites, ordenação e custo), `projects/routes/projects.js`
(reserva de operações) e os MVPs referidos em [seleção](selecao.md).
Pedido de revisão: identificar os requisitos das três funcionalidades, verificar
detalhe e coerência com os restantes requisitos e documentar as diferenças.
A validação pelo aluno e os resultados dos futuros testes devem ser registados
separadamente.
