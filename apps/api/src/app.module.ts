import { Module } from '@nestjs/common';
import { BillingModule } from './billing/billing.module';
import { AuthModule } from './common/auth/auth.module';
import { CoreModule } from './core/core.module';
import { HealthController } from './health/health.controller';
import { PayrollModule } from './payroll/payroll.module';
import { PrismaModule } from './prisma/prisma.module';
import { SchedulingModule } from './scheduling/scheduling.module';

@Module({
  imports: [PrismaModule, AuthModule, CoreModule, BillingModule, SchedulingModule, PayrollModule],
  controllers: [HealthController],
})
export class AppModule {}
