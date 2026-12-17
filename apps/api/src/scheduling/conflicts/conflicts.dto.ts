import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsOptional,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CONFLICT_TYPES, type ConflictType } from './detect-conflicts';

/** 一次最多檢查的候選課堂數（一個班級一期通常不超過 60 堂）。 */
export const MAX_CANDIDATES = 200;

export class CandidateSessionDto {
  @ApiProperty({ description: '班級（必須屬於目前分校）' })
  @IsUUID()
  classId!: string;

  @ApiProperty()
  @IsUUID()
  teacherId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '教室；null 表示不指定' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsUUID()
  classroomId?: string | null;

  @ApiProperty({ example: '2027-03-02T11:00:00.000Z' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2027-03-02T13:00:00.000Z' })
  @IsISO8601({ strict: true })
  endsAt!: string;
}

export class ConflictCheckRequestDto {
  @ApiProperty({ type: [CandidateSessionDto], maxItems: MAX_CANDIDATES })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CANDIDATES)
  @ValidateNested({ each: true })
  @Type(() => CandidateSessionDto)
  candidates!: CandidateSessionDto[];

  @ApiPropertyOptional({
    type: [String],
    description: '不列入比對的既有課堂（改期、換老師時填原課堂 ID，避免和自己衝突）',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_CANDIDATES)
  @IsUUID('all', { each: true })
  excludeSessionIds?: string[];
}

export class ConflictingSlotDto {
  @ApiProperty({ enum: ['SESSION', 'CANDIDATE'] })
  kind!: 'SESSION' | 'CANDIDATE';

  @ApiProperty({
    type: String,
    nullable: true,
    description: '既有課堂 ID；其他分校的課堂只顯示為忙碌，不提供 ID（總部除外）',
  })
  sessionId!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: '同一批的候選課堂位置' })
  candidateIndex!: number | null;

  @ApiProperty() branchId!: string;

  @ApiProperty({ type: String, nullable: true, description: '其他分校的課堂不提供（總部除外）' })
  classId!: string | null;

  @ApiProperty() startsAt!: string;
  @ApiProperty() endsAt!: string;
}

export class ConflictDto {
  @ApiProperty({
    enum: CONFLICT_TYPES,
    description:
      'TEACHER_OVERLAP 老師時段重疊；CLASSROOM_OVERLAP 教室時段重疊；TRAVEL_BUFFER 跨分校交通緩衝不足；OUTSIDE_AVAILABILITY 超出老師可授課時段；STUDENT_OVERLAP 學生同時段有其他課',
  })
  type!: ConflictType;

  @ApiProperty({ description: '衝突的候選課堂在 candidates 中的位置（0 起算）' })
  candidateIndex!: number;

  @ApiProperty({ example: '老師在這個時段已有其他課程' }) message!: string;

  @ApiProperty({ type: ConflictingSlotDto, nullable: true })
  conflictingWith!: ConflictingSlotDto | null;

  @ApiProperty({ type: Number, nullable: true, description: '交通緩衝不足時要求的分鐘數' })
  bufferMinutes!: number | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    description: '學生同時段有其他課時，衝堂的學生 ID',
  })
  studentIds!: string[] | null;
}

export class ConflictCheckResultDto {
  @ApiProperty({ description: '沒有任何衝突' }) ok!: boolean;
  @ApiProperty({ type: [ConflictDto] }) conflicts!: ConflictDto[];
}
