import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { BranchesController } from './branches/branches.controller';

/** 基礎模組（擁有者：A3）：帳號權限、分校、學生、班級、報名、出缺勤、稽核。 */
@Module({
  imports: [AuditModule],
  controllers: [BranchesController],
})
export class CoreModule {}
