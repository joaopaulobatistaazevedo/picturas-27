# Demonstração da Fase 3

Executar da raiz do repositório, com o Compose disponível em
`https://localhost:8080`, o token interno de quota configurado e o worker
de brilho ativo para o lote misto. A modalidade assistida precisa dos
[modelos locais e respetiva configuração](../../Tools/video/models/README.md).
O guião usa contas e projetos descartáveis no ambiente de desenvolvimento.
Se a stack acabou de ser iniciada, aguardar pelo estado saudável de users com
`docker compose up -d --wait users` antes de correr o guião.

```bash
python3 -m venv /tmp/picturas-demo-venv
/tmp/picturas-demo-venv/bin/python -m pip install -r Tools/video/requirements-dev.txt
/tmp/picturas-demo-venv/bin/python -m playwright install chromium
/tmp/picturas-demo-venv/bin/python scripts/demo-phase3.py
```

O terminal indica o caminho de `index.html`. Abrir esse ficheiro no navegador
para mostrar os tempos, o resultado de cada ensaio e os vídeos que podem ser
reproduzidos. O relatório atualiza durante a execução. Os artefactos ficam numa
pasta temporária por defeito. Para guardar uma cópia, usar `--output` com o
diretório pai pretendido. A máquina precisa de FFmpeg e ffprobe no PATH.

## O que mostrar

| Cenário | Evidência visível |
| --- | --- |
| Silêncios | Pausas audíveis no original e versão abreviada. Tempo de fila e worker, diferença áudio/vídeo, recuperação de edições e máximo de 30 interações num conjunto de 2000 pausas. |
| Anonimização | Tempo até ao rascunho privado, máscara manual aprovada num vídeo sintético, cancelamento e restituição de quota. Este controlo exercita a revisão e publicação assistidas. |
| Concatenação | Seis codecs em MP4, MOV e WebM, um lote de 20 clips, cortes de silêncio antes da junção e recuperação de falha parcial. Na falha, a composição anterior fica idêntica, a reserva da junção é libertada e a saída independente é publicada. |

Para demonstrar silêncios e anonimização na mesma execução, usar
`--scenario review`. Inclui um ensaio adicional de trim e speed antes da
anonimização, com verificação da faixa áudio e extração depois da revisão.
Para correr só uma secção, passar `--scenario silence`,
`--scenario anonymization` ou `--scenario concatenation`.
Para mostrar a deteção em vídeos locais de referência, acrescentar
`--face-video /path/to/face.mp4 --plate-video /path/to/plate.mp4` ao cenário de
anonimização. Este ensaio imprime as deteções por classe, verifica que há dois
rascunhos privados e cancela a execução, restituindo a quota. Os vídeos de
referência não são copiados para o relatório. Os tempos deste percurso incluem
HTTP, fila, processamento e polling. Para avaliar cobertura por fotograma ou
timing de inferência em 720p30, seguir o
[ensaio anotado de UC-F3-02](../../specs/002-anonymize-video/quickstart.md#reproduzir-da-22).

## Defesa da concatenação

Explicar a passagem de um plano de processamento por vídeo para uma saída
que depende de várias fontes ordenadas. Mostrar como os clips com formatos,
dimensões ou áudio diferentes são normalizados antes da codificação final.
A demonstração de falha parcial permite mostrar como se validam as quotas,
o isolamento de resultados e a preservação da última saída válida. Os tempos
usam clips sintéticos curtos e descrevem esse ensaio.
