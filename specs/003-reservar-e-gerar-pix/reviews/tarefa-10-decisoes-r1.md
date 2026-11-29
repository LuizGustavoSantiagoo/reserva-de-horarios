# Decisões — Tarefa 10, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | O título do E2E (`apps/web/e2e/reserva.spec.ts`) diz que prova o CA19, mas o teste não envia dado inválido | conformidade | aceito | |
| 2 | Endereço da API fixo no E2E (`const API_URL = 'http://localhost:3000'`) em vez de `VITE_API_URL` (architecture §2.1 item 11) | código | recusado | O endereço é o padrão documentado no `.env.example`, e o teste só roda localmente (no CI ele é pulado); a regra do §2.1 item 11 vale para o código do app, não para o helper do teste. |
| 3 | O helper do E2E transforma resposta de erro da API (4xx/5xx) em "API fora do ar" e pula o teste em vez de falhar | código | aceito | |
