// `npm run pix:pagar -- <id da compra>`: simula o Pix pago no provedor local (CA15).
// Roda com node, como o seed. Lê o .env direto, a mesma exceção do seed (docs/architecture.md §2.1, item 11).
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';
import {
  buildSignedNotice,
  chargeToSimulate,
  readSimulationInput,
} from './payment-simulation.ts';

if (existsSync('.env')) process.loadEnvFile('.env');

let input;
try {
  input = readSimulationInput({
    purchaseId: process.argv[2],
    secret: process.env['PAGAMENTO_WEBHOOK_SECRET'],
    port: process.env['PORT'],
  });
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] }),
});

try {
  const purchase = await prisma.purchase.findUnique({
    where: { id: input.purchaseId },
    select: { payment: { select: { providerChargeId: true } } },
  });
  const chargeId = chargeToSimulate(input.purchaseId, purchase);

  // A marca de pago do provedor local: fica no banco e sobrevive a reinícios da API.
  await prisma.payment.update({
    where: { purchaseId: input.purchaseId },
    data: { simulatedPaidAt: new Date() },
  });
  console.log(`Cobrança ${chargeId} marcada como paga no provedor local.`);

  const notice = buildSignedNotice({
    chargeId,
    secret: input.secret,
    port: input.port,
    now: new Date(),
    eventId: randomUUID(),
  });
  const response = await fetch(notice.url, {
    method: 'POST',
    headers: notice.headers,
    body: notice.body,
  });
  console.log(`Aviso enviado ao webhook: HTTP ${response.status}.`);
  if (!response.ok) process.exitCode = 1;
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
