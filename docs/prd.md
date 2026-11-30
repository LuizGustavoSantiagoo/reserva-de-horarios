# 📄 Product Requirements Document (PRD)

**Projeto:** Reserva de Horários em Quadras de Areia
**Versão:** 1.11.0
**Última atualização:** 2026-11-29

> 🤖 **Este documento é a fonte da verdade sobre o QUE o produto faz.** Regra de
> negócio que não estiver aqui não existe — nem para a equipe, nem para a IA.
> Tecnologia **não** se discute aqui: isso é assunto do `architecture.md`.

---

## 🎯 1. Visão Geral e Objetivo

**O problema:** Hoje o dono de quadra de areia administra as reservas na mão, pelas
redes sociais. Cada horário vendido custa uma conversa: alguém chama no direct,
pergunta o que está livre, ele confere a agenda, responde, combina o Pix, espera o
comprovante e anota. É tempo preso no celular — e, mesmo assim, o horário pode
acabar prometido a duas pessoas ou ficar preso por alguém que nunca pagou.

**A solução:** Uma plataforma onde o administrador mantém os dados da arena, cadastra as
quadras e a agenda semanal, e o cliente reserva sozinho: abre a grade, vê o que está livre,
escolhe o horário, informa e-mail e telefone, paga por Pix e sai com a reserva
confirmada. **O pagamento é o que confirma** — enquanto não é pago, o horário não é
de ninguém.

**Como saberemos que deu certo:**

1. Dois clientes tentam o mesmo horário da mesma quadra e **só um consegue** — não
   existe reserva duplicada.
2. Uma reserva cujo Pix venceu sem pagamento **cai sozinha** e o horário volta a ficar
   disponível na grade, sem ninguém precisar limpar nada na mão.
3. O administrador abre a agenda do dia e **vê os horários ocupados e pagos**, sem
   conferir print de comprovante.
4. Uma reserva vai do início ao fim **sem ninguém responder nada** no WhatsApp ou
   no Instagram.

---

## 📖 2. Glossário Ubíquo

| Termo | Significa | Não confundir com |
| :---- | :-------- | :---------------- |
| **Arena** | O local onde ficam as quadras de areia. Tem nome e endereço. O sistema atende **uma única arena**, que já existe desde a instalação: ela não é criada nem excluída, só tem os dados editados. | **Quadra** — a arena é o endereço; a quadra é cada espaço de jogo dentro dele. |
| **Quadra** | Uma quadra de areia dentro de uma arena. É dela que se reserva horário. Pode ser **inativada**: sai da grade pública e não recebe reserva nova até ser reativada. | **Arena** — a arena é uma só; as quadras são várias dentro dela. |
| **Horário** | Uma faixa de **1 hora** de uma quadra específica em um dia (ex.: quadra 2, sábado, 19h–20h). É o que o cliente compra. | **Reserva** — o horário existe mesmo que ninguém compre; a reserva é alguém tendo comprado ele. |
| **Agenda** | Os horários da semana que o administrador deixa sempre livres para reserva (ex.: seg a sex, 8h–22h, de hora em hora), com o preço de cada faixa. É a regra que gera os horários. | **Horário** — a agenda é a regra que se repete toda semana; o horário é o pedaço de tempo de um dia concreto. |
| **Reserva** | O direito de usar um horário, conquistado por quem pagou. | **Reserva pendente** — enquanto não pagou, o horário está só segurado e cai sozinho no prazo. |
| **Compra** | Um ou mais horários, de quaisquer quadras e dias, escolhidos juntos pelo cliente, pagos com **um único Pix** e cancelados com **um único código**. Cada horário da compra vira uma reserva própria. | **Reserva** — a reserva é de um horário; a compra é o pacote que o cliente paga de uma vez. |
| **Pré-reserva** | O horário segurado enquanto alguém está na tela de reserva preenchendo os dados. Dura 3 minutos e cai sozinha se a pessoa desistir. | **Reserva pendente** — a pré-reserva ainda não tem e-mail, telefone nem Pix; é só o horário travado para quem chegou primeiro. |
| **Reserva pendente** | Reserva criada e aguardando a confirmação do Pix. Segura o horário enquanto a cobrança estiver válida, mas não dá direito a nada. | **Reserva** (confirmada) — só o pagamento confirmado transforma uma na outra. |
| **Cliente** | Quem quer jogar e reserva o horário. Não tem conta: identifica-se com e-mail e telefone. Decide o que vai jogar na hora — o sistema não pergunta. | **Administrador** — o cliente compra; o administrador opera. |
| **Administrador** | Quem opera o sistema: mantém os dados da arena, cadastra as quadras, define a agenda e vê as reservas. Entra com login e senha. | **Cliente** — ver acima. **Operador** — ver abaixo. |
| **Operador** | Funcionário da arena que atende no dia a dia. Entra no painel com login e senha, numa conta que só o administrador cria, e alcança só o que o papel dele permite. | **Administrador** — o operador trabalha no painel, mas não administra: não mexe na arena, nas quadras, na agenda nem nas contas. |
| **Pagamento** | O Pix que confirma a reserva. Sem ele, a reserva não vale. | **Reserva** — a reserva é o direito; o pagamento é a prova de que o dinheiro entrou. |
| **Pagamento fora do prazo** | Pix pago cujo aviso chega depois de a compra já ter expirado. Os horários ainda livres são confirmados na hora; os que já forem de outra pessoa ficam de fora, e o pagamento fica registrado para o administrador. | **Reserva pendente** — a pendente ainda está no prazo; esta perdeu o prazo, mas o dinheiro entrou. |
| **Código de cancelamento** | O código imprevisível mostrado ao cliente quando o pagamento é confirmado. Sozinho, é o que permite cancelar os horários daquela compra. | **Senha** — não identifica ninguém e não dá acesso a painel: quem tem o código cancela, e só os horários daquela compra. |
| **Bloqueio** | Marcação do administrador que tira um horário da grade (manutenção, evento, jogo pago na hora). | **Reserva** — bloqueio não tem cliente nem pagamento. |

