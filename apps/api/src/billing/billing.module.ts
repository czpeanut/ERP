import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { FeePlansController } from './fee-plans/fee-plans.controller';
import { FeePlansService } from './fee-plans/fee-plans.service';

/** 學費帳務模組（擁有者：A1）：收費方案、帳單、收款、退費、收據、日結。 */
@Module({
  imports: [CoreModule],
  controllers: [FeePlansController],
  providers: [FeePlansService],
})
export class BillingModule {}
