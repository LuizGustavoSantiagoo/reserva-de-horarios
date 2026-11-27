---
issue: 3
status: aprovada   # rascunho | aprovada
---

# US02 — Reservar horários e gerar o Pix

## O problema

Hoje o cliente vê a grade (US01), mas não tem como ficar com um horário: precisa
chamar alguém da arena, combinar por mensagem e mandar comprovante. Isso gera o
horário prometido a duas pessoas e o horário preso por quem nunca pagou, que é o
problema que a plataforma existe para resolver. Para pagar, o sistema precisa
conversar pela primeira vez com um sistema que não é dele, o gateway (Mercado Pago),
sem deixar que a tela decida o valor e sem cobrar duas vezes quando a rede falha.

## A história

**Como** cliente, **eu quero** escolher um ou mais horários livres e pagar tudo com um só
Pix **para que** os horários fiquem guardados no meu nome sem depender de conversa.

## Critérios de aceite

Definições usadas por todos os critérios abaixo:

- **Rotas públicas:** `POST /purchases` e `POST /purchases/:id/checkout` são marcadas
  com `@Public()`: o cliente não tem conta (RN05). Quem prova ser o dono da compra é
  quem tem o `id` dela (UUID v4), devolvido só ao navegador que criou a pré-reserva e
  nunca exposto em rota pública.
- **Formato de erro:** o formato único da API (`statusCode`, `error`, `message`,
  `fields?`, `path`, `timestamp`). `fields` aparece em todo `400` de validação.
- **Horário na entrada:** `{ "courtId", "startsAt" }`, em que `startsAt` é o início
  em ISO 8601 (o mesmo que a grade devolve).
- **E-mail:** obrigatório, formato de e-mail válido, até 254 caracteres. É guardado
  sem espaços nas pontas e em minúsculas (o `normalizeEmail` que já existe).
- **Telefone:** obrigatório. Tirando espaços, parênteses, hífens e um `+55` inicial,
  sobram **10 ou 11 dígitos** (DDD + número), e é só isso que é guardado.
- **O valor nunca vem da tela:** nenhuma rota desta história aceita preço, total ou
  valor no corpo. Campo não declarado (por exemplo `totalCents` ou `amount`) é
  recusado com `400`. O total é sempre a soma dos `priceCents` gravados nas reservas,
  vindos da agenda no momento da pré-reserva (RN10).

### Pré-reserva (API)

- [ ] **CA1 — Dado** horários livres, de quaisquer quadras e dias, **quando** faço `POST /purchases` com `{ "slots": [ ... ] }`, **então** recebo `201` com `{ "data": { "id", "holdExpiresAt", "totalCents", "slots": [ { "courtId", "startsAt", "priceCents" } ], "excluded": [] } }`. A compra é gravada `HELD`, com uma reserva `HELD` por horário, cada uma com o preço da agenda daquele horário, e `holdExpiresAt` = agora + **3 minutos** (RN16). Os horários passam a aparecer `HELD` ("em reserva") na grade.
- [ ] **CA2 — Dado** que parte dos horários pedidos já está ocupada (pré-reserva, reserva pendente ou confirmada de outra compra), **quando** faço `POST /purchases`, **então** recebo `201` só com os livres em `slots`, os ocupados listados em `excluded` (`{ "courtId", "startsAt" }`) e o `totalCents` somando só os que ficaram.
- [ ] **CA3 — Dado** que **todos** os horários pedidos estão ocupados, **quando** faço `POST /purchases`, **então** recebo `409` "Alguém está reservando estes horários agora. Eles podem voltar em instantes." e nenhuma compra é gravada.
- [ ] **CA4 — Dado** duas pessoas pedindo o mesmo horário livre ao mesmo tempo, **quando** os dois `POST /purchases` chegam juntos, **então** só uma compra fica com o horário, e a outra o recebe em `excluded` (ou `409`, se era o único). A garantia vem do índice único parcial de `Reservation` (RN01), não de uma consulta prévia.
- [ ] **CA5 — Dado** um pedido com um horário **bloqueado**, **já iniciado**, de quadra **inativa** ou inexistente, ou fora da agenda da quadra, **quando** faço `POST /purchases`, **então** recebo `409` "O horário <data e hora> da quadra <nome> não pode ser reservado." (ou `404` "quadra não encontrada", para quadra inexistente) e **nenhuma** compra é gravada, nem com os outros horários.
- [ ] **CA6 — Dado** um corpo inválido (sem `slots`, lista vazia, horário repetido na lista, `courtId` que não é UUID, `startsAt` que não é data, ou qualquer campo não declarado, inclusive de valor), **quando** faço `POST /purchases`, **então** recebo `400` com `fields` e nada é gravado.

