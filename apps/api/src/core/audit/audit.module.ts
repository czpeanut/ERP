import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditContextInterceptor } from './audit-context';
import { AuditLogsController } from './audit-logs.controller';
import { AuditService } from './audit.service';

/**
 * 稽核日誌。設為 Global：其他模組不需 import 就能注入 AuditService
 * （import 路徑用 `../core/audit.service`）。
 */
@Global()
@Module({
  controllers: [AuditLogsController],
  providers: [AuditService, { provide: APP_INTERCEPTOR, useClass: AuditContextInterceptor }],
  exports: [AuditService],
})
export class AuditModule {}
