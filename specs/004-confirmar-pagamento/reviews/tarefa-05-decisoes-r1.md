# Decisões — Tarefa 5, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O teste com `Promise.all` não prova "uma confirmação só": sem a trava `status: 'PENDING'` do `confirmPaid`, o segundo aviso regravaria código e `paidAt` e o teste continuaria verde (CA4) | conformidade | aceito | |
