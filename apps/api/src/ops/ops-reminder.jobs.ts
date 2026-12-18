import { Injectable, OnModuleInit } from '@nestjs/common';
import { JobsService } from '../common/notifications/jobs.service';
import { MonthlyReportsService } from './monthly-reports.service';
import { ReportsService } from './reports.service';

/** 數據回報與團隊月報的提醒排程。 */
@Injectable()
export class OpsReminderJobs implements OnModuleInit {
  static readonly REPORTS = 'report-reminders';
  static readonly MONTHLY = 'monthly-report-reminders';

  constructor(
    private readonly jobs: JobsService,
    private readonly reports: ReportsService,
    private readonly monthly: MonthlyReportsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({
      name: OpsReminderJobs.REPORTS,
      intervalMs: 60 * 60_000,
      run: (now) => this.reports.remindOverdue(now),
    });
    this.jobs.register({
      name: OpsReminderJobs.MONTHLY,
      intervalMs: 60 * 60_000,
      run: (now) => this.monthly.remindMissing(now),
    });
  }
}
