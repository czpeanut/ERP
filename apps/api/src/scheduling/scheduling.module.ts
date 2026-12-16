import { Module } from '@nestjs/common';
import { AvailabilityController } from './availability/availability.controller';
import { AvailabilityService } from './availability/availability.service';
import { TeachersController } from './teachers/teachers.controller';
import { TeachersService } from './teachers/teachers.service';

/** 排課模組（擁有者：A2）：老師與可授課時段、排課、衝突檢查、請假代課。 */
@Module({
  controllers: [TeachersController, AvailabilityController],
  providers: [TeachersService, AvailabilityService],
})
export class SchedulingModule {}
