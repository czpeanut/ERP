import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { EnrollmentStatus } from '@erp/shared';
import { PageQueryDto } from '../../common/http/pagination';
import { PHONE_SEARCH_PATTERN } from '../shared/phone';
import { IsTaipeiDate } from '../../common/http/validators';
import { PHONE_PATTERN } from '../guardians/guardians.dto';

export class StudentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'S202700001', description: '學號' }) code!: string;
  @ApiProperty({ example: '陳小明' }) name!: string;
  @ApiProperty({ type: String, nullable: true, example: '2014-05-01' }) birthDate!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '某某國中' }) school!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '國一' }) grade!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty() active!: boolean;
}

export class StudentGuardianDto {
  @ApiProperty() guardianId!: string;
  @ApiProperty({ example: '陳媽媽' }) name!: string;
  @ApiProperty({ example: '0922-000-001' }) phone!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true }) lineId!: string | null;
  @ApiProperty({ example: '母', description: '與學生的關係：父、母、其他' }) relation!: string;
  @ApiProperty({ description: '主要聯絡人' }) isPrimary!: boolean;
}

/** 學生在「目前分校」的報名紀錄；其他分校的報名不會出現。 */
export class StudentEnrollmentDto {
  @ApiProperty() id!: string;
  @ApiProperty() classId!: string;
  @ApiProperty({ example: '2027S-MATH-G7A' }) classCode!: string;
  @ApiProperty({ example: '2027 春季 國一數學 A 班' }) className!: string;
  @ApiProperty({ enum: EnrollmentStatus, enumName: 'EnrollmentStatus' })
  status!: EnrollmentStatus;
  @ApiProperty({ example: '2027-02-10T03:00:00.000Z' }) enrolledAt!: string;
}

export class StudentDetailDto extends StudentDto {
  @ApiProperty({ type: [StudentGuardianDto] }) guardians!: StudentGuardianDto[];
  @ApiProperty({ type: [StudentEnrollmentDto], description: '只含目前分校的報名' })
  enrollments!: StudentEnrollmentDto[];
}

export class DuplicateCandidateDto {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

/** 建立學生時一併設定家長：指定既有家長（guardianId），或填寫資料新增一位。 */
export class StudentGuardianInput {
  @ApiPropertyOptional({ description: '既有家長的 ID；省略時以下方資料新增家長' })
  @IsOptional()
  @IsUUID()
  guardianId?: string;

  @ApiPropertyOptional({ example: '陳媽媽' })
  @ValidateIf((o: StudentGuardianInput) => !o.guardianId)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ example: '0922-000-001' })
  @ValidateIf((o: StudentGuardianInput) => !o.guardianId)
  @Matches(PHONE_PATTERN, { message: 'phone 格式不正確' })
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  lineId?: string;

  @ApiProperty({ example: '母' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  relation!: string;

  @ApiPropertyOptional({ description: '主要聯絡人；都未指定時第一位為主要聯絡人' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class CreateStudentDto {
  @ApiPropertyOptional({
    example: 'S202700001',
    description:
      '學號；省略時自動產生，格式為 S + 西元年（台北時間）+ 5 位流水號，例如 S202700001。資料轉移時可帶入舊學號。',
  })
  @IsOptional()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/, { message: 'code 只能包含英數字與 -，最多 32 字' })
  code?: string;

  @ApiProperty({ example: '陳小明' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2014-05-01' })
  @IsOptional()
  @IsTaipeiDate()
  birthDate?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  school?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  grade?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(PHONE_PATTERN, { message: 'phone 格式不正確' })
  phone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ApiPropertyOptional({ type: [StudentGuardianInput] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => StudentGuardianInput)
  guardians?: StudentGuardianInput[];

  @ApiPropertyOptional({
    description: '姓名＋電話與既有學生相同時會回 409 DUPLICATE；確認不是同一人後帶 true 重新送出',
  })
  @IsOptional()
  @IsBoolean()
  allowDuplicate?: boolean;
}

export class UpdateStudentDto extends PartialType(
  OmitType(CreateStudentDto, ['guardians', 'allowDuplicate']),
) {
  @ApiPropertyOptional({ description: '停用（例如畢業、不再上課）' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class LinkGuardianDto {
  @ApiProperty({ example: '父' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  relation!: string;

  @ApiPropertyOptional({ description: '設為主要聯絡人（其他家長會自動取消）' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class StudentListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依姓名或學號搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '依學生或家長電話搜尋（忽略 - 與空白，至少 3 碼）' })
  @IsOptional()
  @Matches(PHONE_SEARCH_PATTERN, { message: 'phone 至少要有 3 碼數字' })
  phone?: string;

  @ApiPropertyOptional({ description: '只列出啟用中的學生（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;

  @ApiPropertyOptional({
    enum: EnrollmentStatus,
    enumName: 'EnrollmentStatus',
    description: '只列出在目前分校有此狀態報名的學生',
  })
  @IsOptional()
  @IsEnum(EnrollmentStatus)
  enrollmentStatus?: EnrollmentStatus;
}

export class DuplicateQueryDto {
  @ApiProperty({ example: '陳小明' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: '0922-000-001', description: '學生或家長電話' })
  @Matches(PHONE_PATTERN, { message: 'phone 格式不正確' })
  phone!: string;
}
