import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/** Uma faixa da agenda: de `startHour` até `endHour`, horas cheias de São Paulo. */
export interface ScheduleHours {
  startHour: number;
  endHour: number;
}

@Injectable()
export class SchedulesService {
  constructor(private readonly prisma: PrismaService) {}

  /** As faixas da agenda da quadra naquele dia da semana (0 = domingo), da mais cedo à mais tarde. */
  listForWeekday(courtId: string, weekday: number): Promise<ScheduleHours[]> {
    return this.prisma.scheduleRule.findMany({
      where: { courtId, weekday },
      orderBy: { startHour: 'asc' },
      select: { startHour: true, endHour: true },
    });
  }

  /** O preço da faixa da agenda em que cai a hora cheia `hour` daquele dia da semana; `null` fora da agenda. */
  async findPriceCents(
    courtId: string,
    weekday: number,
    hour: number,
  ): Promise<number | null> {
    const rule = await this.prisma.scheduleRule.findFirst({
      where: {
        courtId,
        weekday,
        startHour: { lte: hour },
        endHour: { gt: hour },
      },
      select: { priceCents: true },
    });
    return rule?.priceCents ?? null;
  }
}
