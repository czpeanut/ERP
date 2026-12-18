import { Module } from '@nestjs/common';
import { MonthlyReportsService } from './monthly-reports.service';
import { MonthlyReportsController, ReportsController, TasksController } from './ops.controller';
import { OpsReminderJobs } from './ops-reminder.jobs';
import { ReportsService } from './reports.service';
import { TaskReminderJob } from './task-reminder.job';
import { TasksService } from './tasks.service';

/** 任務與數據回報（客戶需求 C）。 */
@Module({
  controllers: [TasksController, ReportsController, MonthlyReportsController],
  providers: [
    TasksService,
    ReportsService,
    MonthlyReportsService,
    TaskReminderJob,
    OpsReminderJobs,
  ],
})
export class OpsModule {}
