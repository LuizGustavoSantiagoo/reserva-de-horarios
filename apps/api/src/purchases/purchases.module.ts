import { Module } from '@nestjs/common';
import { BlocksModule } from '../blocks/blocks.module.js';
import { clockProvider } from '../common/clock.js';
import { CourtsModule } from '../courts/courts.module.js';
import { SchedulesModule } from '../schedules/schedules.module.js';
import { PurchasesController } from './purchases.controller.js';
import { PurchasesService } from './purchases.service.js';

@Module({
  imports: [CourtsModule, SchedulesModule, BlocksModule],
  controllers: [PurchasesController],
  providers: [PurchasesService, clockProvider],
  exports: [PurchasesService],
})
export class PurchasesModule {}