---

## 👤 3. Atores e Permissões

> ⚠️ A coluna **"Não pode"** vira Guard e controle de role na API.

| Ator | Quem é | Pode | Não pode |
| :--- | :----- | :--- | :------- |
| **Cliente** | Qualquer pessoa, **sem conta**. Identifica-se com e-mail e telefone na hora de reservar. | Ver a arena, as quadras e a grade de horários; reservar um ou mais horários livres numa compra; pagar por Pix; ver o próprio código de cancelamento; cancelar a própria reserva apresentando o código. | Editar a arena; cadastrar quadra ou agenda; bloquear horário; ver telefone ou dados de pagamento de outros clientes; cancelar ou alterar reserva de outra pessoa. |
| **Administrador** | Quem opera o sistema. Entra com **login e senha**. | Editar os dados da arena; cadastrar, editar e inativar quadras; definir a agenda; ver todas as reservas com e-mail, telefone e situação do pagamento; bloquear e desbloquear horário; cancelar qualquer reserva; cadastrar contas de operador e ver todas as contas do painel. | Criar ou excluir a arena; alterar o valor de um pagamento já confirmado; apagar o histórico de pagamentos (é a prova de que o dinheiro entrou). |
| **Operador** | Funcionário da arena. Entra com **login e senha**, numa conta criada pelo administrador. | Entrar no painel e ver o próprio perfil; ver os dados da arena e a lista de quadras, ativas e inativas, só para leitura (US07). O que mais ele faz no painel entra com a história que o incluir (a agenda do dia, US09). | Tudo o que é só do administrador: editar a arena; cadastrar, editar, inativar ou reativar quadra; cadastrar agenda; bloquear horário; cancelar reserva; cadastrar contas; ver a conta de outro usuário. |

> 🔐 Como o cliente não tem conta, **toda a autenticação (JWT) e o controle por role
> vivem do lado do painel** — administrador e operador: a grade e a reserva são
> públicas; tudo do painel exige token válido, e o papel decide o que cada um alcança.

---

## 📝 4. Escopo Funcional (User Stories)

> Toda story nasce `⚪ Draft` — **só o aluno promove a `🟡 Ready`**; `🟢 Live` é
> quando o PR da história mescla.

### US01 — Ver a grade pública de horários · `Must Have` · `S` · Status: `🟢 Live`

**Como** cliente, **eu quero** ver os horários de uma quadra em um dia **para que**
eu saiba o que está livre sem perguntar para ninguém.

**Critérios de aceite:**

