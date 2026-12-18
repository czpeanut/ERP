import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  BranchScoped,
  CurrentBranch,
  CurrentTeam,
  CurrentUser,
  HqOnly,
  TeamScoped,
} from '../common/auth/access.decorators';
import type { AuthUser } from '../common/auth/auth-user';
import { uuidPipe } from '../common/http/uuid-pipe';
import { MonthlyReportsService } from './monthly-reports.service';
import {
  BranchReportDto,
  BranchReportTaskDto,
  CreateReportFormDto,
  CreateTaskDto,
  MonthlyStatsDto,
  MonthlyStatsQueryDto,
  MonthlyTrendPointDto,
  MonthQueryDto,
  MyMonthlyReportDto,
  MyTaskDto,
  RemindResultDto,
  ReportFormDto,
  ReportOverviewDto,
  ReportPeriodQueryDto,
  SaveMonthlyReportDto,
  SubmitReportDto,
  SubmitTaskDto,
  TaskDetailDto,
  TaskDto,
  TaskTargetsDto,
  TeamMonthlyDto,
  TrendQueryDto,
  UpdateReportFormDto,
} from './ops.dto';
import { ReportsService } from './reports.service';
import { TasksService } from './tasks.service';

// ───────────── 任務 ─────────────

@ApiTags('tasks')
@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  /** 我可以指派的對象（沒有任何對象表示不能指派任務）。 */
  @Get('tasks/targets')
  @Authenticated()
  @ApiOkResponse({ type: TaskTargetsDto })
  targets(@CurrentUser() user: AuthUser): Promise<TaskTargetsDto> {
    return this.tasks.targets(user);
  }

  /** 我指派的任務；總部帶 all=true 看全部。 */
  @Get('tasks')
  @Authenticated()
  @ApiQuery({ name: 'all', required: false, type: Boolean })
  @ApiOkResponse({ type: [TaskDto] })
  list(@CurrentUser() user: AuthUser, @Query('all') all?: string): Promise<TaskDto[]> {
    return this.tasks.listAssignedBy(user, all === 'true');
  }

  @Post('tasks')
  @Authenticated()
  @ApiCreatedResponse({ type: [TaskDto], description: '每個截止時間一筆任務' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto): Promise<TaskDto[]> {
    return this.tasks.create(user, dto);
  }

  @Get('tasks/:id')
  @Authenticated()
  @ApiOkResponse({ type: TaskDetailDto })
  get(@CurrentUser() user: AuthUser, @Param('id', uuidPipe) id: string): Promise<TaskDetailDto> {
    return this.tasks.get(user, id);
  }

  @Post('tasks/:id/cancel')
  @HttpCode(200)
  @Authenticated()
  @ApiOkResponse({ type: TaskDetailDto })
  cancel(@CurrentUser() user: AuthUser, @Param('id', uuidPipe) id: string): Promise<TaskDetailDto> {
    return this.tasks.cancel(user, id);
  }

  /** 我要負責的任務（依截止時間排序）。 */
  @Get('me/tasks')
  @Authenticated()
  @ApiOkResponse({ type: [MyTaskDto] })
  mine(@CurrentUser() user: AuthUser): Promise<MyTaskDto[]> {
    return this.tasks.mine(user);
  }

  @Post('me/tasks/:assignmentId/submit')
  @HttpCode(200)
  @Authenticated()
  @ApiOkResponse({ type: MyTaskDto })
  submit(
    @CurrentUser() user: AuthUser,
    @Param('assignmentId', uuidPipe) id: string,
    @Body() dto: SubmitTaskDto,
  ): Promise<MyTaskDto> {
    return this.tasks.submit(user, id, dto);
  }

  @Post('me/tasks/:assignmentId/unsubmit')
  @HttpCode(200)
  @Authenticated()
  @ApiOkResponse({ type: MyTaskDto })
  unsubmit(
    @CurrentUser() user: AuthUser,
    @Param('assignmentId', uuidPipe) id: string,
  ): Promise<MyTaskDto> {
    return this.tasks.unsubmit(user, id);
  }
}

// ───────────── 數據回報 ─────────────

