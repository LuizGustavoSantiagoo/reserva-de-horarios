import { BadGatewayException, Logger } from '@nestjs/common';
import { MPBadRequestError, MPServerError } from 'mercadopago';
import { MercadoPagoGateway } from './mercado-pago.gateway.js';

// A validade do gateway é 30 min a partir do relógio; os 15 min do sistema ficam no Payment.
const NOW = new Date('2030-06-02T09:00:00.000Z');
const clock = { now: () => NOW };
const PAYMENT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PURCHASE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const input = {
  idempotencyKey: PAYMENT_ID,
  amountCents: 1999,
  payerEmail: 'joao@exemplo.com',
  externalReference: PURCHASE_ID,
};

const pixResponse = {
  id: 123456789,
  status: 'pending',
  point_of_interaction: {
    transaction_data: {
      qr_code: '00020126copiaecola',
      qr_code_base64: 'iVBORw0KGgo=',
    },
  },
};

function setup(create = vi.fn().mockResolvedValue(pixResponse), get = vi.fn()) {
  return {
    create,
    get,
    gateway: new MercadoPagoGateway({ create, get }, clock),
  };
}

describe('MercadoPagoGateway.createPixCharge', () => {
  const logError = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  beforeEach(() => logError.mockClear());

  it('manda a cobrança Pix em reais, com a referência, a validade e a chave de idempotência', async () => {
    const { create, gateway } = setup();

    await gateway.createPixCharge(input);

    expect(create).toHaveBeenCalledWith({
      body: expect.objectContaining({
        transaction_amount: 19.99,
        payment_method_id: 'pix',
        payer: { email: 'joao@exemplo.com' },
        external_reference: PURCHASE_ID,
        date_of_expiration: '2030-06-02T09:30:00.000Z',
      }),
      requestOptions: { idempotencyKey: PAYMENT_ID },
    });
  });

  it.each([
    [8000, 80],
    [1, 0.01],
    [10, 0.1],
    [12345, 123.45],
  ])('converte %i centavos em %d reais', async (amountCents, reais) => {
    const { create, gateway } = setup();

    await gateway.createPixCharge({ ...input, amountCents });

    expect(create.mock.calls[0][0].body.transaction_amount).toBe(reais);
  });

  it('devolve o id da cobrança, o copia e cola e o QR em base64', async () => {
    const { gateway } = setup();

    await expect(gateway.createPixCharge(input)).resolves.toEqual({
      providerChargeId: '123456789',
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
    const { gateway } = setup(vi.fn().mockResolvedValue({ id: 123456789 }));

    await expect(gateway.createPixCharge(input)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('registra status e status_detail da resposta sem Pix', async () => {
    const { gateway } = setup(
      vi.fn().mockResolvedValue({
        id: 123456789,
        status: 'rejected',
        status_detail: 'cc_rejected_other_reason',
      }),
    );

    await expect(gateway.createPixCharge(input)).rejects.toThrow(
      'Não foi possível gerar o Pix agora. Tente de novo.',
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('rejected');
    expect(logged).toContain('cc_rejected_other_reason');
  });
});

describe('MercadoPagoGateway.getPayment', () => {
  const logError = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  beforeEach(() => logError.mockClear());

  it('consulta pelo id e devolve status, referência e o valor em centavos arredondados', async () => {
    const get = vi.fn().mockResolvedValue({
      id: 123456789,
      status: 'approved',
      external_reference: PURCHASE_ID,
      transaction_amount: 19.99,
    });
    const { gateway } = setup(undefined, get);

    await expect(gateway.getPayment('123456789')).resolves.toEqual({
      id: '123456789',
      status: 'approved',
      externalReference: PURCHASE_ID,
      amountCents: 1999,
    });
    expect(get).toHaveBeenCalledWith({ id: '123456789' });
  });

  it('sem external_reference devolve externalReference null', async () => {
    const get = vi.fn().mockResolvedValue({
      id: 123456789,
      status: 'pending',
      transaction_amount: 80,
    });
    const { gateway } = setup(undefined, get);

    await expect(gateway.getPayment('123456789')).resolves.toMatchObject({
      status: 'pending',
      externalReference: null,
      amountCents: 8000,
    });
  });

  it('devolve null quando o provedor diz que o pagamento não existe (404)', async () => {
    const get = vi
      .fn()
      .mockRejectedValue({ status: 404, message: 'Payment not found' });
    const { gateway } = setup(undefined, get);

    await expect(gateway.getPayment('999')).resolves.toBeNull();
  });

  it.each([
    ['rede ou timeout', new Error('timeout')],
    ['erro 5xx', { status: 500, message: 'internal_error' }],
  ])(
    'lança BadGatewayException com a mensagem do CA13 em %s',
    async (_caso, failure) => {
      const { gateway } = setup(undefined, vi.fn().mockRejectedValue(failure));

      const lookup = gateway.getPayment('123456789');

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

    await expect(gateway.getPayment('123456789')).rejects.toBeInstanceOf(
      BadGatewayException,
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('internal_error');
    expect(logged).toContain('9999');
    expect(logged).toContain('503');
    expect(logged).not.toContain('TEST-segredo-do-token');
  });
});
