import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsMinuteOfDay, IsTaipeiDate } from '../../common/http/validators';

// ───────────── 每週固定時段 ─────────────

export class AvailabilityRuleDto {
  @ApiProperty() id!: string;
  @ApiProperty() teacherId!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null 表示任何分校皆可' })
  branchId!: string | null;
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = 星期日 … 6 = 星期六' })
  weekday!: number;
  @ApiProperty({ example: 1080, description: '台北時間午夜起算的分鐘數' })
  startMinute!: number;
  @ApiProperty({ example: 1320 }) endMinute!: number;
  @ApiProperty({ example: '2027-02-01' }) effectiveFrom!: string;
  @ApiProperty({ type: String, nullable: true, example: null }) effectiveTo!: string | null;
}

export class CreateAvailabilityRuleDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = 星期日 … 6 = 星期六' })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty({ example: 1080 })
  @IsMinuteOfDay()
  startMinute!: number;

  @ApiProperty({ example: 1320 })
  @IsMinuteOfDay()
  endMinute!: number;

  @ApiProperty({ example: '2027-02-01' })
  @IsTaipeiDate()
  effectiveFrom!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2027-07-31' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsTaipeiDate()
  effectiveTo?: string | null;

  @ApiPropertyOptional({
    description:
      'true：只適用於目前操作的分校（x-branch-id）；false 或省略：任何分校皆可。分校不從 body 指定。',
  })
  @IsOptional()
  @IsBoolean()
  currentBranchOnly?: boolean;
}

export class UpdateAvailabilityRuleDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 6 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  weekday?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMinuteOfDay()
  startMinute?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMinuteOfDay()
  endMinute?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsTaipeiDate()
  effectiveFrom?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 表示無結束日' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsTaipeiDate()
  effectiveTo?: string | null;

  @ApiPropertyOptional({
    description: 'true：改為只適用目前操作的分校；false：改為任何分校皆可',
  })
  @IsOptional()
  @IsBoolean()
  currentBranchOnly?: boolean;
}

// ───────────── 特定日期例外 ─────────────

export const AVAILABILITY_EXCEPTION_KINDS = ['UNAVAILABLE', 'EXTRA'] as const;
export type AvailabilityExceptionKind = (typeof AVAILABILITY_EXCEPTION_KINDS)[number];

export class AvailabilityExceptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() teacherId!: string;
  @ApiProperty({
    enum: AVAILABILITY_EXCEPTION_KINDS,
    description: 'UNAVAILABLE：這段時間不可上課；EXTRA：加開可上課時段（任何分校）',
  })
  kind!: AvailabilityExceptionKind;
  @ApiProperty({ example: '2027-03-02T10:00:00.000Z' }) startsAt!: string;
  @ApiProperty({ example: '2027-03-02T14:00:00.000Z' }) endsAt!: string;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
}

export class CreateAvailabilityExceptionDto {
  @ApiProperty({ enum: AVAILABILITY_EXCEPTION_KINDS })
  @IsIn(AVAILABILITY_EXCEPTION_KINDS)
  kind!: AvailabilityExceptionKind;

  @ApiProperty({ example: '2027-03-02T10:00:00.000Z', description: 'ISO 8601 時間點' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2027-03-02T14:00:00.000Z' })
  @IsISO8601({ strict: true })
  endsAt!: string;

  @ApiPropertyOptional({ example: '研習' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class DateRangeQueryDto {
  @ApiProperty({ example: '2027-03-01', description: '台北日期（含）' })
  @IsTaipeiDate()
  from!: string;

  @ApiProperty({ example: '2027-03-31', description: '台北日期（含）' })
  @IsTaipeiDate()
  to!: string;
}

export class OptionalDateRangeQueryDto {
  @ApiPropertyOptional({ example: '2027-03-01', description: '台北日期（含）' })
  @IsOptional()
  @IsTaipeiDate()
  from?: string;

  @ApiPropertyOptional({ example: '2027-03-31', description: '台北日期（含）' })
  @IsOptional()
  @IsTaipeiDate()
  to?: string;
}

// ───────────── 展開後的時段 ─────────────

export class AvailabilitySlotDto {
  @ApiProperty({ example: '2027-03-02T10:00:00.000Z' }) startsAt!: string;
  @ApiProperty({ example: '2027-03-02T14:00:00.000Z' }) endsAt!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null 表示任何分校皆可' })
  branchId!: string | null;
}
