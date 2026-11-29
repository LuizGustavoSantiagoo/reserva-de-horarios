---
issue: 4
status: aprovada   # rascunho | aprovada
---

# US03 — Confirmar a reserva pelo aviso de pagamento

## O problema

Depois da US02, a pessoa gera o Pix, paga, e a compra fica `PENDING` para sempre: o
sistema não sabe que o dinheiro entrou, o horário não aparece como reservado e ela não
recebe o código para cancelar. Quem pode afirmar que o Pix foi pago é só o provedor
(RN02). O navegador não pode, porque qualquer pessoa manda para a API um "foi pago"
que nunca aconteceu. Falta o sistema ouvir o provedor, conferindo que o aviso é dele
mesmo, e entregar a confirmação e o código a quem pagou.

## A história

**Como** cliente, **eu quero** que minha reserva seja confirmada assim que o Pix cair
**para que** eu não precise mandar comprovante para ninguém.

## Critérios de aceite

Definições usadas por todos os critérios abaixo:

- **Rotas públicas** (`@Public()`, o cliente não tem conta, RN05):
  - `POST /webhooks/mercadopago`: o aviso de pagamento, chamado pelo provedor;
  - `GET /purchases/:id`: a situação da compra, consultada pela tela de espera. **Só
    lê**: não muda nada no servidor;
  - `POST /purchases/:id/confirm`: o botão **Conferir pagamento**;
  - `POST /purchases/:id/cancel-code`: a entrega do código de cancelamento.

  Quem prova ser dono da compra é quem tem o `id` dela (UUID), como na US02. Nenhuma
  delas devolve e-mail, telefone nem dados do pagamento (RN06).
- **Aviso autêntico:** o cabeçalho `x-signature` (`ts` e `v1`) confere com o
  HMAC-SHA256 do manifesto `id:[data.id];request-id:[x-request-id];ts:[ts];` calculado
  com `PAGAMENTO_WEBHOOK_SECRET`, sendo `data.id` lido da **query string**, com
  comparação em tempo constante e `ts` a no máximo **5 minutos** do relógio do servidor
  (`WebhookSignatureValidator` do SDK). A assinatura é conferida **antes** de qualquer
  outra validação do pedido, e o corpo do aviso não passa por DTO: assinatura errada
  responde sempre `401`, nunca `400`.
- **Segredo do webhook:** `PAGAMENTO_WEBHOOK_SECRET` é opcional sem
  `PAGAMENTO_ACCESS_TOKEN` (provedor local, testes, CI) e **obrigatória** com ele: sem
  ela, a API não sobe e o erro cita a variável. Sem segredo configurado, nenhum aviso é
  autêntico. Só o nome aparece no `.env.example`; o valor nunca vai para resposta, log
  ou repositório.
- **Aviso de pagamento:** só o aviso de tipo `payment` é processado. Aviso sem `id` no corpo é ignorado (`200` e log), sem consultar o provedor, porque o `id` é o que o registra em `PaymentEvent` (decisão do usuário na triagem da Tarefa 4). De outros tipos
  (ex.: `merchant_order`), passada a assinatura, a resposta é `200` e nada é feito.
- **Pagamento aprovado:** o aviso **não** traz o status. Passada a assinatura, a API
  **consulta o pagamento** no provedor pelo `data.id` (fronteira `PaymentGateway`,
  RN20) e só confirma se a resposta do provedor disser: status aprovado,
  `external_reference` = `id` de uma compra, `id` do pagamento = o `providerChargeId`
  gravado nela e valor = o `amountCents` gravado (a conversão de reais para centavos é
  arredondada). Qualquer outra resposta não confirma nada.
- **Registro do aviso (`PaymentEvent`):** todo aviso autêntico de tipo `payment` que
  corresponde a uma cobrança gravada é registrado em `PaymentEvent`, com o `id` do
  aviso (campo `id` do corpo) **único**, o tipo, o corpo recebido e a hora. O registro
  é gravado **depois** da consulta ao provedor dar certo, para que um aviso respondido
  com `502` (CA5) seja processado de novo no reenvio. Aviso com `id` já registrado é
  reconhecido como repetido e não muda nada (arquitetura §2.1, item 10).
