import type { ConfigService } from '@nestjs/config';
import { systemClock } from '../common/clock.js';
import type { Env } from '../config/env.validation.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FakePaymentGateway } from './fake-payment.gateway.js';
import { MercadoPagoGateway } from './mercado-pago.gateway.js';
import { createPaymentGateway } from './payments.module.js';

function configWith(token: string | undefined) {
  return {
    get: (name: string) =>
      name === 'PAGAMENTO_ACCESS_TOKEN' ? token : undefined,
  } as unknown as ConfigService<Env, true>;
}

const prisma = {} as PrismaService;

describe('createPaymentGateway (CA14)', () => {
  it('usa o provedor local quando PAGAMENTO_ACCESS_TOKEN não vem', () => {
    expect(
      createPaymentGateway(configWith(undefined), systemClock, prisma),
    ).toBeInstanceOf(FakePaymentGateway);
  });

  it('usa o Mercado Pago quando PAGAMENTO_ACCESS_TOKEN vem', () => {
    expect(
      createPaymentGateway(configWith('TEST-token'), systemClock, prisma),
    ).toBeInstanceOf(MercadoPagoGateway);
  });
});
