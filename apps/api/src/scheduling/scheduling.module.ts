import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { AvailabilityController } from './availability/availability.controller';
import { AvailabilityService } from './availability/availability.service';
import { ClassSchedulesController } from './class-schedules/class-schedules.controller';
import { ClassSchedulesService } from './class-schedules/class-schedules.service';
import { ConflictCheckService } from './conflicts/conflict-check.service';
import { ConflictsController } from './conflicts/conflicts.controller';
import { HolidaysController } from './holidays/holidays.controller';
import { HolidaysService } from './holidays/holidays.service';
import { ClosedSlotsService } from './plans/closed-slots.service';
import {
  TeacherPlanSchedulesController,
  TeamPlanReviewsController,
} from './plans/plan-reviews.controller';
import { PlanDocumentsService } from './plans/plan-documents.service';
import { PlanReviewsService } from './plans/plan-reviews.service';
import { ClosedSlotsController, PlansController } from './plans/plans.controller';
import { PlansService } from './plans/plans.service';
import { SessionQueriesModule } from './session-query/session-query.service';
import { SessionsController } from './sessions/sessions.controller';
import { SessionsService } from './sessions/sessions.service';
import { TeachersController } from './teachers/teachers.controller';
import { TeachersService } from './teachers/teachers.service';
import { TimetableController } from './timetable/timetable.controller';
import { TimetableService } from './timetable/timetable.service';

/** 排課模組（擁有者：A2）：老師與可授課時段、排課、衝突檢查、請假代課。 */
@Module({
  imports: [CoreModule, SessionQueriesModule],
  exports: [SessionQueriesModule],
  controllers: [
    TeachersController,
    AvailabilityController,
    ConflictsController,
    HolidaysController,
    ClassSchedulesController,
    SessionsController,
    TimetableController,
    PlansController,
    ClosedSlotsController,
    TeamPlanReviewsController,
    TeacherPlanSchedulesController,
  ],
  providers: [
    TeachersService,
    AvailabilityService,
    ConflictCheckService,
    HolidaysService,
    ClassSchedulesService,
    SessionsService,
    TimetableService,
    PlansService,
    ClosedSlotsService,
    PlanReviewsService,
    PlanDocumentsService,
  ],
})
export class SchedulingModule {}
