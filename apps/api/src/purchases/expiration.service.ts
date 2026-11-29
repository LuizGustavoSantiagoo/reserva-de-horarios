import { Inject, Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CLOCK } from '../common/clock.js';
import type { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Único caminho que expira reserva (architecture §2.1, item 9). */
@Injectable()
export class ExpirationService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Marca `EXPIRED` as compras `HELD` com os 3 minutos vencidos (RN16) e as
   * reservas delas. Idempotente: o que já expirou não é mais `HELD`.
   */
  // TODO #5: expirar também as compras PENDING com a cobrança vencida (RN03).
  @Cron('* * * * *')
  async expireDue(): Promise<void> {
    // Compra antes das reservas, a mesma ordem de travas da passagem HELD → PENDING
    // do checkout; as reservas seguem a compra que acabou de expirar.
    await this.prisma.$transaction([
      this.prisma.purchase.updateMany({
        where: { status: 'HELD', holdExpiresAt: { lte: this.clock.now() } },
        data: { status: 'EXPIRED' },
      }),
      this.prisma.reservation.updateMany({
        where: { status: 'HELD', purchase: { status: 'EXPIRED' } },
        data: { status: 'EXPIRED' },
      }),
    ]);
  }
}
