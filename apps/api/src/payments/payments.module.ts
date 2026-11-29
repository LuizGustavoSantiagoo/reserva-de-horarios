import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MercadoPagoConfig, Payment } from 'mercadopago';
import { CLOCK, clockProvider } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import type { Env } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FakePaymentGateway } from './fake-payment.gateway.js';
import { MercadoPagoGateway } from './mercado-pago.gateway.js';
import { PAYMENT_GATEWAY } from './payment-gateway.js';
import type { PaymentGateway } from './payment-gateway.js';
import { PaymentsService } from './payments.service.js';

// Teto por tentativa; o padrão do SDK é 60 s, longo demais para quem espera o Pix na tela.
const GATEWAY_TIMEOUT_MS = 5000;

/** Sem PAGAMENTO_ACCESS_TOKEN, entra o provedor local (RN20): testes e CI não usam rede. */
export function createPaymentGateway(
  config: ConfigService<Env, true>,
  clock: Clock,
  prisma: PrismaService,
): PaymentGateway {
  const accessToken = config.get('PAGAMENTO_ACCESS_TOKEN', { infer: true });
  if (!accessToken?.trim()) return new FakePaymentGateway(prisma);

  const client = new MercadoPagoConfig({
    accessToken,
    options: { timeout: GATEWAY_TIMEOUT_MS },
  });
  return new MercadoPagoGateway(new Payment(client), clock);
}

@Module({
  providers: [
    clockProvider,
    {
      provide: PAYMENT_GATEWAY,
      inject: [ConfigService, CLOCK, PrismaService],
      useFactory: createPaymentGateway,
    },
    PaymentsService,
  ],
  // Só o service: quem está fora de payments/ não fala com o gateway nem com a tabela Payment.
  exports: [PaymentsService],
})
export class PaymentsModule {}
