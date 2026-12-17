import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DayPart, SchedulePlanStatus } from '@erp/db';
import { IsTaipeiDate } from '../../common/http/validators';

// ───────────── 課表版本 ─────────────

export class SchedulePlanDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ example: '臺北' }) branchName!: string;
  @ApiProperty({ example: '2027S', description: '學期代碼' }) term!: string;
  @ApiProperty({ example: '2027 春季課表' }) name!: string;
  @ApiProperty({ enum: SchedulePlanStatus, enumName: 'SchedulePlanStatus' })
  status!: SchedulePlanStatus;
  @ApiProperty({ type: String, nullable: true, description: '升級時的來源版本' })
  previousPlanId!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finalizedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ example: 12, description: '版本內的班級數' }) classCount!: number;
}

export class SchedulePreferenceDto {
  @ApiProperty({ example: 1, description: '0 = 星期日 … 6 = 星期六' }) weekday!: number;
  @ApiProperty({ enum: DayPart, enumName: 'DayPart' }) dayPart!: DayPart;
  @ApiProperty({ description: '是否願意在這個時段排課' }) willing!: boolean;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class PlanCommentDto {
  @ApiProperty() id!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty({ example: '陳主任' }) authorName!: string;
  @ApiProperty({ enum: SchedulePlanStatus, enumName: 'SchedulePlanStatus' })
  stage!: SchedulePlanStatus;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class PlanTeacherReplyDto {
  @ApiProperty() teacherId!: string;
  @ApiProperty({ example: '王老師' }) teacherName!: string;
  @ApiProperty({ type: String, nullable: true }) reply!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) repliedAt!: string | null;
}

export class PlanTeamReviewDto {
  @ApiProperty() teamId!: string;
  @ApiProperty({ example: '北部國中數學' }) teamName!: string;
  @ApiProperty({ type: String, nullable: true }) leaderName!: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '團隊負責人勾選「講師校稿」的時間；勾選後講師才看得到課表',
  })
  teacherReviewOpenedAt!: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '團隊負責人勾選「校稿完成」的時間',
  })
  completedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) completedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: [PlanTeacherReplyDto], description: '這個團隊排在版本中的講師與回覆' })
  teachers!: PlanTeacherReplyDto[];
}

export class RoomShortageDto {
  @ApiProperty({ example: 1 }) weekday!: number;
  @ApiProperty({ example: 1140 }) startMinute!: number;
  @ApiProperty({ example: 1260 }) endMinute!: number;
  @ApiProperty({ example: 4, description: '同時上課的班級數' }) needed!: number;
  @ApiProperty({ example: 3, description: '分校可用教室數' }) available!: number;
}

export class PlanTeacherDto {
  @ApiProperty() teacherId!: string;
  @ApiProperty({ example: '王老師' }) name!: string;
}

export class SchedulePlanDetailDto extends SchedulePlanDto {
  @ApiProperty({ type: [SchedulePreferenceDto] }) preferences!: SchedulePreferenceDto[];
  @ApiProperty({ type: [PlanCommentDto] }) comments!: PlanCommentDto[];
  @ApiProperty({ type: [PlanTeamReviewDto] }) teamReviews!: PlanTeamReviewDto[];
  @ApiProperty({
    type: [RoomShortageDto],
    description: '同一時段上課的班級數超過分校教室數的時段',
  })
  roomShortages!: RoomShortageDto[];
  @ApiProperty({ type: [PlanTeacherDto], description: '版本中有排課的講師（產生邀課函用）' })
  teachers!: PlanTeacherDto[];
}

