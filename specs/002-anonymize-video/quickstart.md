# Quickstart: verificar anonimização

## Pré-requisitos

- Serviços Compose disponíveis e modelos de teste fixados com versão/hash registados.
- Vídeos anotados de rostos e matrículas, vídeo sem alvos, clipes com movimento/oclusão/mudança de plano, e amostras com e sem áudio.
- Anotação de ocorrências por fotograma e scripts de medição definidos antes do ensaio.

## Cenários

1. **Opções e perfil:** chamar fluxo autenticado como Free/Premium; selecionar cada classe, ambas, estilo/intensidade e inputs inválidos. Esperar validação do servidor, custo apresentado e rejeição antes da cobrança para opções inválidas. Anonymous e IDs externos são recusados.
2. **Confirmação obsoleta (DA-08):** confirmar, alterar metadado não relacionado e iniciar (prossegue); repetir alterando fonte, efeito anterior ou ordem (conflito sem débito e pedido de reconfirmação). Alterar depois do início não muda o snapshot desta execução. Verificar os mesmos casos com edição autorizada e tentativa com ID/caller externo.
3. **Deteção/tracking:** usar pontuações sintéticas 0,64/0,65; verificar que só 0,65 inicia. Avaliar seguimento por frame e reinício em corte de plano/fronteira entre clips.
4. **Cobertura:** para cada classe, anotar pelo menos 100 ocorrências. Correspondência um-para-um por IoU ≥0,5; esperar cobertura ≥98%. Contar falsos positivos separadamente e verificar zero máscaras no controlo sem alvos.
5. **Zero alvo e falha:** vídeo integral sem alvos liberta apenas custo de anonimização; falha/ausência de modelo ou tracker não publica vídeo desprotegido. Verificar saídas independentes e resultados prévios.
6. **Áudio, duração e pipeline:** testar com/sem áudio; combinar trim, speed, efeitos ordinários, subtitles e extract_frames. Confirmar duração ±1 frame, áudio conservado, máscaras antes de frames extraídos e ordem dos restantes passos.
7. **Progresso e recuperação:** controlar relógio em 59/60 s; exatamente um aviso ao atingir 60 s. Reenviar ID, cancelar, expirar e simular resposta tardia; verificar idempotência, compensação única, limpeza e preservação.
8. **Desempenho CPU:** cinco execuções de 20 s, 1280×720, 30 fps, ambas classes. Excluir fila; mediana ≤60 s e cobertura ≥98% por classe. Se qualquer limiar falhar, a tarefa fica aberta, a release bloqueada e a escolha/configuração é iterada antes de repetir. Guardar hardware, versões de modelos/dependências, CPU, duração, FPS, memória e tempos de fila/processamento.

## Evidência

Executar pytest em `Tools/video/tests`, testes Node em `projects/tests`, verificações de contrato/API e integração Compose conforme forem implementadas. Guardar comando, resultado observado, ambiente e limitações em `tasks.md`; não marcar tarefas de teste como concluídas sem resultado registado. Confirmar novamente os fluxos de vídeo sem anonimização e de imagem.