- [ ] **Dado** uma quadra com agenda definida para o dia, **quando** eu abro a grade dessa quadra, **então** vejo cada horário do dia com sua situação: livre, reservado ou bloqueado.
- [ ] **Dado** um horário reservado, **quando** eu olho a grade, **então** vejo apenas **Reservado** e, embaixo, a **parte do e-mail antes do @** de quem reservou, e nunca o e-mail inteiro nem o telefone.
- [ ] **Dado** uma quadra sem agenda naquele dia, **quando** eu abro a grade, **então** vejo uma mensagem dizendo que não há horários nesse dia, e não uma tela em branco.
- [ ] **Dado** um horário cujo início já passou, **quando** eu vejo a grade, **então** ele aparece como indisponível e não oferece reserva.
- [ ] **Dado** um horário que outra pessoa está reservando agora, **quando** eu vejo a grade, **então** ele aparece como **em reserva** e não me deixa escolhê-lo.

**Regras relacionadas:** RN06, RN08, RN09, RN16

---

### US02 — Reservar horários e gerar o Pix · `Must Have` · `M` · Status: `🟢 Live`

**Como** cliente, **eu quero** escolher um ou mais horários livres e pagar tudo com um só
Pix **para que** os horários fiquem guardados no meu nome sem depender de conversa.

**Critérios de aceite:**

- [ ] **Dado** horários livres, de quaisquer quadras e dias, **quando** eu os escolho e abro a tela de reserva, **então** todos ficam **pré-reservados para mim por 3 minutos** e saem da grade como disponíveis.
- [ ] **Dado** que um dos horários escolhidos está pré-reservado por outra pessoa, **quando** abro a tela de reserva, **então** ele fica de fora da compra, sou avisado de qual saiu e os demais seguem pré-reservados para mim; se nenhum sobrar, sou avisado de que alguém está reservando agora e que os horários podem voltar em instantes.
- [ ] **Dado** que abri a tela e **não** concluí em 3 minutos, **quando** o prazo termina, **então** a pré-reserva de todos os horários é cancelada, **sou levado de volta à grade de horários** e eles aparecem livres de novo, disponíveis para qualquer pessoa — inclusive para eu tentar outra vez.
- [ ] **Dado** os horários pré-reservados para mim, **quando** informo e-mail e telefone e confirmo, **então** o sistema cria uma **compra** com uma **reserva pendente** para cada horário, mantém os horários segurados e me apresenta **um único Pix** com a soma dos valores definidos na agenda.
- [ ] **Dado** que um dos horários foi reservado por outra pessoa, **quando** eu confirmo, **então** ele fica de fora da compra, sou avisado de qual saiu e o Pix cobra só os que ficaram; se nenhum sobrar, sou recusado **e nenhuma cobrança é gerada**.
- [ ] **Dado** e-mail ou telefone em branco ou inválido, **quando** envio, **então** recebo o erro indicando o campo e nenhuma reserva é criada.
- [ ] **Dado** um horário bloqueado ou já iniciado, **quando** tento incluí-lo na compra, **então** sou recusado.

**Regras relacionadas:** RN01, RN05, RN08, RN09, RN10, RN16, RN17, RN22

---

### US03 — Confirmar a reserva pelo aviso de pagamento · `Must Have` · `M` · Status: `🟢 Live`

**Como** cliente, **eu quero** que minha reserva seja confirmada assim que o Pix cair
**para que** eu não precise mandar comprovante para ninguém.

**Critérios de aceite:**

- [ ] **Dado** uma compra pendente com Pix gerado, **quando** chega o aviso de **pagamento aprovado**, **então** todas as reservas da compra passam a **confirmadas**, o pagamento fica registrado e a grade pública passa a mostrar os horários como reservados com a parte do meu e-mail antes do @.
- [ ] **Dado** que meu pagamento foi confirmado, **quando** vejo a tela de confirmação, **então** ela me mostra os horários reservados e o **código de cancelamento** da compra.
- [ ] **Dado** um aviso com assinatura inválida ou segredo errado, **quando** ele chega, **então** é recusado e **nada muda** no estado da compra.
- [ ] **Dado** o mesmo aviso chegando duas vezes, **quando** ele é processado, **então** a compra continua confirmada uma única vez, sem pagamento duplicado.
- [ ] **Dado** que estou na tela de espera da confirmação, **quando** ela abre, **então** vejo, desde o início, a mensagem *"se a confirmação estiver demorando, use o botão para conferir"* e o botão **Conferir pagamento**.
- [ ] **Dado** que o aviso de pagamento ainda não chegou, **quando** clico em **Conferir pagamento**, **então** o sistema pergunta ao provedor se a cobrança foi paga: se foi, a compra é confirmada como se o aviso tivesse chegado e vejo a confirmação com o código; se não foi, continuo na espera, avisado de que o pagamento ainda não foi identificado.
- [ ] **Dado** que o aviso e a conferência pelo botão acontecem para a mesma compra, **quando** os dois são processados, **então** a compra é confirmada uma única vez, sem pagamento duplicado.

