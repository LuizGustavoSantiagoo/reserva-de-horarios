import type { PrismaService } from '../prisma/prisma.service.js';
import { FakePaymentGateway } from './fake-payment.gateway.js';

const PURCHASE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CHARGE_ID = 'fake-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const input = {
  idempotencyKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  amountCents: 8000,
  payerEmail: 'joao@exemplo.com',
  externalReference: PURCHASE_ID,
};

function gatewayWith(payment: object | null) {
  const findUnique = vi.fn().mockResolvedValue(payment);
  const prisma = { payment: { findUnique } } as unknown as PrismaService;
  return { findUnique, gateway: new FakePaymentGateway(prisma) };
}

describe('FakePaymentGateway', () => {
  it('devolve um Pix sem rede, e a mesma cobrança para a mesma chave', async () => {
    const { gateway } = gatewayWith(null);

    const first = await gateway.createPixCharge(input);
    const again = await gateway.createPixCharge(input);

    expect(first.pixQrCode).not.toBe('');
    expect(first.pixQrCodeBase64).not.toBe('');
    expect(again).toEqual(first);
  });

  describe('getPayment', () => {
    const stored = { purchaseId: PURCHASE_ID, amountCents: 8000 };

    it('responde pending para a cobrança que o comando de simular não marcou', async () => {
      const { findUnique, gateway } = gatewayWith({
        ...stored,
        simulatedPaidAt: null,
      });

      await expect(gateway.getPayment(CHARGE_ID)).resolves.toEqual({
        id: CHARGE_ID,
        status: 'pending',
        externalReference: PURCHASE_ID,
        amountCents: 8000,
      });
      expect(findUnique).toHaveBeenCalledWith({
        where: { providerChargeId: CHARGE_ID },
        select: { purchaseId: true, amountCents: true, simulatedPaidAt: true },
      });
    });

    it('responde approved quando simulatedPaidAt está preenchido', async () => {
      const { gateway } = gatewayWith({
        ...stored,
        simulatedPaidAt: new Date('2030-06-02T09:05:00.000Z'),
      });

      await expect(gateway.getPayment(CHARGE_ID)).resolves.toEqual({
        id: CHARGE_ID,
        status: 'approved',
        externalReference: PURCHASE_ID,
        amountCents: 8000,
      });
    });

    it('responde null para cobrança desconhecida', async () => {
      const { gateway } = gatewayWith(null);

      await expect(gateway.getPayment('fake-desconhecida')).resolves.toBeNull();
    });
  });
});
