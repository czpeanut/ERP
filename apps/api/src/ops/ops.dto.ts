import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ReportPeriod } from '@erp/db';
import { IsTaipeiDate } from '../common/http/validators';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_MESSAGE = '月份格式為 YYYY-MM';

export class NamedRefDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

// ───────────── 任務 ─────────────

export class TaskTeacherOptionDto {
  @ApiProperty({ description: '講師的使用者 ID' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() teamName!: string;
}

export class TaskTargetsDto {
  @ApiProperty({ type: [NamedRefDto], description: '可指派的分校' }) branches!: NamedRefDto[];
  @ApiProperty({ type: [NamedRefDto], description: '可指派的團隊' }) teams!: NamedRefDto[];
  @ApiProperty({ type: [TaskTeacherOptionDto], description: '可指派的講師' })
  teachers!: TaskTeacherOptionDto[];
}

export class CreateTaskDto {
  @ApiProperty({ example: '上傳 10 月月考考卷' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '繳交用的雲端上傳連結' })
  @IsOptional()
  @IsUrl({}, { message: '連結格式錯誤' })
  link?: string | null;
  @ApiProperty({
    type: [String],
    example: ['2027-10-31T23:59:00+08:00'],
    description: '截止時間；填多個會建立多筆任務（定期繳交）',
  })
  @IsArray()
  @ArrayMinSize(1, { message: '請填寫截止時間' })
  @ArrayMaxSize(12)
  @IsISO8601({ strict: true }, { each: true, message: '截止時間格式錯誤' })
  dueAts!: string[];
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  branchIds?: string[];
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  teamIds?: string[];
  @ApiPropertyOptional({ type: [String], description: '講師的使用者 ID' })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  userIds?: string[];
}

export class TaskAssignmentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['BRANCH', 'TEAM', 'USER'] }) targetKind!: 'BRANCH' | 'TEAM' | 'USER';
  @ApiProperty() targetName!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) submittedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) submissionNote!: string | null;
  @ApiProperty({ type: String, nullable: true }) submissionLink!: string | null;
}

export class TaskDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) dueAt!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) cancelledAt!: string | null;
  @ApiProperty({ description: '負責對象數' }) total!: number;
  @ApiProperty({ description: '已繳交數' }) submitted!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class TaskDetailDto extends TaskDto {
  @ApiProperty({ type: [TaskAssignmentDto] }) assignments!: TaskAssignmentDto[];
}

export class MyTaskDto {
  @ApiProperty() assignmentId!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) dueAt!: string;
  @ApiProperty() assignedByName!: string;
  @ApiProperty({ description: '負責對象，例如分校名稱、團隊名稱或「我」' }) targetName!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) submittedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) submissionNote!: string | null;
  @ApiProperty({ type: String, nullable: true }) submissionLink!: string | null;
}

export class SubmitTaskDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: '已上傳檔案的連結' })
  @IsOptional()
  @IsUrl({}, { message: '連結格式錯誤' })
  link?: string | null;
}

// ───────────── 數據回報 ─────────────

export class ReportItemInputDto {
  @ApiPropertyOptional({ description: '既有項目的 ID（修改名稱時帶入）' })
  @IsOptional()
  @IsUUID()
  id?: string;
  @ApiProperty({ example: '新生人數' }) @IsString() @IsNotEmpty() @MaxLength(50) label!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: '人' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  unit?: string | null;
}

export class CreateReportFormDto {
  @ApiProperty({ example: '每週招生回報' }) @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiProperty({ enum: ReportPeriod, enumName: 'ReportPeriod' })
  @IsEnum(ReportPeriod)
  period!: ReportPeriod;
  @ApiProperty({ example: '2027-01-04', description: '起始日；週報每 7 天一期' })
  @IsTaipeiDate()
  startDate!: string;
  @ApiProperty({ type: [ReportItemInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: '至少要有一個回報項目' })
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ReportItemInputDto)
  items!: ReportItemInputDto[];
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: '至少要指定一間分校' })
  @IsUUID('all', { each: true })
  branchIds!: string[];
}

