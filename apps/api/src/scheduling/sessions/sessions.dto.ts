import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ConflictDto } from '../conflicts/conflicts.dto';

export const SESSION_STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED'] as const;
export type SessionStatusValue = (typeof SESSION_STATUSES)[number];

export class SessionDto {
  @ApiProperty() id!: string;
  @ApiProperty() classId!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ description: '第幾堂（1 起算）' }) seq!: number;
  @ApiProperty() teacherId!: string;
  @ApiProperty({ type: String, nullable: true }) classroomId!: string | null;
  @ApiProperty({ example: '2027-03-02T11:00:00.000Z' }) startsAt!: string;
  @ApiProperty({ example: '2027-03-02T13:00:00.000Z' }) endsAt!: string;
  @ApiProperty({ enum: SESSION_STATUSES }) status!: SessionStatusValue;
  @ApiProperty() isMakeup!: boolean;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
}

export class GenerateSessionsDto {
  @ApiPropertyOptional({ description: 'true：只預覽展開結果與衝突，不寫入' })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class PlannedSessionDto {
  @ApiProperty({ type: String, nullable: true, description: '預覽時為 null' }) id!: string | null;
  @ApiProperty() seq!: number;
  @ApiProperty({ example: '2027-03-02', description: '台北日期' }) date!: string;
  @ApiProperty() startsAt!: string;
  @ApiProperty() endsAt!: string;
  @ApiProperty() teacherId!: string;
  @ApiProperty({ type: String, nullable: true }) classroomId!: string | null;
}

export class GenerateSessionsResultDto {
  @ApiProperty({ description: '是否已寫入（預覽或有衝突時為 false）' }) created!: boolean;
  @ApiProperty({ type: [PlannedSessionDto] }) sessions!: PlannedSessionDto[];
  @ApiProperty({
    type: [ConflictDto],
    description: '衝突清單；candidateIndex 對應 sessions 的位置',
  })
  conflicts!: ConflictDto[];
}

export class UpdateSessionDto {
  @ApiPropertyOptional({ example: '2027-03-04T11:00:00.000Z', description: '改期：新的開始時間' })
  @IsOptional()
  @IsISO8601({ strict: true })
  startsAt?: string;

  @ApiPropertyOptional({ example: '2027-03-04T13:00:00.000Z', description: '改期：新的結束時間' })
  @IsOptional()
  @IsISO8601({ strict: true })
  endsAt?: string;

  @ApiPropertyOptional({ description: '換老師' })
  @IsOptional()
  @IsUUID()
  teacherId?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '換教室；null 表示不指定' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsUUID()
  classroomId?: string | null;
}

export class CancelSessionDto {
  @ApiProperty({ example: '颱風停課' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;
}
