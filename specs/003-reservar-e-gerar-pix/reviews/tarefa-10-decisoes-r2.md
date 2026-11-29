# Decisões — Tarefa 10, rodada 2

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O E2E (`apps/web/e2e/reserva.spec.ts`) roda nos 3 navegadores do `playwright.config.ts` ao mesmo tempo, e os 3 disputam o mesmo horário livre: um passa e dois recebem 409 | código | recusado | Nesta máquina só o chromium está instalado e no CI o e2e é pulado (sem API); o teste passa no chromium. A disputa entre navegadores vira Issue de manutenção. |
