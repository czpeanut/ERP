import { Module } from '@nestjs/common';
import { BillingModule } from './billing/billing.module';
import { BooksModule } from './books/books.module';
import { AuthModule } from './common/auth/auth.module';
import { EventsModule } from './common/events/events.module';
import { HttpModule } from './common/http/http.module';
import { NotificationsModule } from './common/notifications/notifications.module';
import { CoreModule } from './core/core.module';
import { HealthController } from './health/health.controller';
import { OpsModule } from './ops/ops.module';
import { PayrollModule } from './payroll/payroll.module';
import { PrismaModule } from './prisma/prisma.module';
import { SchedulingModule } from './scheduling/scheduling.module';

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    EventsModule,
    AuthModule,
    NotificationsModule,
    CoreModule,
    BillingModule,
    SchedulingModule,
    PayrollModule,
    BooksModule,
    OpsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