@ApiTags('reports')
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** 我設定的回報表（總部看全部）。 */
  @Get('report-forms')
  @Authenticated()
  @ApiOkResponse({ type: [ReportFormDto] })
  list(@CurrentUser() user: AuthUser): Promise<ReportFormDto[]> {
    return this.reports.list(user);
  }

  @Post('report-forms')
  @Authenticated()
  @ApiCreatedResponse({ type: ReportFormDto })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportFormDto): Promise<ReportFormDto> {
    return this.reports.create(user, dto);
  }

  @Patch('report-forms/:id')
  @Authenticated()
  @ApiOkResponse({ type: ReportFormDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateReportFormDto,
  ): Promise<ReportFormDto> {
    return this.reports.update(user, id, dto);
  }

  /** 各分校某一期的回報，與上一期、去年同期比較。 */
  @Get('report-forms/:id/overview')
  @Authenticated()
  @ApiOkResponse({ type: ReportOverviewDto })
  overview(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
    @Query() q: ReportPeriodQueryDto,
  ): Promise<ReportOverviewDto> {
    return this.reports.overview(user, id, q.periodStart);
  }

  @Post('report-forms/:id/remind')
  @HttpCode(200)
  @Authenticated()
  @ApiOkResponse({ type: RemindResultDto })
  remind(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) id: string,
    @Query() q: ReportPeriodQueryDto,
  ): Promise<RemindResultDto> {
    return this.reports.remind(user, id, q.periodStart);
  }

  /** 分校要回報的表單與未回報的期別。 */
  @Get('report-submissions')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [BranchReportTaskDto] })
  branchTasks(@CurrentBranch() branchId: string): Promise<BranchReportTaskDto[]> {
    return this.reports.tasksForBranch(branchId);
  }

  @Get('report-submissions/:formId')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: BranchReportDto })
  branchReport(
    @CurrentBranch() branchId: string,
    @Param('formId', uuidPipe) formId: string,
    @Query() q: ReportPeriodQueryDto,
  ): Promise<BranchReportDto> {
    return this.reports.getForBranch(branchId, formId, q.periodStart);
  }

  @Put('report-submissions/:formId')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: BranchReportDto })
  submit(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Param('formId', uuidPipe) formId: string,
    @Body() dto: SubmitReportDto,
  ): Promise<BranchReportDto> {
    return this.reports.submit(branchId, user, formId, dto);
  }
}

// ───────────── 團隊月報 ─────────────

@ApiTags('monthly-reports')
@Controller()
export class MonthlyReportsController {
  constructor(private readonly monthly: MonthlyReportsService) {}

  /** 講師：某個月各團隊的月報（省略月份為上個月）。 */
  @Get('me/monthly-reports')
  @Authenticated()
  @ApiOkResponse({ type: [MyMonthlyReportDto] })
  mine(@CurrentUser() user: AuthUser, @Query() q: MonthQueryDto): Promise<MyMonthlyReportDto[]> {
    return this.monthly.mine(user, q.month);
  }

  @Put('me/monthly-reports')
  @Authenticated()
  @ApiOkResponse({ type: [MyMonthlyReportDto] })
  save(
    @CurrentUser() user: AuthUser,
    @Body() dto: SaveMonthlyReportDto,
  ): Promise<MyMonthlyReportDto[]> {
    return this.monthly.save(user, dto);
  }

  @Get('team/monthly-reports')
  @TeamScoped()
  @ApiOkResponse({ type: TeamMonthlyDto })
  team(@CurrentTeam() teamId: string, @Query() q: MonthQueryDto): Promise<TeamMonthlyDto> {
    return this.monthly.forTeam(teamId, q.month);
  }

  @Get('team/monthly-reports/trend')
  @TeamScoped()
  @ApiOkResponse({ type: [MonthlyTrendPointDto], description: '最近 12 個月' })
  trend(@CurrentTeam() teamId: string, @Query() q: TrendQueryDto): Promise<MonthlyTrendPointDto[]> {
    return this.monthly.trend(teamId, q.to);
  }

  /** 數據統整：依區域、學制看各團隊與講師排名，標示落後去年同月。 */
  @Get('monthly-report-stats')
  @HqOnly()
  @ApiOkResponse({ type: MonthlyStatsDto })
  stats(@Query() q: MonthlyStatsQueryDto): Promise<MonthlyStatsDto> {
    return this.monthly.stats(q);
  }
}
