# UC-F3-03 — Concatenar vídeos

O caso PL3-G1/UC-VID-004 inspirou a ordenação dos clips e o corte direto. A
implementação foi reescrita para o pipeline oficial. Não se incorporou o
serviço `Tools/video_render` do MVP. O utilizador confirma uma sequência e
pode exportar o lote sem perder resultados independentes quando uma fonte falha.

| Requisitos REQ-F3 | Implementação | Verificação |
|---|---|---|
| CONCAT-001/007, COM-001 | Editor Join videos, controlo de versão, seleção e bloqueio de eliminação | `selection_e2e.py`, `concatenate.test.js` |
| CONCAT-002/003, COM-002 | `Tools/video/concatenate.py`, ffprobe, normalização pela primeira fonte editada, silêncio e AAC | `test_concatenate.py`, `formats_e2e.py` |
| CONCAT-004/005 | `videoSource.js`, `concatenation.js`, verificação de conteúdo, perfil e assinatura dos efeitos | `concatenate.test.js`, `concatenate_e2e.py` |
| CONCAT-006, COM-005 | Separação dos efeitos antes e depois da junção, extração terminal e preview isolada | `mixed_e2e.py`, `test_concatenate.py` |
| COM-003 | Reserva atómica por execução no serviço users, identificação da saída pela primeira fonte | `composition-quota.test.js`, `concatenate-run.test.js`, `concatenate_e2e.py` |
| COM-004 | `CompositionRun`, liquidação condicional, limpeza e reconciliação | `composition-run.test.js`, `composition-expiry.integration.js`, falha parcial Premium em `concatenate_e2e.py` |

Ver [decisões DA-01–07 e DA-20](decisoes.md), [comandos e medições](../../specs/003-concatenate-videos/tasks.md)
e [guia de teste](../../specs/003-concatenate-videos/quickstart.md).

## Evidência e limites

A execução local através de nginx, gateway, RabbitMQ, MongoDB, FFmpeg e
SeaweedFS produziu MP4 descarregáveis com 2, 5 e 20 clips. O ensaio misto
publicou dois fotogramas e uma imagem. A falha induzida no trim de uma fonte
libertou a parte reservada para a composição. O ZIP manteve o vídeo anterior
intacto e incluiu o novo resultado independente. Os tempos medidos em clips
sintéticos pequenos não estimam o desempenho de vinte fontes 4K. A prévia
prepara a sequência antes de limitar o excerto. A anulação invalida a entrega
e pode ocorrer enquanto o FFmpeg ainda termina uma operação. A combinação
com anonimização está bloqueada enquanto a UC-F3-02 aguarda modelos aprovados.

## Trabalho assistido

Em 23/12/2026, o pedido de terminar as funcionalidades 2 e 3 com
`$speckit-implement` orientou o trabalho do Codex no repositório. O agente
adaptou a reserva da UC-F3-02, implementou editor, rotas, modelo e worker,
escreveu e executou testes com Node, pytest, Playwright e Docker Compose,
e registou os resultados. A revisão independente do estudante permanece por
registar antes da entrega académica.
