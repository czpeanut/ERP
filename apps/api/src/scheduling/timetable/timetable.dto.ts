import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { IsTaipeiDate } from '../../common/http/validators';
import { SESSION_STATUSES, type SessionStatusValue } from '../sessions/sessions.dto';

export class TimetableQueryDto {
  @ApiPropertyOptional({ description: '老師課表（可跨分校）' })
  @IsOptional()
  @IsUUID()
  teacherId?: string;

  @ApiPropertyOptional({ description: '教室課表（目前分校）' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;

  @ApiPropertyOptional({ description: '班級課表（目前分校）' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiProperty({ example: '2027-03-01', description: '台北日期（含）' })
  @IsTaipeiDate()
  from!: string;

  @ApiProperty({ example: '2027-03-31', description: '台北日期（含），最多 93 天' })
  @IsTaipeiDate()
  to!: string;

  @ApiPropertyOptional({ description: '包含已取消的課堂（預設 false）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeCancelled?: boolean = false;
}

export class TimetableTeacherDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

/**
 * 課表上的一格。`busy = true` 表示其他分校的課堂：只顯示老師在這段時間忙碌，
 * 不提供課堂、班級、教室等細節。
 */
export class TimetableEntryDto {
  @ApiProperty({ description: 'true：其他分校的課堂，只顯示為忙碌' }) busy!: boolean;
  @ApiProperty({ type: String, nullable: true, description: '忙碌時為 null' }) id!: string | null;
  @ApiProperty() branchId!: string;
  @ApiProperty({ type: String, nullable: true }) classId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2027S-MATH-G7A' })
  classCode!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2027 春季 國一數學 A 班' })
  className!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: '第幾堂' }) seq!: number | null;
  @ApiProperty({ type: TimetableTeacherDto }) teacher!: TimetableTeacherDto;
  @ApiProperty({ type: String, nullable: true }) classroomId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'A101' }) classroomName!: string | null;
  @ApiProperty({ example: '2027-03-02T11:00:00.000Z' }) startsAt!: string;
  @ApiProperty({ example: '2027-03-02T13:00:00.000Z' }) endsAt!: string;
  @ApiProperty({ enum: SESSION_STATUSES, nullable: true, description: '忙碌時為 null' })
  status!: SessionStatusValue | null;
  @ApiProperty({ type: Boolean, nullable: true }) isMakeup!: boolean | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
}
