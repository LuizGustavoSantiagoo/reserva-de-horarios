import { isAuthenticWebhook } from '../src/payments/webhook-signature.ts';
import {
  buildSignedNotice,
  chargeToSimulate,
  readSimulationInput,
} from './payment-simulation.ts';

const SECRET = 'segredo-de-teste-unitario';
const PURCHASE_ID = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2030-06-02T09:00:00.000Z');

describe('readSimulationInput', () => {
  it('recusa sem o id da compra', () => {
    expect(() => readSimulationInput({ secret: SECRET })).toThrow(
      'Informe o id da compra: npm run pix:pagar -- <id da compra>',
    );
  });

  it.each([undefined, ''])(
    'recusa sem PAGAMENTO_WEBHOOK_SECRET (%j)',
    (secret) => {
      expect(() =>
        readSimulationInput({ purchaseId: PURCHASE_ID, secret }),
      ).toThrow(
        'PAGAMENTO_WEBHOOK_SECRET não definida: o aviso não tem como ser assinado.',
      );
    },
  );

  it('PORT ausente → 3000, o padrão do main.ts', () => {
    expect(
      readSimulationInput({ purchaseId: PURCHASE_ID, secret: SECRET }),
    ).toEqual({ purchaseId: PURCHASE_ID, secret: SECRET, port: '3000' });
  });

  it('usa a PORT definida', () => {
    expect(
      readSimulationInput({
        purchaseId: PURCHASE_ID,
        secret: SECRET,
        port: '4000',
      }).port,
    ).toBe('4000');
  });
});

describe('chargeToSimulate', () => {
  it('recusa compra que não existe', () => {
    expect(() => chargeToSimulate(PURCHASE_ID, null)).toThrow(
      `Compra ${PURCHASE_ID} não encontrada.`,
    );
  });

  it.each([
    { caso: 'sem pagamento', purchase: { payment: null } },
    { caso: 'sem cobrança', purchase: { payment: { providerChargeId: null } } },
  ])('recusa compra sem Pix ($caso)', ({ purchase }) => {
    expect(() => chargeToSimulate(PURCHASE_ID, purchase)).toThrow(
      `Compra ${PURCHASE_ID} não tem Pix gerado: gere o Pix na tela antes de simular o pagamento.`,
    );
  });

  it('devolve o id da cobrança', () => {
    expect(
      chargeToSimulate(PURCHASE_ID, {
        payment: { providerChargeId: 'fake-1' },
      }),
    ).toBe('fake-1');
  });
});

describe('buildSignedNotice', () => {
  const notice = buildSignedNotice({
    chargeId: 'fake-abc',
    secret: SECRET,
    port: '4000',
    now: NOW,
    eventId: 'evento-1',
  });

  it('monta o aviso de tipo payment da cobrança, com id no corpo', () => {
    expect(notice.url).toBe(
      'http://localhost:4000/webhooks/mercadopago?data.id=fake-abc&type=payment',
    );
    expect(notice.headers).toMatchObject({
      'content-type': 'application/json',
      'x-request-id': 'evento-1',
    });
    expect(JSON.parse(notice.body)).toEqual({
      id: 'evento-1',
      type: 'payment',
      action: 'payment.updated',
      live_mode: false,
      data: { id: 'fake-abc' },
    });
  });

  it('assinatura aceita pela mesma verificação do webhook', () => {
    expect(
      isAuthenticWebhook({
        xSignature: notice.headers['x-signature'],
        xRequestId: notice.headers['x-request-id'],
        dataId: 'fake-abc',
        secret: SECRET,
        now: NOW,
      }),
    ).toBe(true);
  });

  it('não leva o segredo em nenhuma parte do pedido', () => {
    expect(JSON.stringify(notice)).not.toContain(SECRET);
  });
});

describe('mensagens de recusa', () => {
  it('nunca mostram o segredo', () => {
    const messages = [
      () => readSimulationInput({ secret: SECRET }),
      () => chargeToSimulate(PURCHASE_ID, null),
      () => chargeToSimulate(PURCHASE_ID, { payment: null }),
    ].map((fn) => {
      try {
        fn();
      } catch (error) {
        return (error as Error).message;
      }
      throw new Error('deveria recusar');
    });
    for (const message of messages) expect(message).not.toContain(SECRET);
  });
});
