import { BadGatewayException, Logger } from '@nestjs/common';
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

function setup(create = vi.fn().mockResolvedValue(pixResponse)) {
  return { create, gateway: new MercadoPagoGateway({ create }, clock) };
}

describe('MercadoPagoGateway.createPixCharge', () => {
  const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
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
    // Forma do erro que o SDK rejeita: o corpo da API, às vezes com a requisição junto.
    const sdkError = {
      message: 'invalid payer email',
      status: 400,
      cause: [{ code: 2034, description: 'Invalid users involved' }],
      headers: { Authorization: 'Bearer TEST-segredo-do-token' },
    };
    const { gateway } = setup(vi.fn().mockRejectedValue(sdkError));

    await expect(gateway.createPixCharge(input)).rejects.toThrow(
      'Não foi possível gerar o Pix agora. Tente de novo.',
    );

    const logged = JSON.stringify(logError.mock.calls);
    expect(logged).toContain('invalid payer email');
    expect(logged).toContain('2034');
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