- **Confirmar a compra** é, numa transação só: a compra e todas as reservas dela passam
  de `PENDING` para `CONFIRMED`, o `Payment` passa a `APPROVED` com `paidAt` (relógio
  do servidor no momento da confirmação), e nasce o **código de cancelamento**. A
  passagem só é gravada se a compra ainda estiver `PENDING`, e é o mesmo método para o
  aviso e para o botão.
- **Código de cancelamento (RN07):** gerado com `crypto.randomBytes`, **30
  caracteres** (150 bits) de um alfabeto de 32 símbolos (letras maiúsculas e
  algarismos, sem `0/O` e `1/I`), mostrados em **6 grupos de 5** separados por hífen.
  O banco guarda o **hash SHA-256** do código sem hífens e em maiúsculas
  (`cancelCodeHash`, único), que a US05 usará para achar a compra, e uma **cópia
  temporária**, apagada na entrega (CA7).
- **Provedor local (RN20):** sem `PAGAMENTO_ACCESS_TOKEN`, a consulta ao
  `FakePaymentGateway` responde **pendente** para toda cobrança, exceto as que o
  comando de simular pagamento marcou como pagas (CA15). A marca sobrevive a reinícios
  da API. Assim, uma configuração esquecida em produção não confirma reserva de graça.

### Aviso de pagamento (API)

- [ ] **CA1 — Dado** uma compra `PENDING` com Pix gerado, **quando** chega um aviso autêntico de tipo `payment` e a consulta ao provedor diz pagamento aprovado daquela compra, **então** a compra é confirmada, o aviso é registrado em `PaymentEvent`, o `POST /webhooks/mercadopago` responde `200` e a grade pública passa a mostrar os horários como **Reservado** com a parte do e-mail antes do @ (CA15 da US02).
- [ ] **CA2 — Dado** um aviso com `x-signature` ausente ou inválida, segredo errado, `ts` fora da tolerância ou `data.id` diferente do assinado, **quando** ele chega, **então** a resposta é `401`, o provedor **não é consultado** e **nada muda** na compra, no pagamento nem em `PaymentEvent`.
- [ ] **CA3 — Dado** um aviso autêntico em que a consulta ao provedor diz que o pagamento **não** está aprovado (pendente, recusado ou cancelado), ou não existe, ou o `external_reference`, o `id` ou o valor não batem com uma compra `PENDING`, ou a compra não existe, **quando** ele é processado, **então** a resposta é `200` (para o provedor parar de reenviar), a compra e o pagamento não mudam e o motivo vai para o log.
- [ ] **CA4 — Dado** o mesmo aviso chegando duas vezes, ou dois avisos diferentes do mesmo pagamento aprovado, **quando** eles são processados, **então** a compra é confirmada uma única vez (um código de cancelamento só, um `paidAt` só) e o segundo responde `200` sem mudar nada. O aviso repetido (mesmo `id`) é reconhecido pelo registro em `PaymentEvent`.
- [ ] **CA5 — Dado** que o provedor não responde ou falha (erro de rede, tempo esgotado, erro 5xx) ao ser consultado, **quando** chega um aviso autêntico, **então** a resposta é `502` (para o provedor reenviar depois), nada muda e nada é registrado em `PaymentEvent`.
- [ ] **CA6 — Dado** um aviso autêntico de tipo diferente de `payment`, **quando** ele chega, **então** a resposta é `200`, o provedor não é consultado e nada muda.

### Tela de espera e confirmação