export class UpdateReportFormDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiPropertyOptional({
    type: [ReportItemInputDto],
    description: '完整的項目清單；沒列出的既有項目會停用（歷史數據保留）',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: '至少要有一個回報項目' })
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ReportItemInputDto)
  items?: ReportItemInputDto[];
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: '至少要指定一間分校' })
  @IsUUID('all', { each: true })
  branchIds?: string[];
}

export class ReportItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ type: String, nullable: true }) unit!: string | null;
}

export class ReportFormDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ReportPeriod, enumName: 'ReportPeriod' }) period!: ReportPeriod;
  @ApiProperty() startDate!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ type: [ReportItemDto] }) items!: ReportItemDto[];
  @ApiProperty({ type: [NamedRefDto] }) branches!: NamedRefDto[];
  @ApiProperty({ description: '目前這一期的起始日' }) currentPeriodStart!: string;
}

export class ReportValueCompareDto {
  @ApiProperty() itemId!: string;
  @ApiProperty({ type: Number, nullable: true }) value!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: '上一期' }) previous!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: '去年同期' }) lastYear!: number | null;
}

export class ReportOverviewRowDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() branchName!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt!: string | null;
  @ApiProperty({ type: [ReportValueCompareDto] }) values!: ReportValueCompareDto[];
}

export class ReportPeriodInfoDto {
  @ApiProperty() periodStart!: string;
  @ApiProperty({ description: '這一期的最後一天' }) periodEnd!: string;
  @ApiProperty() previousPeriodStart!: string;
  @ApiProperty() lastYearPeriodStart!: string;
}

export class ReportOverviewDto extends ReportPeriodInfoDto {
  @ApiProperty({ type: ReportFormDto }) form!: ReportFormDto;
  @ApiProperty({ type: [ReportOverviewRowDto] }) rows!: ReportOverviewRowDto[];
  @ApiProperty({ type: [ReportValueCompareDto], description: '各分校加總' })
  totals!: ReportValueCompareDto[];
  @ApiProperty({ type: [String], description: '最近 12 期的起始日（新到舊）' })
  recentPeriods!: string[];
}

export class ReportPeriodQueryDto {
  @ApiPropertyOptional({ description: '期別起始日；省略為目前這一期' })
  @IsOptional()
  @IsTaipeiDate()
  periodStart?: string;
}

export class RemindResultDto {
  @ApiProperty({ description: '通知的分校數' }) branches!: number;
}

export class BranchReportTaskDto {
  @ApiProperty({ type: ReportFormDto }) form!: ReportFormDto;
  @ApiProperty({ description: '本期是否已回報' }) submitted!: boolean;
  @ApiProperty({ type: [String], description: '最近 12 期中未回報的期別起始日' })
  missingPeriods!: string[];
}

export class BranchReportDto extends ReportPeriodInfoDto {
  @ApiProperty({ type: ReportFormDto }) form!: ReportFormDto;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) submittedAt!: string | null;
  @ApiProperty({ type: [ReportValueCompareDto] }) values!: ReportValueCompareDto[];
  @ApiProperty({ type: [String] }) recentPeriods!: string[];
}

export class ReportValueInputDto {
  @ApiProperty() @IsUUID() itemId!: string;
  @ApiProperty() @IsInt() @Min(-1_000_000_000) @Max(1_000_000_000) value!: number;
}

export class SubmitReportDto {
  @ApiProperty() @IsTaipeiDate() periodStart!: string;
  @ApiProperty({ type: [ReportValueInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReportValueInputDto)
  values!: ReportValueInputDto[];
}

// ───────────── 團隊月報 ─────────────

export class MonthlyFiguresDto {
  @ApiProperty({ description: '在籍人數' }) students!: number;
  @ApiProperty({ description: '試聽人數' }) trials!: number;
  @ApiProperty({ description: '留班人數' }) retained!: number;
}

export class MonthlyReportDto extends MonthlyFiguresDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '2027-03' }) month!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class MyMonthlyReportDto {
  @ApiProperty() teamId!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty({ example: '2027-03' }) month!: string;
  @ApiProperty({ type: MonthlyReportDto, nullable: true }) report!: MonthlyReportDto | null;
}

