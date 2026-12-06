import { BadGatewayException, Logger } from '@nestjs/common';
import { MPBadRequestError, MPNotFoundError, MPServerError } from 'mercadopago';
import { MercadoPagoGateway } from './mercado-pago.gateway.js';

const PAYMENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PURCHASE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORDER_ID = 'ORDTST01M96162Q3R0EGBS1ZW4APW5FH';

const input = {
  idempotencyKey: PAYMENT_ID,
  amountCents: 1999,
  payerEmail: 'joao@exemplo.com',
  externalReference: PURCHASE_ID,
};

// Formato real do POST /v1/orders com Pix (Issue #35).
const pixResponse = {
  id: ORDER_ID,
  status: 'action_required',
  status_detail: 'waiting_transfer',
  transactions: {
    payments: [
      {
        payment_method: {
          id: 'pix',
          type: 'bank_transfer',
          qr_code: '00020126copiaecola',
          qr_code_base64: 'iVBORw0KGgo=',
        },
      },
    ],
  },
};

function setup(
  create = vi.fn().mockResolvedValue(pixResponse),
  get = vi.fn(),
  approveInSandbox = false,
) {
  return {
    create,
    get,
    gateway: new MercadoPagoGateway({ create, get }, approveInSandbox),
  };
}

describe('MercadoPagoGateway.createPixCharge', () => {
  const logError = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  beforeEach(() => logError.mockClear());

  it('cria a order Pix em reais, com a referência, a validade de 30 min e a chave de idempotência', async () => {
    const { create, gateway } = setup();

    await gateway.createPixCharge(input);

    expect(create).toHaveBeenCalledWith({
      body: {
        type: 'online',
        processing_mode: 'automatic',
        total_amount: '19.99',
        external_reference: PURCHASE_ID,
        payer: { email: 'joao@exemplo.com' },
        transactions: {
          payments: [
            {
              amount: '19.99',
              expiration_time: 'PT30M',
              payment_method: { id: 'pix', type: 'bank_transfer' },
            },
          ],
        },
      },
      requestOptions: { idempotencyKey: PAYMENT_ID },
    });
  });

  it('com a aprovação de teste ligada, manda payer.first_name APRO (sandbox aprova sozinho)', async () => {
    const { create, gateway } = setup(undefined, undefined, true);

    await gateway.createPixCharge(input);

    expect(create.mock.calls[0][0].body.payer).toEqual({
      email: 'joao@exemplo.com',
      first_name: 'APRO',
    });
  });

  it.each([
    [8000, '80.00'],
    [1, '0.01'],
    [10, '0.10'],
    [12345, '123.45'],
  ])('converte %i centavos em %s reais', async (amountCents, reais) => {
    const { create, gateway } = setup();

    await gateway.createPixCharge({ ...input, amountCents });

    const { body } = create.mock.calls[0][0];
    expect(body.total_amount).toBe(reais);
    expect(body.transactions.payments[0].amount).toBe(reais);
  });

  it('devolve o id da order, o copia e cola e o QR em base64', async () => {
    const { gateway } = setup();

    await expect(gateway.createPixCharge(input)).resolves.toEqual({
      providerChargeId: ORDER_ID,
      pixQrCode: '00020126copiaecola',
      pixQrCodeBase64: 'iVBORw0KGgo=',
    });
  });

  it('lança BadGatewayException quando o SDK falha', async () => {
    const { gateway } = setup(vi.fn().mockRejectedValue(new Error('timeout')));

    await expect(gateway.createPixCharge(input)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('registra a causa da falha do SDK no log, sem o token, e responde genérico', async () => {
    // O erro que o SDK lança; o header é plantado para provar que o log não o copia.
    const sdkError = Object.assign(
      new MPBadRequestError({
        message: 'invalid payer email',
        status: 400,
        cause: [{ code: 2034, description: 'Invalid users involved' }],
      }),
      { headers: { Authorization: 'Bearer TEST-segredo-do-token' } },
    );
    const { gateway } = setup(vi.fn().mockRejectedValue(sdkError));

    await expect(gateway.createPixCharge(input)).rejects.toThrow(
      'Não foi possível gerar o Pix agora. Tente de novo.',
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('invalid payer email');
    expect(logged).toContain('2034');
    expect(logged).toContain('400');
    expect(logged).not.toContain('TEST-segredo-do-token');
  });

  it('lança BadGatewayException quando a resposta não traz o Pix', async () => {
    const { gateway } = setup(vi.fn().mockResolvedValue({ id: ORDER_ID }));

    await expect(gateway.createPixCharge(input)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('registra status e status_detail da resposta sem Pix', async () => {
    const { gateway } = setup(
      vi.fn().mockResolvedValue({
        id: ORDER_ID,
        status: 'failed',
        status_detail: 'failed',
      }),
    );

    await expect(gateway.createPixCharge(input)).rejects.toThrow(
      'Não foi possível gerar o Pix agora. Tente de novo.',
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('status=failed');
    expect(logged).toContain('status_detail=failed');
  });
});

describe('MercadoPagoGateway.getPayment', () => {
  const logError = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  beforeEach(() => logError.mockClear());

  it('consulta a order e devolve approved quando ela está processed/accredited, com o valor em centavos', async () => {
    const get = vi.fn().mockResolvedValue({
      id: ORDER_ID,
      status: 'processed',
      status_detail: 'accredited',
      external_reference: PURCHASE_ID,
      total_amount: '19.99',
    });
    const { gateway } = setup(undefined, get);

    await expect(gateway.getPayment(ORDER_ID)).resolves.toEqual({
      id: ORDER_ID,
      status: 'approved',
      externalReference: PURCHASE_ID,
      amountCents: 1999,
    });
    expect(get).toHaveBeenCalledWith({ id: ORDER_ID });
  });

  it.each([
    ['action_required', 'waiting_transfer'],
    ['processed', 'in_review'],
    ['expired', 'expired'],
  ])(
    'order %s/%s não é approved: devolve o status da order',
    async (status, status_detail) => {
      const get = vi.fn().mockResolvedValue({
        id: ORDER_ID,
        status,
        status_detail,
        external_reference: PURCHASE_ID,
        total_amount: '80.00',
      });
      const { gateway } = setup(undefined, get);

      await expect(gateway.getPayment(ORDER_ID)).resolves.toMatchObject({
        status,
        amountCents: 8000,
      });
    },
  );

  it('sem external_reference devolve externalReference null', async () => {
    const get = vi.fn().mockResolvedValue({
      id: ORDER_ID,
      status: 'action_required',
      total_amount: '80.00',
    });
    const { gateway } = setup(undefined, get);

    await expect(gateway.getPayment(ORDER_ID)).resolves.toMatchObject({
      externalReference: null,
      amountCents: 8000,
    });
  });

  it('devolve null quando o provedor diz que o pagamento não existe (404)', async () => {
    const get = vi
      .fn()
      .mockRejectedValue(
        new MPNotFoundError({ status: 404, message: 'order_not_found' }),
      );
    const { gateway } = setup(undefined, get);

    await expect(
      gateway.getPayment('ORDTST01AAAAAAAAAAAAAAAAAAAAAA'),
    ).resolves.toBeNull();
  });

  it.each([
    ['rede ou timeout', new Error('timeout')],
    ['erro 5xx', { status: 500, message: 'internal_error' }],
  ])(
    'lança BadGatewayException com a mensagem do CA13 em %s',
    async (_caso, failure) => {
      const { gateway } = setup(undefined, vi.fn().mockRejectedValue(failure));

      const lookup = gateway.getPayment(ORDER_ID);

      await expect(lookup).rejects.toBeInstanceOf(BadGatewayException);
      // Texto literal, não a constante: mudar o texto no código tem que quebrar aqui.
      await expect(lookup).rejects.toHaveProperty(
        'message',
        'Não foi possível conferir o pagamento agora. Tente de novo.',
      );
    },
  );

  it('registra a causa da falha no log, sem o token', async () => {
    const sdkError = Object.assign(
      new MPServerError({
        message: 'internal_error',
        status: 503,
        cause: [{ code: 9999, description: 'Service unavailable' }],
      }),
      { headers: { Authorization: 'Bearer TEST-segredo-do-token' } },
    );
    const { gateway } = setup(undefined, vi.fn().mockRejectedValue(sdkError));

    await expect(gateway.getPayment(ORDER_ID)).rejects.toBeInstanceOf(
      BadGatewayException,
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('internal_error');
    expect(logged).toContain('9999');
    expect(logged).toContain('503');
    expect(logged).not.toContain('TEST-segredo-do-token');
  });
});