**Regras relacionadas:** RN02, RN03, RN07, RN11, RN20, RN22

---

### US04 — Liberar o horário quando o Pix vence · `Must Have` · `S` · Status: `🟡 Ready`

**Como** administrador, **eu quero** que a reserva com Pix vencido caia sozinha **para
que** o horário não fique preso por quem desistiu.

**Critérios de aceite:**

- [ ] **Dado** uma compra pendente, **quando** a validade da cobrança termina sem pagamento, **então** todas as reservas dela são marcadas como expiradas e os horários voltam a aparecer livres na grade — sem depender de ninguém abrir tela alguma.
- [ ] **Dado** que o cliente ainda está na tela de pagamento, **quando** a validade da cobrança termina, **então** a tela avisa que o tempo acabou e a compra foi cancelada, e oferece voltar à grade para tentar de novo.
- [ ] **Dado** uma reserva já confirmada, **quando** a validade daquela cobrança termina, **então** nada acontece — reserva paga não cai.
- [ ] **Dado** que a expiração é tentada duas vezes na mesma reserva, **quando** é processada, **então** ela continua expirada uma única vez e o horário não é liberado duas vezes.
- [ ] **Dado** uma compra expirada cujos horários **ainda estão livres**, **quando** o pagamento dela é detectado, **então** as reservas são **confirmadas na hora**, o código de cancelamento é gerado e os horários aparecem reservados na grade.
- [ ] **Dado** uma compra expirada em que parte dos horários **já foi reservada por outra pessoa**, **quando** o pagamento dela é detectado, **então** só os horários ainda livres são confirmados, a reserva de quem chegou antes continua valendo, e o pagamento fica registrado no painel do administrador com os horários que não puderam ser entregues.

**Regras relacionadas:** RN01, RN03, RN17, RN18, RN20, RN22

---

### US05 — Cancelar a própria reserva · `Must Have` · `S` · Status: `🟡 Ready`

**Como** cliente, **eu quero** cancelar horários da minha compra com o código que recebi
**para que** eu libere o que não puder usar.

**Critérios de aceite:**

- [ ] **Dado** uma compra confirmada, **quando** informo o código de cancelamento, **então** vejo os horários dela e cancelo todos ou só os que escolher; os cancelados voltam a ficar livres na grade e os demais continuam valendo.
- [ ] **Dado** que estou cancelando, **quando** confirmo, **então** a tela me avisa que **o valor pago não é devolvido**.
- [ ] **Dado** um código inexistente ou sem horário que ainda possa ser cancelado, **quando** envio, **então** recebo uma recusa genérica, **sem** que nenhum dado de reserva seja revelado.
- [ ] **Dado** que errei o código várias vezes seguidas, **quando** passo do limite de tentativas, **então** sou bloqueado temporariamente de tentar de novo.
- [ ] **Dado** um horário da compra que já começou, **quando** tento cancelá-lo, **então** sou recusado — os horários que ainda não começaram continuam canceláveis.

**Regras relacionadas:** RN04, RN07, RN12, RN19, RN22

---

### US06 — Entrar no painel como administrador ou operador · `Must Have` · `S` · Status: `🟢 Live`

**Como** administrador ou operador, **eu quero** entrar no painel com e-mail e senha
**para que** só quem trabalha na arena chegue ao painel, e cada um alcance só o que o
seu papel permite.

**Critérios de aceite:**

- [ ] **Dado** credenciais válidas, **quando** faço login, **então** recebo acesso ao painel.
- [ ] **Dado** senha errada, **quando** tento entrar, **então** recebo um erro genérico, sem dizer se o usuário existe.
- [ ] **Dado** uma rota administrativa, **quando** ela é acessada sem autenticação válida, **então** o acesso é negado.
- [ ] **Dado** que sou administrador, **quando** cadastro um operador com e-mail e senha, **então** ele passa a poder entrar, e a senha nunca é devolvida nem guardada em claro.
- [ ] **Dado** que sou operador, **quando** tento uma operação que é só do administrador, ou ver a conta de outro usuário, **então** sou recusado.
- [ ] **Dado** que errei o login várias vezes seguidas, **quando** passo do limite de tentativas, **então** sou bloqueado temporariamente de tentar de novo.

**Regras relacionadas:** RN13, RN24

---

### US07 — Gerenciar a arena e cadastrar quadras · `Must Have` · `M` · Status: `🟢 Live`

