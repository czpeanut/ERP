import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { EnrollmentStatus } from '@erp/shared';
import { PageQueryDto } from '../../common/http/pagination';

export class EnrollmentDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() studentId!: string;
  @ApiProperty({ example: 'S202700001' }) studentCode!: string;
  @ApiProperty({ example: '陳小明' }) studentName!: string;
  @ApiProperty() classId!: string;
  @ApiProperty({ example: '2027S-MATH-G7A' }) classCode!: string;
  @ApiProperty({ example: '2027 春季 國一數學 A 班' }) className!: string;
  @ApiProperty({ enum: EnrollmentStatus, enumName: 'EnrollmentStatus' })
  status!: EnrollmentStatus;
  @ApiProperty({ example: 1, description: '從第幾堂開始上（插班時大於 1）' })
  startSessionSeq!: number;
  @ApiProperty({ example: '2027-02-10T03:00:00.000Z' }) enrolledAt!: string;
  @ApiProperty({ type: String, nullable: true, description: '退班、轉班、結業的時間' })
  endedAt!: string | null;
}

export class CreateEnrollmentDto {
  @ApiProperty()
  @IsUUID()
  studentId!: string;

  @ApiPropertyOptional({
    example: 5,
    description:
      '插班：從第幾堂開始上（1 起算，不可超過總堂數）。省略時為下一堂尚未上的課；還沒排課且未到開班日時為 1。',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  startSessionSeq?: number;
}

export class WithdrawEnrollmentDto {
  @ApiPropertyOptional({ example: '家長要求', description: '退班原因（記錄在稽核日誌）' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class EnrollmentListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: EnrollmentStatus, enumName: 'EnrollmentStatus' })
  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;
}

export class CarryOverStudentDto {
  @ApiProperty() studentId!: string;
  @ApiProperty({ example: '陳小明' }) studentName!: string;
  @ApiPropertyOptional({ description: '未結轉的原因' }) reason?: string;
}

export class CarryOverResultDto {
  @ApiProperty({ type: [CarryOverStudentDto], description: '已報名到這個班級的學生' })
  enrolled!: CarryOverStudentDto[];
  @ApiProperty({ type: [CarryOverStudentDto], description: '未結轉的學生與原因' })
  skipped!: CarryOverStudentDto[];
}