export class MonthQueryDto {
  @ApiPropertyOptional({ example: '2027-03', description: '省略為上個月' })
  @IsOptional()
  @Matches(MONTH, { message: MONTH_MESSAGE })
  month?: string;
}

export class SaveMonthlyReportDto {
  @ApiProperty() @IsUUID() teamId!: string;
  @ApiProperty({ example: '2027-03' }) @Matches(MONTH, { message: MONTH_MESSAGE }) month!: string;
  @ApiProperty() @IsInt() @Min(0) @Max(100000) students!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100000) trials!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(100000) retained!: number;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class TeamMonthlyRowDto {
  @ApiProperty() teacherId!: string;
  @ApiProperty() teacherName!: string;
  @ApiProperty({ type: MonthlyReportDto, nullable: true }) report!: MonthlyReportDto | null;
  @ApiProperty({ type: MonthlyFiguresDto, nullable: true, description: '去年同月' })
  lastYear!: MonthlyFiguresDto | null;
}

export class TeamMonthlyDto {
  @ApiProperty() month!: string;
  @ApiProperty({ type: [TeamMonthlyRowDto] }) rows!: TeamMonthlyRowDto[];
  @ApiProperty({ type: MonthlyFiguresDto }) totals!: MonthlyFiguresDto;
  @ApiProperty({ type: MonthlyFiguresDto, nullable: true })
  lastYearTotals!: MonthlyFiguresDto | null;
}

export class MonthlyTrendPointDto extends MonthlyFiguresDto {
  @ApiProperty() month!: string;
  @ApiProperty({ description: '繳交人數' }) reporters!: number;
}

export class TrendQueryDto {
  @ApiPropertyOptional({ example: '2027-03', description: '最後一個月；省略為上個月' })
  @IsOptional()
  @Matches(MONTH, { message: MONTH_MESSAGE })
  to?: string;
}

export class MonthlyStatsQueryDto extends MonthQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() regionId?: string;
  @ApiPropertyOptional({ enum: ['JUNIOR', 'SENIOR'] })
  @IsOptional()
  @IsEnum({ JUNIOR: 'JUNIOR', SENIOR: 'SENIOR' })
  schoolLevel?: 'JUNIOR' | 'SENIOR';
}

export class TeamStatsRowDto extends MonthlyFiguresDto {
  @ApiProperty() teamId!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty() regionName!: string;
  @ApiProperty({ enum: ['JUNIOR', 'SENIOR'] }) schoolLevel!: 'JUNIOR' | 'SENIOR';
  @ApiProperty() subject!: string;
  @ApiProperty({ description: '團隊講師數' }) teachers!: number;
  @ApiProperty({ description: '已繳交月報的講師數' }) reporters!: number;
  @ApiProperty({ type: MonthlyFiguresDto, nullable: true }) lastYear!: MonthlyFiguresDto | null;
  @ApiProperty({ description: '在籍人數落後去年同月' }) behind!: boolean;
}

export class TeacherRankRowDto extends MonthlyFiguresDto {
  @ApiProperty({ description: '依在籍人數排名' }) rank!: number;
  @ApiProperty() teacherId!: string;
  @ApiProperty() teacherName!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty({ type: Number, nullable: true, description: '留班率（萬分比）' })
  retentionBasisPoints!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lastYearStudents!: number | null;
  @ApiProperty() behind!: boolean;
}

export class MonthlyStatsDto {
  @ApiProperty() month!: string;
  @ApiProperty({ type: [TeamStatsRowDto] }) teams!: TeamStatsRowDto[];
  @ApiProperty({ type: [TeacherRankRowDto] }) teachers!: TeacherRankRowDto[];
}