**Como** administrador, **eu quero** manter os dados da arena e cadastrar suas quadras **para que**
elas possam receber agenda e reservas.

**Critérios de aceite:**

- [ ] **Dado** que estou autenticado, **quando** edito o nome ou o endereço da arena, **então** os novos dados passam a valer.
- [ ] **Dado** que estou autenticado, **quando** cadastro uma quadra com nome, **então** ela fica na arena e disponível para receber agenda.
- [ ] **Dado** campos obrigatórios vazios, **quando** envio, **então** recebo o erro por campo e nada é salvo.
- [ ] **Dado** que estou autenticado, **quando** tento criar uma nova arena ou excluir a arena, **então** sou recusado.
- [ ] **Dado** uma quadra sem reservas futuras ativas, **quando** eu a inativo, **então** ela sai da grade pública e não recebe reserva nova até eu reativá-la.
- [ ] **Dado** uma quadra com reservas futuras ativas, **quando** tento excluí-la ou inativá-la, **então** sou impedido e orientado a cancelar as reservas antes.
- [ ] **Dado** que não estou autenticado, **quando** tento cadastrar ou editar, **então** sou recusado.
- [ ] **Dado** que sou operador, **quando** abro as quadras no painel, **então** vejo a arena e a lista de quadras, mas sou recusado ao cadastrar, editar, inativar ou reativar quadra, ou ao editar a arena.

**Regras relacionadas:** RN13, RN14, RN21

---

### US08 — Definir a agenda semanal da quadra · `Must Have` · `M` · Status: `🟡 Ready`

**Como** administrador, **eu quero** definir os dias e horas que a quadra fica aberta
e o preço de cada faixa **para que** a grade se gere sozinha toda semana.

**Critérios de aceite:**

- [ ] **Dado** uma quadra, **quando** defino dias da semana, faixa de horas e preço, **então** a grade dessa quadra passa a oferecer horários livres de **1 hora**, começando em hora cheia, nesses períodos.
- [ ] **Dado** faixas diferentes, **quando** defino preços diferentes, **então** cada faixa carrega o próprio valor (sábado 19h pode custar mais que terça 14h).
- [ ] **Dado** que existem reservas confirmadas em horários afetados, **quando** altero a agenda, **então** essas reservas são preservadas e a mudança vale apenas para horários ainda não reservados.
- [ ] **Dado** uma faixa inválida (hora final antes da inicial, ou faixa que não começa e termina em hora cheia), **quando** salvo, **então** recebo erro e nada é gravado.

**Regras relacionadas:** RN10, RN13, RN15, RN23

---

### US09 — Ver a agenda do dia · `Must Have` · `M` · Status: `🟡 Ready`

**Como** administrador, **eu quero** ver as reservas do dia com e-mail, telefone e
situação do pagamento **para que** eu receba quem chega sem conferir comprovante.

**Critérios de aceite:**

- [ ] **Dado** que estou autenticado, **quando** abro a agenda de um dia, **então** vejo **só os horários reservados** (pendentes e confirmados), com o e-mail, o telefone e a situação do pagamento — horários livres e bloqueados não aparecem.
- [ ] **Dado** um pagamento fora do prazo cujo horário **já era de outra pessoa**, **quando** abro a agenda do dia, **então** vejo esse pagamento destacado, com e-mail, telefone e valor, para tratar com a pessoa.
- [ ] **Dado** um dia sem nenhuma reserva, **quando** o abro, **então** vejo uma mensagem clara de dia vazio.
- [ ] **Dado** que não estou autenticado, **quando** tento abrir, **então** sou recusado — **telefone nunca aparece em rota pública**.

**Regras relacionadas:** RN06, RN13, RN18

---

### US10 — Bloquear um horário · `Should Have` · `S` · Status: `🟡 Ready`

**Como** administrador, **eu quero** bloquear um horário **para que** manutenção,
evento ou jogo pago na hora não sejam vendidos pelo sistema.

**Critérios de aceite:**

- [ ] **Dado** um horário livre, **quando** eu o bloqueio informando o motivo, **então** ele deixa de ser reservável e aparece como bloqueado na grade.
- [ ] **Dado** um horário com reserva confirmada, **quando** tento bloqueá-lo, **então** sou impedido e orientado a cancelar a reserva antes.
- [ ] **Dado** um horário bloqueado, **quando** eu o desbloqueio, **então** ele volta a ficar livre na grade.

**Regras relacionadas:** RN08, RN13

