# Decisões — Tarefa 10, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O polling pode ficar com dois `setTimeout` ao mesmo tempo (o `schedule()` não limpa o anterior e o `poll()` não confere `done`), consultando em dobro e uma vez a mais depois de sair da tela (CA8, architecture §4) | código | aceito | |