### Fim dos 3 minutos

- [ ] **CA7 — Dado** uma compra `HELD` cujo `holdExpiresAt` passou, **quando** o `ExpirationService.expireDue()` roda (cron do `@nestjs/schedule` a cada minuto, arquitetura §2.1 item 9), **então** a compra e as reservas dela viram `EXPIRED`, e os horários voltam a aparecer livres na grade. Rodar de novo não muda nada, e compras `PENDING` não são tocadas nesta história.
- [ ] **CA8 — Dado** uma compra cujo `holdExpiresAt` já passou, **quando** faço `POST /purchases/:id/checkout`, mesmo antes de o cron ter marcado a expiração, **então** recebo `409` "O prazo da pré-reserva acabou. Escolha os horários de novo." e **nenhuma cobrança é gerada**.

### Gerar o Pix (API)

- [ ] **CA9 — Dado** uma compra `HELD` dentro do prazo, **quando** faço `POST /purchases/:id/checkout` com `{ "email", "phone" }` válidos, **então**:
  1. o e-mail e o telefone são gravados na compra;
  2. um `Payment` é gravado (`CREATED`, `amountCents` = `totalCents` da compra) **antes** de chamar o gateway;
  3. o gateway recebe uma cobrança Pix com `transaction_amount` = total do banco, `payer.email` = o e-mail informado, `external_reference` = `id` da compra, validade de **30 min** no gateway e o `id` do `Payment` como **chave de idempotência**;
  4. com a resposta, o `Payment` guarda o `providerChargeId` (único), o copia e cola e o QR em base64, e vira `PENDING`, com `expiresAt` = agora + **15 min** (RN03); a compra e as reservas viram `PENDING`;
  5. recebo `201` com `{ "data": { "purchaseId", "totalCents", "expiresAt", "pixQrCode", "pixQrCodeBase64" } }`.
- [ ] **CA10 — Dado** e-mail ou telefone em branco ou inválido, ou qualquer campo não declarado (inclusive de valor), **quando** faço `POST /purchases/:id/checkout`, **então** recebo `400` com `fields` indicando o campo, nada é gravado e o gateway não é chamado.
- [ ] **CA11 — Dado** uma compra que já está `PENDING` (clique duplo, ou a resposta se perdeu e a tela reenviou), **quando** faço `POST /purchases/:id/checkout` de novo, **então** recebo `200` com **o mesmo Pix** já gerado, o gateway **não** é chamado de novo e nada muda no banco.
- [ ] **CA12 — Dado** que o gateway falha ou não responde ao gerar o Pix, **quando** faço `POST /purchases/:id/checkout`, **então** recebo `502` "Não foi possível gerar o Pix agora. Tente de novo.", a compra continua `HELD` (valem os mesmos 3 minutos) e o `Payment` continua `CREATED`. **Quando** tento de novo, a nova chamada ao gateway leva **a mesma chave de idempotência** (o mesmo `Payment`), e não um registro novo, com **o e-mail e o telefone gravados na primeira tentativa**: e-mail ou telefone diferentes no reenvio são ignorados, para que a mesma chave vá sempre com o mesmo corpo.
- [ ] **CA21 — Dado** que a compra venceu (o cron a marcou `EXPIRED`) enquanto o gateway gerava o Pix, **quando** a resposta do gateway chega, **então** a compra **não** volta a `PENDING`: a passagem `HELD → PENDING` só é gravada se a compra ainda estiver `HELD`. O `Payment` guarda o `providerChargeId` (é a prova de que a cobrança existe no gateway) e eu recebo o `409` do CA8. Um pagamento tardio desse Pix é da US04 (RN18).
- [ ] **CA13 — Dado** um `id` de compra inexistente, ou que não é UUID, **quando** faço `POST /purchases/:id/checkout`, **então** recebo `404` "compra não encontrada" ou `400` apontando o campo, e o gateway não é chamado. Compra `EXPIRED` ou `CANCELLED` responde o `409` do CA8.
- [ ] **CA14 — Dado** a API sem `PAGAMENTO_ACCESS_TOKEN` configurada, **quando** ela sobe, **então** usa o `FakePaymentGateway` (RN20) e todo o fluxo acima funciona sem rede. Com a variável, usa o `MercadoPagoGateway`. O Access Token nunca aparece em resposta, log ou repositório, e o `.env.example` traz só o nome.

### Grade (US01, consequência da RN05/RN06 v1.9.0)

- [ ] **CA15 — Dado** um horário com reserva `CONFIRMED`, **quando** a grade pública é lida (`GET /courts/:id/slots`), **então** o horário traz, no lugar do primeiro nome, a **parte do e-mail antes do @** de quem reservou (campo `reservedBy`), e nunca o e-mail inteiro nem o telefone. A tela mostra "Reservado" e, embaixo, esse texto.

