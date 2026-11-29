# Decisões — Tarefa 6, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | Nenhum teste prova a validade de 30 min no gateway (CA9.3); o adapter só repassa `expiresAt`. Opção (a): o adapter calcula agora + 30 min com o `CLOCK`, como o plano descreve, e o unitário prova | conformidade | aceito (opção a) | |
| 2 | A falha do Mercado Pago é descartada sem registro no log (architecture §2.1 item 5); registrar a causa no `Logger`, sem o token, mantendo a resposta genérica | código | aceito | |