- [ ] **CA7 — Dado** uma compra, **quando** faço `GET /purchases/:id`, **então** recebo `200` com `{ "data": { "status", "totalCents", "slots": [ { "courtId", "startsAt", "priceCents" } ] } }` e nada muda no servidor. **Quando** faço `POST /purchases/:id/cancel-code` com a compra `CONFIRMED` e a cópia temporária ainda guardada, **então** recebo `200` com `{ "data": { "cancelCode" } }` e a cópia é apagada na mesma operação, de forma que só uma resposta recebe o código, mesmo com pedidos simultâneos. Com a cópia já entregue, recebo `410` "O código de cancelamento já foi entregue."; com a compra em outro status, `409` "Esta compra ainda não foi confirmada.". Nas três rotas com `:id`, id inexistente responde `404` "compra não encontrada" e id que não é UUID responde `400` apontando o campo.
- [ ] **CA8 — Dado** que gerei o Pix, **quando** a tela mostra o Pix, **então** ela mostra desde o início a mensagem "Se a confirmação estiver demorando, use o botão para conferir." e o botão **Conferir pagamento**, e consulta a compra sozinha a cada **5 segundos**, parando quando a compra é confirmada ou quando saio da tela. Se uma consulta falhar, ela mostra "Sem conexão, tentando de novo…" e continua tentando; o aviso some quando a consulta volta a funcionar.
- [ ] **CA9 — Dado** que estou na tela de espera, **quando** a compra fica `CONFIRMED` (pela consulta ou pelo botão), **então** a tela obtém o código (do `POST /confirm`, se veio nele, ou do `POST /purchases/:id/cancel-code`) e mostra a confirmação com os horários reservados, o **código de cancelamento**, um botão **Copiar** e o aviso de que ele não será mostrado de novo.

### Conferir pagamento

- [ ] **CA10 — Dado** uma compra `PENDING`, **quando** clico em **Conferir pagamento** (`POST /purchases/:id/confirm`), **então** o sistema consulta o provedor pela cobrança gravada: se foi paga, a compra é confirmada (mesmo método do aviso) e a resposta é `200` com a situação da compra e o `cancelCode`, que é entregue e apagado como no CA7; se não foi, a resposta é `200` com a compra ainda `PENDING`, sem código, e vejo "O pagamento ainda não foi identificado." sem sair da espera.
- [ ] **CA11 — Dado** que o aviso e o botão acontecem para a mesma compra, ao mesmo tempo ou em sequência, **quando** os dois são processados, **então** a compra é confirmada uma única vez, com um código só, entregue uma única vez. Quem chegar depois encontra a compra `CONFIRMED`, não grava nada e responde sem o código; a tela não trata isso como erro (busca o código como no CA9).
- [ ] **CA12 — Dado** uma compra `HELD`, `EXPIRED` ou `CANCELLED`, **quando** clico em **Conferir pagamento**, **então** recebo `409` "Esta compra não está aguardando pagamento." e o provedor não é consultado. Compra `CONFIRMED` responde `200` com a situação atual, sem código e sem consultar o provedor.
- [ ] **CA13 — Dado** que o provedor falha ao ser consultado, **quando** clico em **Conferir pagamento**, **então** recebo `502` "Não foi possível conferir o pagamento agora. Tente de novo.", vejo a mensagem e continuo na espera.
- [ ] **CA14 — Dado** mais de **5** cliques em **Conferir pagamento** por minuto vindos da mesma origem, **quando** chega o próximo, **então** recebo `429`, o provedor não é consultado e vejo "Muitas tentativas. Aguarde um minuto e tente de novo." sem sair da espera (arquitetura §2.1, item 7). O limite do login continua o mesmo.

### Provedor local

- [ ] **CA15 — Dado** a API sem `PAGAMENTO_ACCESS_TOKEN` e com `PAGAMENTO_WEBHOOK_SECRET`, **quando** rodo o comando de terminal de simular pagamento com o `id` de uma compra `PENDING`, **então** ele marca a cobrança dela como paga no provedor local e envia ao `POST /webhooks/mercadopago` um aviso assinado com o `data.id` dela; a compra é confirmada pelo mesmo caminho do CA1 e a tela de espera vira a confirmação com o código. Sem o comando, a consulta ao provedor local responde pendente, e o **Conferir pagamento** mostra "O pagamento ainda não foi identificado.". O comando recusa com mensagem clara se faltar o segredo ou a compra não tiver Pix, e nunca mostra o segredo.
- [ ] **CA16 — Dado** a API com `PAGAMENTO_ACCESS_TOKEN` e sem `PAGAMENTO_WEBHOOK_SECRET`, **quando** ela sobe, **então** o boot falha com um erro que cita `PAGAMENTO_WEBHOOK_SECRET`.