---

### US11 — Cancelar qualquer reserva pelo painel · `Should Have` · `S` · Status: `🟡 Ready`

**Como** administrador, **eu quero** cancelar uma reserva **para que** eu resolva o
imprevisto de quem pediu cancelamento por fora.

**Critérios de aceite:**

- [ ] **Dado** uma reserva confirmada, **quando** eu a cancelo informando o motivo, **então** o horário volta a ficar livre e o cancelamento fica registrado com autor e motivo.
- [ ] **Dado** uma reserva já cancelada ou expirada, **quando** tento cancelá-la, **então** sou impedido.
- [ ] **Dado** que não estou autenticado, **quando** tento cancelar, **então** sou recusado.

**Regras relacionadas:** RN04, RN13

---

## 🛡️ 5. Regras de Negócio (Constraints)

| ID | Regra | Usada em |
| :-- | :---- | :------- |
| RN01 | Um horário tem no máximo **uma retenção ativa**. Pré-reserva, reserva pendente e reserva confirmada ocupam o horário; expirada ou cancelada, não. | US02, US04 |
| RN02 | A reserva só é confirmada pelo **provedor de pagamento**, por um de dois caminhos: o **aviso de pagamento**, depois de autenticado, ou a **consulta que o próprio sistema faz ao provedor** quando o cliente usa o botão **Conferir pagamento**. Nos dois, quem afirma que o Pix foi pago é o provedor, nunca o cliente: comprovante enviado pelo cliente não confirma nada. | US03 |
| RN03 | A cobrança Pix nasce válida por **15 minutos**, contados do instante em que é gerada, e a reserva pendente cai quando essa validade termina. O provedor avisa quando o Pix é **pago**, mas **não avisa quando ele vence** — não existe aviso de vencimento para esperar. Quem percebe o fim do prazo e expira a reserva é o **próprio sistema**, por um caminho único; *como* isso é feito é assunto do `architecture.md`. | US03, US04 |
| RN04 | Cancelamento **não gera reembolso** pelo sistema. | US05, US11 |
| RN05 | O cliente é identificado por **e-mail e telefone**; não existe conta de cliente. O e-mail substitui o nome porque o provedor de pagamento exige o e-mail de quem paga em toda cobrança. | US02 |
| RN06 | A grade pública mostra apenas a **parte do e-mail antes do @** de quem reservou, nunca o e-mail inteiro. Telefone e dados de pagamento só aparecem para o administrador autenticado. | US01, US09 |
| RN07 | O **código de cancelamento** é entregue ao cliente na confirmação do pagamento e **autoriza sozinho** o cancelamento dos horários daquela compra. Por isso precisa ser imprevisível: não pode ser sequencial nem derivável de dado público. Quem tiver o código cancela — é responsabilidade do cliente não repassá-lo. | US03, US05 |
| RN08 | Horário **bloqueado** não pode ser reservado. | US01, US02, US10 |
| RN09 | Não se reserva horário **cujo início já passou**. | US01, US02 |
| RN10 | O valor cobrado é o **preço vigente na agenda no momento da reserva**, e não muda depois — alteração de preço não afeta reserva já criada. | US02, US08 |
| RN11 | Pagamento confirmado **não pode ter o valor alterado nem ser apagado**. | US03 |
| RN12 | O cliente cancela cada horário **até o início dele**; depois disso, aquele horário não. | US05 |
| RN13 | Toda operação administrativa exige **autenticação válida**; rota pública nunca expõe telefone nem dado de pagamento. | US06–US11 |
| RN14 | Quadra com **reserva futura ativa** não pode ser excluída nem inativada; o sistema barra a operação e informa quantas reservas existem. | US07 |
| RN15 | Alterar a agenda **não desfaz reserva confirmada**; vale só para horários ainda não reservados. | US08 |
| RN18 | Pagamento confirmado **depois** de a compra expirar: os horários que **ainda estiverem livres** são **confirmados na hora**, como se o aviso tivesse chegado no prazo. Os que **já pertencerem a outra pessoa** ficam com quem chegou antes: nada muda na grade para eles, e o pagamento fica registrado e visível para o administrador, com os horários que não puderam ser entregues, para conversa humana — sem reembolso pelo sistema. Dinheiro que entrou não some da tela. | US04, US09 |
| RN19 | Tentativas de cancelamento são **limitadas por origem** (proposta: 5 tentativas a cada 10 minutos). Passou do limite, a origem é barrada temporariamente. É o que torna inviável varrer códigos por tentativa e erro. | US05 |
| RN16 | Abrir a tela de reserva dos horários escolhidos os **pré-reserva por 3 minutos**: nesse período mais ninguém os escolhe. Terminado o prazo sem Pix gerado, a pré-reserva é cancelada sem aviso prévio nem renovação, o cliente volta para a grade e os horários ficam livres para qualquer um. | US01, US02 |
| RN17 | Os dois prazos são **sequenciais, não somados**, e têm donos diferentes: os 3 minutos da pré-reserva são contados **pelo sistema**; depois do Pix gerado, quem manda é **a validade de 15 minutos da cobrança** (RN03), na mão do provedor. | US02, US03, US04 |
| RN20 | **Nenhum dinheiro real transita nesta entrega.** O provedor de pagamento é usado em **ambiente de testes**, onde a cobrança Pix existe de verdade e o pagamento é simulado sob demanda — é assim que o fluxo é demonstrado no vídeo. O sistema conversa com o provedor por uma **única fronteira** e precisa continuar funcionando **sem credencial nenhuma configurada**, com um provedor local no lugar: é o que permite rodar o projeto e passar nos testes sem rede e sem chave de terceiro. | US02, US03, US04 |
| RN21 | O sistema atende **uma única arena**, que já existe desde a instalação. Pelo painel ela **não é criada nem excluída**: o administrador só edita nome e endereço. | US07 |
| RN22 | Uma **compra** reúne um ou mais horários, de quaisquer quadras e dias, **sem limite de quantidade**, pagos com **um único Pix** pela soma dos preços e cancelados com **um único código**. Cada horário vira uma reserva própria. Horário que não puder ser reservado sai da compra: antes do Pix, o valor é recalculado; depois do Pix, vale a RN18. Cancelar parte da compra não devolve dinheiro (RN04). | US02, US03, US04, US05 |
| RN23 | Todo horário dura **1 hora** e começa em **hora cheia**. | US08 |
| RN24 | Tentativas de login são **limitadas por origem**: 5 tentativas a cada 10 minutos. Passou do limite, a origem é barrada temporariamente. É o que torna inviável descobrir a senha por tentativa e erro. | US06 |

