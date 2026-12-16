import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { IsMinuteOfDay, IsTaipeiDate } from '../../common/http/validators';

export class ClassScheduleDto {
  @ApiProperty() id!: string;
  @ApiProperty() classId!: string;
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = 星期日 … 6 = 星期六（台北時間）' })
  weekday!: number;
  @ApiProperty({ example: 1140, description: '台北時間午夜起算的分鐘數' }) startMinute!: number;
  @ApiProperty({ example: 1260 }) endMinute!: number;
  @ApiProperty() teacherId!: string;
  @ApiProperty({ type: String, nullable: true }) classroomId!: string | null;
  @ApiProperty({ example: '2027-02-16' }) effectiveFrom!: string;
  @ApiProperty({ type: String, nullable: true }) effectiveTo!: string | null;
}

export class CreateClassScheduleDto {
  @ApiProperty({ minimum: 0, maximum: 6 })
  @IsInt()
  @Min(0)
  @Max(6)
  weekday!: number;

  @ApiProperty({ example: 1140 })
  @IsMinuteOfDay()
  startMinute!: number;

  @ApiProperty({ example: 1260 })
  @IsMinuteOfDay()
  endMinute!: number;

  @ApiProperty()
  @IsUUID()
  teacherId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsUUID()
  classroomId?: string | null;

  @ApiProperty({ example: '2027-02-16' })
  @IsTaipeiDate()
  effectiveFrom!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsTaipeiDate()
  effectiveTo?: string | null;
}

export class UpdateClassScheduleDto {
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
  @IsUUID()
  teacherId?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 表示不指定教室' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsUUID()
  classroomId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsTaipeiDate()
  effectiveFrom?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 表示無結束日' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsTaipeiDate()
  effectiveTo?: string | null;
}
