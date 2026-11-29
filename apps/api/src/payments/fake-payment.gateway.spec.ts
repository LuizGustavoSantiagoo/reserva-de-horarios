import { FakePaymentGateway } from './fake-payment.gateway.js';

const input = {
  idempotencyKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  amountCents: 8000,
  payerEmail: 'joao@exemplo.com',
  externalReference: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

describe('FakePaymentGateway', () => {
  it('devolve um Pix sem rede, e a mesma cobrança para a mesma chave', async () => {
    const gateway = new FakePaymentGateway();

    const first = await gateway.createPixCharge(input);
    const again = await gateway.createPixCharge(input);

    expect(first.pixQrCode).not.toBe('');
    expect(first.pixQrCodeBase64).not.toBe('');
    expect(again).toEqual(first);
  });
});
