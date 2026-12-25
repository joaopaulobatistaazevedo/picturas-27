# Seleção de funcionalidades da Fase 3

A base oficial de partida é o commit `052310226c51fa57a17101c7bd1ad795674aac95`.
Na base, `python3 -m pytest -q Tools/video/tests` passou nos 74 testes,
com um aviso de depreciação do Pillow num teste de legendagem.
As três funcionalidades selecionadas constam do catálogo e dos relatórios da Fase 1.
Os casos de uso, diferenças face à origem e critérios de aceitação estão na
[revisão dos requisitos](requisitos.md).

| Funcionalidade | Origem | Implementação de referência | Justificação e impacto |
| --- | --- | --- | --- |
| Anonimizar rostos e matrículas | PL2-G6 / UC-VID-003 | `Tools/privacy_blur/privacy_blur.py` | Permite ocultar elementos identificáveis em gravações. Exige deteção, seguimento ao longo do vídeo e avaliação das falhas de cobertura. |
| Remover silêncios e pausas | PL2-G6 / UC-VID-001 | `Tools/silence_removal/` | Encurta gravações de fala. Exige detetar pausas por vídeo, manter áudio e imagem sincronizados e definir o comportamento para vídeos sem áudio ou inteiramente silenciosos. |
| Concatenar vídeos | PL3-G1 / UC-VID-004 | `Tools/video_render/renderer.py` | Produz um vídeo a partir de vários clips ordenados. Exige rever o processamento em lote, a compatibilidade das entradas, a contabilização da quota e o tratamento de falhas de um clip. |

O catálogo está em `picturas-27-fase1/catalogo.csv`. O relatório
`doc-ext-requisitos.pdf` e o diretório `solucao-ext-mvp/` estão na pasta da
equipa correspondente em `picturas-27-fase1/equipas/`. Os caminhos da tabela
são relativos a esse diretório da solução.

## Interesse para os utilizadores e restantes intervenientes

Os cenários seguintes traduzem os casos de uso da Fase 1 em necessidades
do PictuRAS. São hipóteses de utilização a validar com utilizadores.

### UC-F3-01 — Remover silêncios e pausas

Quem grava uma aula ou entrevista pode querer retirar esperas e conservar as
pausas que dão sentido à fala. O recorte temporal existente permite escolher
um excerto, mas localizar dezenas de pausas interiores exige ouvir a gravação
toda. Uma lista de sugestões com contexto sonoro e duração poupada permite ao
editor decidir quais eliminar. Numa aula, por exemplo, pode conservar o tempo
dado à turma para responder e retirar a espera pela abertura de um programa.
Ao gerar legendas depois dos cortes, estas acompanham a versão abreviada.

### UC-F3-02 — Anonimizar rostos e matrículas

Quem publica uma reportagem de rua pode precisar de ocultar matrículas e
manter o rosto do entrevistado visível. O editor escolhe as classes a ocultar
e revê o resultado. Para as pessoas filmadas, o benefício é reduzir a exposição
de elementos identificáveis, inclusive em fotogramas extraídos para partilha.
Uma falha de deteção pode deixar um alvo visível, enquanto um falso positivo
pode ocultar informação relevante. Por isso, a avaliação distingue estes erros
e o editor deve poder rever o vídeo completo antes de o partilhar.

### UC-F3-03 — Concatenar vídeos

Um docente que grava uma demonstração em várias tomadas precisa de entregar
um ficheiro que os alunos possam reproduzir pela ordem prevista. Ao juntar
uma introdução com voz, uma captura de ecrã muda e uma conclusão narrada,
é essencial que a última intervenção comece no momento correto. A ordenação,
a normalização dos clips e a indicação prévia do custo permitem preparar a
entrega no mesmo projeto, incluindo quando existe uma quota diária.

### Utilização conjunta

Uma equipa pode retirar esperas por tomada e juntar os clips. Para ocultar
matrículas no vídeo composto, importa a composição como entrada noutro
projeto, revê a anonimização e só depois extrai imagens. Para quem mantém o
serviço, separar a análise da exportação e identificar a falha por resultado
permite explicar os débitos e preservar os restantes trabalhos do lote.

## Critérios e evidência da Fase 1

A triagem privilegiou alterações ao fluxo de processamento, complexidade do
algoritmo e dificuldade de verificar o resultado. As LUTs 3D (PL3-G7, §4.5)
exigem validar tabelas e transformar cores, mas a anonimização acrescenta
seguimento temporal e avaliação de deteções falhadas. O PL2-G6 inclui também
matrículas, que ficaram fora do MVP do PL2-G5 (§4.4).

1. **Silêncios** (PL2-G6, §4.1). O utilizador pode ouvir, ajustar e rejeitar
   cortes. O MVP calcula intervalos em `segments.py`. Testar se alterar a
   velocidade antes da aplicação invalida os intervalos revistos e verificar
   o sincronismo no resultado. A equipa não mediu a exatidão de SIL-033 (§10.3).
2. **Anonimização** (PL2-G6, §§4.3 e 10.3). A equipa registou falsos positivos
   em TST-BLUR-03 e o limiar de confiança previsto ficou por aplicar. Avaliar
   vídeos anotados com alvos em movimento e vídeos sem alvos. Medir omissões
   e falsos positivos separadamente.
3. **Concatenação** (PL3-G1, §4.4). A equipa reportou sucesso em TST-E2E-04
   com clips heterogéneos, incluindo um sem áudio. Repetir esse cenário na base
   atual, que envia uma mensagem por vídeo. Verificar ordem, duração, silêncio
   no intervalo correto e ausência de resultados parciais se um clip falhar.

Os resultados dos MVPs são os publicados pelas equipas. Os testes indicados
para a integração ficam por executar.


## Evidência para a defesa

A concatenação muda a unidade de trabalho do processamento. Uma saída
depende de várias fontes ordenadas, com normalização de vídeo e áudio,
efeitos por fonte antes da junção e efeitos terminais depois dela.
A demonstração cobre seis codecs, 20 entradas e uma falha parcial que
preserva a composição já publicada e permite publicar a saída independente.
Os resultados e limites constam da lista de tarefas de UC-F3-03.
A combinação com anonimização assistida requer execuções distintas.