export class CreateSchedulePlanDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty({ example: '2027S', description: '學期代碼；同一分校不可重複' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/, { message: '學期代碼只能包含英數字與 -，最多 20 字' })
  term!: string;

  @ApiProperty({ example: '2027 春季課表' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class UpdateSchedulePlanDto {
  @ApiProperty({ example: '2027 春季課表' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}

export class SchedulePlanListQueryDto {
  @ApiPropertyOptional({ enum: SchedulePlanStatus, enumName: 'SchedulePlanStatus' })
  @IsOptional()
  @IsEnum(SchedulePlanStatus)
  status?: SchedulePlanStatus;
}

export class SchedulePreferenceInputDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty({ enum: DayPart, enumName: 'DayPart' })
  @IsEnum(DayPart)
  dayPart!: DayPart;

  @ApiProperty()
  @IsBoolean()
  willing!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
}

export class ReplacePreferencesDto {
  @ApiProperty({
    type: [SchedulePreferenceInputDto],
    description: '整張意願表（最多 7 天 × 3 時段），未列出的時段視為未填',
  })
  @IsArray()
  @ArrayMaxSize(21)
  @ValidateNested({ each: true })
  @Type(() => SchedulePreferenceInputDto)
  items!: SchedulePreferenceInputDto[];
}

export class CreatePlanCommentDto {
  @ApiProperty({ example: '週三晚上國二數學與英文撞到同一間教室' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  body!: string;
}

export class UpgradeSchedulePlanDto {
  @ApiProperty({ example: '2028S', description: '新學年的學期代碼' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/, { message: '學期代碼只能包含英數字與 -，最多 20 字' })
  term!: string;

  @ApiProperty({ example: '2028 春季課表' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '2028-02-14', description: '新班級的開班日' })
  @IsTaipeiDate()
  termStart!: string;

  @ApiProperty({ example: '2028-06-30', description: '新班級的結業日' })
  @IsTaipeiDate()
  termEnd!: string;

  @ApiPropertyOptional({
    description: '升級後改用的課程：{ 原課程 ID: 新課程 ID }；未列出的沿用原課程',
    example: { 'course-g7-math': 'course-g8-math' },
    type: 'object',
    additionalProperties: { type: 'string' },
  })
  @IsOptional()
  @IsObject()
  courseMap?: Record<string, string>;
}

export class UpgradeResultDto {
  @ApiProperty({ type: SchedulePlanDto }) plan!: SchedulePlanDto;
  @ApiProperty({ example: 8, description: '升一級複製的班級數' }) copiedClasses!: number;
  @ApiProperty({ example: 4, description: '國三、高三不再複製的班級數' }) graduatedClasses!: number;
  @ApiProperty({ example: 1, description: '沒有設定年級、未複製的班級數' })
  skippedClasses!: number;
  @ApiProperty({
    example: 0,
    description: '老師或教室已停用、或落在不營業時段而未複製的排課規則數',
  })
  skippedRules!: number;
}

// ───────────── 不營業時段 ─────────────

export class ClosedSlotDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ example: 0 }) weekday!: number;
  @ApiProperty({ example: 0 }) startMinute!: number;
  @ApiProperty({ example: 1440 }) endMinute!: number;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class CreateClosedSlotDto {
  @ApiProperty({ example: 0, description: '0 = 星期日 … 6 = 星期六' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty({ example: 0, description: '台北時間午夜起算的分鐘數' })
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute!: number;

  @ApiProperty({ example: 720 })
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute!: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: '週日上午公休' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
}

// ───────────── 團隊校稿與講師校稿 ─────────────

export class PlanScheduleEntryDto {
  @ApiProperty() planId!: string;
  @ApiProperty({ example: '臺北' }) branchName!: string;
  @ApiProperty() classId!: string;
  @ApiProperty({ example: '2027S-MATH-G7A' }) classCode!: string;
  @ApiProperty({ example: '2027 春季 國一數學 A 班' }) className!: string;
  @ApiProperty({ type: Number, nullable: true, example: 1 }) grade!: number | null;
  @ApiProperty({ example: 3 }) weekday!: number;
  @ApiProperty({ example: 1140 }) startMinute!: number;
  @ApiProperty({ example: 1260 }) endMinute!: number;
  @ApiProperty() teacherId!: string;
  @ApiProperty({ example: '王老師' }) teacherName!: string;
  @ApiProperty({ type: String, nullable: true, example: '201 教室' }) classroomName!: string | null;
  @ApiProperty({ example: '2027-02-15', description: '這條排課規則開始生效的日期' })
  effectiveFrom!: string;
  @ApiProperty({ type: String, nullable: true, description: '生效結束日；null 表示到結業' })
  effectiveTo!: string | null;
}

export class TeamPlanReviewDto {
  @ApiProperty({ type: SchedulePlanDto }) plan!: SchedulePlanDto;
  @ApiProperty({ type: PlanTeamReviewDto }) review!: PlanTeamReviewDto;
}

export class TeamPlanReviewDetailDto extends TeamPlanReviewDto {
  @ApiProperty({ type: [PlanScheduleEntryDto], description: '這個版本中團隊講師的課' })
  entries!: PlanScheduleEntryDto[];
  @ApiProperty({
    type: [PlanScheduleEntryDto],
    description: '同一學期其他分校版本（團隊校稿或定稿）中，這些講師的課，用來對照',
  })
  otherEntries!: PlanScheduleEntryDto[];
  @ApiProperty({ type: [PlanCommentDto] }) comments!: PlanCommentDto[];
}

export class CompleteTeamReviewDto {
  @ApiPropertyOptional({ type: String, nullable: true, example: '王老師週三改到 19:00' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string | null;
}

/** 講師端看到的版本狀態：沒有開放講師校稿前一律顯示「排課中」。 */
export const TeacherPlanView = {
  DRAFTING: 'DRAFTING',
  REVIEWING: 'REVIEWING',
  FINALIZED: 'FINALIZED',
} as const;
export type TeacherPlanView = (typeof TeacherPlanView)[keyof typeof TeacherPlanView];

export class TeacherPlanScheduleDto {
  @ApiProperty() planId!: string;
  @ApiProperty({ example: '2027S' }) term!: string;
  @ApiProperty({ example: '臺北' }) branchName!: string;
  @ApiProperty({
    enum: TeacherPlanView,
    enumName: 'TeacherPlanView',
    description: 'DRAFTING：排課中（看不到課）；REVIEWING：講師校稿中；FINALIZED：定稿',
  })
  view!: TeacherPlanView;
  @ApiProperty({ type: [PlanScheduleEntryDto], description: 'view 為 DRAFTING 時為空' })
  entries!: PlanScheduleEntryDto[];
  @ApiProperty({ type: String, nullable: true }) reply!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) repliedAt!: string | null;
  @ApiProperty({ description: '目前是否可以回覆（講師校稿中，且團隊尚未完成校稿）' })
  canReply!: boolean;
}

export class TeacherPlanReplyDto {
  @ApiProperty({ example: '週三晚上可以，週五請改到週四' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reply!: string;
}
