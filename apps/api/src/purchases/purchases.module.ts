import { Module } from '@nestjs/common';
import { clockProvider } from '../common/clock.js';
import { SchedulesModule } from '../schedules/schedules.module.js';
import { PurchasesController } from './purchases.controller.js';
import { PurchasesService } from './purchases.service.js';

@Module({
  imports: [SchedulesModule],
  controllers: [PurchasesController],
  providers: [PurchasesService, clockProvider],
  exports: [PurchasesService],
})
export class PurchasesModule {}