---

## 🚫 6. Fora de Escopo (Non-goals)

- **Cadastro de esporte ou modalidade** — o cliente decide o que vai jogar na hora; o sistema não pergunta e não separa quadra por esporte.
- **Conta e login de cliente** — reserva se faz com e-mail, telefone e Pix. Não há histórico, perfil nem "minhas reservas".
- **Reembolso e estorno** — cancelar libera o horário, não devolve dinheiro. O fluxo de estorno dobraria o trabalho de pagamento.
- **Várias arenas** — o sistema atende uma única arena. Atender várias exigiria escolher a arena antes da grade e separar agenda e reservas por local.
- **Dono de arena como usuário do sistema** — existe um único papel administrativo; o operador trabalha no painel, mas não administra.
- **Notificação por WhatsApp, e-mail ou SMS** — a confirmação e o código de cancelamento aparecem na tela, e é só lá que aparecem.
- **Mensalista e reserva recorrente** — a compra reúne horários avulsos escolhidos na hora; nada se repete sozinho.
- **Sinal ou pagamento parcial** — ou paga o valor cheio, ou não tem reserva.
- **Relatório financeiro e fechamento de caixa** — o painel mostra o dia, não o faturamento do mês.
- **Outros meios de pagamento** (cartão, dinheiro registrado no sistema) — só Pix.
- **Revisão manual de pagamento fora do prazo** (a antiga US12) — o pagamento atrasado confirma sozinho se o horário estiver livre (RN18). Uma fila de decisão no painel dobraria os estados da reserva por causa de um caso raro.
- **Cobrança com dinheiro de verdade** — o provedor roda em ambiente de testes (RN20). Sair para produção é trocar credencial, não mudar regra.

---

## ⚙️ 7. Requisitos Não Funcionais (Qualidade)

