import { Module } from '@nestjs/common';
import { BlocksModule } from '../blocks/blocks.module.js';
import { clockProvider } from '../common/clock.js';
import { CourtsModule } from '../courts/courts.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SchedulesModule } from '../schedules/schedules.module.js';
import { ExpirationService } from './expiration.service.js';
import { PurchasesController } from './purchases.controller.js';
import { PurchasesService } from './purchases.service.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({
  imports: [CourtsModule, SchedulesModule, BlocksModule, PaymentsModule],
  controllers: [PurchasesController, WebhooksController],
  providers: [PurchasesService, ExpirationService, clockProvider],
  exports: [PurchasesService],
})
export class PurchasesModule {}
