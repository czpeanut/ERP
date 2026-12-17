import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { AvailabilityController } from './availability/availability.controller';
import { AvailabilityService } from './availability/availability.service';
import { ConflictCheckService } from './conflicts/conflict-check.service';
import { ConflictsController } from './conflicts/conflicts.controller';
import { TeachersController } from './teachers/teachers.controller';
import { TeachersService } from './teachers/teachers.service';

/** 排課模組（擁有者：A2）：老師與可授課時段、排課、衝突檢查、請假代課。 */
@Module({
  imports: [CoreModule],
  controllers: [TeachersController, AvailabilityController, ConflictsController],
  providers: [TeachersService, AvailabilityService, ConflictCheckService],
})
export class SchedulingModule {}