### Volta à grade

- [ ] **CA17 — Dado** que estou na tela de confirmação, **quando** clico em **Voltar para a grade**, **então** vou para a grade pública e o horário que comprei aparece como **Reservado** com a parte do meu e-mail antes do @.

## Fora de escopo

- **Pagamento que chega com a compra já `EXPIRED`** (RN18) e expirar a compra `PENDING` aos 15 minutos: US04 (#5). Aqui esse aviso cai no CA3 (não confirma) com `// TODO #5`.
- **Cancelar com o código:** US05 (#6). Aqui o código só nasce e é entregue.
- **Recuperar o código** depois de fechar a aba: decidido na jornada (X3) que não existe; quem perdeu fala com o administrador (US11).
- Reembolso, estorno e chargeback (PRD §6).
- Aviso de pagamento de cartão e da API de Orders do Mercado Pago (o projeto é só Pix, Payments API).
- Retomar a tela de espera depois de recarregar a página (a compra vive na memória da tela, como na US02).
- Cadastrar a URL do webhook no painel do Mercado Pago e o túnel ou a VPS para recebê-lo: passo manual de configuração, fora do código.

## Abandono no meio

**Nó vermelho X3 da Jornada 1: paga e fecha a aba antes de ver o código.** A reserva
vale. O aviso chega mesmo sem ninguém na tela e confirma a compra (CA1), e o horário
aparece reservado na grade. O que se perde é o código: ele só é entregue a quem pede
pela compra, uma vez (CA7), e não há canal de recuperação. Quem perdeu fala com o
administrador (US11). A cópia temporária fica no banco até alguém pedi-la; como só o
dono tem o `id`, isso não abre porta nova, mas é um segredo em claro no banco enquanto
ninguém pede.

**O aviso demora ou nunca chega** (rede do provedor, túnel fora do ar, URL errada no
painel). A tela mostra desde o início o **Conferir pagamento** (CA8), que pergunta ao
provedor do lado do servidor (CA10). Nada que o navegador envie afirma pagamento (RN02).

**O aviso chega duas vezes, ou junto com o botão.** O provedor reenvia quando não
recebe `200` rápido, e o botão pode ser clicado enquanto o aviso é processado. O aviso
repetido é reconhecido pelo registro em `PaymentEvent`, e a passagem para `CONFIRMED`
só é gravada se a compra ainda estiver `PENDING`, então só um caminho confirma e só um
código nasce (CA4, CA11).

**Alguém chama o webhook se passando pelo provedor.** Sem a assinatura certa, `401` e
nada muda (CA2). Com uma assinatura válida reaproveitada, o `ts` fora da tolerância
recusa. E mesmo um aviso autêntico não afirma nada sozinho: quem diz se foi pago é a
consulta ao provedor (CA3).

**O provedor está fora do ar quando o aviso chega.** A API responde `502` e o provedor
reenvia depois (CA5); pelo botão, a tela mostra o erro e deixa tentar de novo (CA13).

**A conexão da tela cai durante a espera.** A tela avisa e continua tentando (CA8). Se
a compra for confirmada nesse meio-tempo, o código continua guardado até a tela voltar
e pedi-lo (CA9).

**A pessoa recarrega a página na espera.** Perde a tela (fora de escopo), mas não a
reserva: o aviso confirma mesmo assim. O código se perde como no X3.

## Assume que

| Premissa | Issue que fecha |
| --- | --- |
| Compra `PENDING` não expira aos 15 min, e pagamento de compra `EXPIRED` não é confirmado (`// TODO #5` no processamento do aviso) | #5 |

## Depende de

Nada fora da `main`: a US02 (#3, PR #33) já está mesclada.

## Dúvidas em aberto

| # | Dúvida | Quem responde |
| --- | --- | --- |