### Telas (web)

- [ ] **CA16 — Dado** a grade, **quando** toco em horários livres, **então** eles ficam selecionados (posso trocar de quadra e de dia sem perder a seleção) e aparece o botão **Reservar** com a quantidade escolhida. Horários que não estão livres não são selecionáveis.
- [ ] **CA17 — Dado** horários selecionados, **quando** clico em **Reservar**, **então** a tela de reserva abre com os horários pré-reservados, o total, um contador regressivo dos 3 minutos e o formulário de e-mail e telefone. Se algum horário saiu (CA2), vejo quais saíram. Se nenhum sobrou (CA3), volto à grade com a mensagem do `409`.
- [ ] **CA18 — Dado** que estou na tela de reserva, **quando** o contador chega a zero sem eu ter gerado o Pix, **então** sou levado de volta à grade com o aviso "O prazo de 3 minutos acabou e os horários foram liberados.".
- [ ] **CA19 — Dado** o formulário, **quando** envio com e-mail ou telefone inválido, **então** vejo o erro no campo, vindo do `fields` da API ou da validação da própria tela, e continuo na tela.
- [ ] **CA20 — Dado** o formulário válido, **quando** clico em **Gerar Pix**, **então** o botão fica desabilitado enquanto a requisição está em andamento (não dá para enviar duas vezes) e, com a resposta, vejo o QR Code, o copia e cola com um botão **Copiar**, o total e a validade de 15 minutos. Com `502` (CA12), vejo a mensagem e o botão volta a ficar habilitado para tentar de novo.

## Fora de escopo

- **Confirmação do pagamento:** webhook, botão **Conferir pagamento**, tela de espera, código de cancelamento e a mudança `PENDING → CONFIRMED`. É a US03 (#4), com `PAGAMENTO_WEBHOOK_SECRET`.
- **Expirar a compra `PENDING` aos 15 minutos** e o pagamento fora do prazo (RN18). É a US04 (#5).
- **Cartão** (Card Payment Brick, Public Key, `PAGAMENTO_PUBLIC_KEY`): o PRD segue "só Pix" (§6).
- **Retomar a tela de reserva depois de recarregar a página.** A compra vive na memória da tela; recarregou, perde a tela, e os horários caem no fim dos 3 minutos (ou ficam `PENDING` até a US04, se o Pix já foi gerado).
- Limite de tentativas em `POST /purchases` (o PRD não pede, RN22 diz "sem limite de quantidade").
- Estorno e reembolso (PRD §6).

## Abandono no meio

**Nó vermelho X1 da Jornada 1 — some no formulário, dentro dos 3 minutos.** Nada fica
preso: a pré-reserva tem prazo gravado (`holdExpiresAt`), e o `ExpirationService` a
expira mesmo sem ninguém com a tela aberta (CA7). Se a pessoa ainda estiver na tela,
o contador a devolve à grade (CA18). Se ela tentar gerar o Pix depois do prazo, mas
antes de o cron passar, o servidor recusa pelo prazo gravado, e não pelo status (CA8):
não existe Pix para compra vencida.

**A rede cai no meio da geração do Pix.** O servidor gravou o `Payment` antes de
chamar o gateway e usa o `id` dele como chave de idempotência. Se a resposta se
perdeu, a nova tentativa leva a mesma chave, e o Mercado Pago devolve o Pix já criado
em vez de cobrar de novo (CA12). Se a resposta chegou ao servidor mas não à tela, o
reenvio encontra a compra `PENDING` e recebe o mesmo Pix (CA11).

**Clique duplo em Gerar Pix.** Botão desabilitado enquanto envia (CA20) e, do lado do
servidor, o CA11.

**Some com o Pix na mão (X2) e paga e fecha a aba (X3).** São da US04 e da US03. Aqui
a compra fica `PENDING` e o horário continua ocupado (ver "Assume que").

## Assume que

| Premissa | Issue que fecha |
| --- | --- |
| Compra `PENDING` não expira: o horário fica ocupado depois dos 15 min até a US04 existir (`// TODO #5` no `ExpirationService`) | #5 |
| Ninguém confirma o pagamento: a compra fica `PENDING` mesmo com o Pix pago no sandbox (`// TODO #4` na geração do Pix) | #4 |

## Depende de

Nada fora da `main`: a grade (#2) e o cadastro de quadras (#8) já estão mesclados. A
agenda (`ScheduleRule`) é lida do banco, gravada pelo seed, enquanto a US08 (#9) não
existe.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