- **Concorrência:** duas pessoas não podem segurar o mesmo horário ao mesmo tempo, nem na pré-reserva nem na reserva — a exclusividade é garantida no banco, não só na tela. É a prova nº 1 do projeto.
- **Uso no celular:** a grade e o fluxo de reserva são usados de pé, na frente da quadra ou no sofá. Precisam funcionar bem em tela pequena.
- **Segredos fora do repositório:** a credencial do provedor de pagamento, o segredo que assina os avisos e as credenciais do banco vivem em variáveis de ambiente, nunca no código nem no repositório.
- **Aviso de pagamento autenticado:** todo aviso — confirmação, recusa ou vencimento — tem a assinatura verificada antes de mudar qualquer estado, e o mesmo aviso repetido não muda nada duas vezes. Vale igual para o simulador (RN20): rota que muda estado sem autenticar é rota que confirma reserva sem pagamento.
- **Rastro de dinheiro:** todo pagamento registrado é permanente — o que entrou fica registrado, mesmo depois da reserva ser cancelada.
- **Resistência a varredura:** o cancelamento é a única porta que aceita um segredo sem login. Ela precisa do limite de tentativas da RN19 e de um código com aleatoriedade suficiente para que adivinhar seja inviável, não só improvável.
- **Erros previsíveis:** toda recusa (horário ocupado, código inválido, campo faltando) responde com mensagem clara, no mesmo formato, sem vazar detalhe interno.

---

## ❓ Dúvidas em aberto

**Nenhuma dúvida em aberto.**

> Decisões fechadas, para consulta: pré-reserva de 3 minutos sem renovação (RN16);
> validade da cobrança Pix de **15 minutos** (RN03); pagamento em **ambiente de
> testes**, sem dinheiro real, e sistema que roda sem credencial (RN20); cancelamento até o início do horário (RN12); pagamento
> atrasado confirma se o horário ainda estiver livre (RN18); exclusão barrada por reserva futura (RN14);
> **tema aprovado pelo professor** em 2026-09-24.

---

## 🛠️ 8. Histórico

| Data | Versão | O que mudou |
| :--- | :----- | :---------- |
| 2026-09-20 | 1.0.0 | Versão inicial via `/utf-prd` |
| 2026-09-24 | 1.1.0 | Pagamento em ambiente de testes, sem dinheiro real (RN20); validade do Pix fixada em 15 min e expiração assumida pelo sistema, já que o provedor não avisa vencimento (RN03); pagamento fora do prazo passa a **reter o horário** em vez de deixá-lo à venda (RN18, US12); dúvidas em aberto fechadas |
| 2026-09-26 | 1.2.0 | US12 removida: pagamento fora do prazo passa a **confirmar a reserva** se o horário ainda estiver livre, sem estado *pagamento em revisão* nem decisão do administrador (RN18, RN01, US04, US09) |
| 2026-09-26 | 1.3.0 | Revisão das Issues: **compra** de vários horários com um Pix e um código, cancelamento parcial (RN22, US02–US05); quadra pode ser **inativada** (US07, RN14); horário fixo de **1 hora** (RN23, US08); agenda do dia mostra só os reservados (US09); aviso de tempo esgotado na tela de pagamento (US04) |
| 2026-10-12 | 1.4.0 | Revisão da Entrega 1: botão **Conferir pagamento** na tela de espera, que consulta o provedor quando o aviso demora — a confirmação passa a vir do aviso autenticado **ou** da consulta do sistema ao provedor (RN02, US03) |
| 2026-11-22 | 1.5.0 | Spec da US06 (#7): novo ator **Operador** (funcionário da arena, conta criada pelo administrador, sem poder de administração) no glossário e nos atores; autenticação passa a ser do **painel**, não só do administrador; US06 cobre administrador e operador, com cadastro de operador, recusa por papel e limite de tentativas no login (RN24) |
| 2026-11-22 | 1.6.0 | Fechamento da US06 (#7): story em `🟢 Live` |
| 2026-11-22 | 1.7.0 | Spec da US07 (#8): o **Operador** passa a ver os dados da arena e a lista de quadras no painel, só para leitura, e é recusado ao alterá-las (§3, US07) |
| 2026-11-22 | 1.8.0 | Fechamento da US07 (#8), com escopo reduzido: ver a arena com as quadras, cadastrar e renomear quadra; story em `🟢 Live` (inativar, editar a arena e excluir quadra ficam para uma Issue própria) |
| 2026-11-27 | 1.9.0 | Spec da US02 (#3): o cliente passa a se identificar por **e-mail e telefone**, sem nome, porque o provedor de pagamento (Mercado Pago, Atividade 14) exige o e-mail de quem paga; a grade mostra *Reservado* com a parte do e-mail antes do @ (RN05, RN06, US01, US02, US03, US09, glossário, atores) |
| 2026-11-29 | 1.10.0 | Fechamento da US02 (#3): story em `🟢 Live` |
| 2026-11-29 | 1.11.0 | Fechamento da US03 (#4): story em `🟢 Live` |
