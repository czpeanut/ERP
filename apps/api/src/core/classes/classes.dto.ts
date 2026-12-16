import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ClassStatus } from '@erp/db';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTaipeiDate } from '../../common/http/validators';

export class ClassCourseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'MATH-G7' }) code!: string;
  @ApiProperty({ example: '國一數學' }) name!: string;
}

export class ClassDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty({ type: ClassCourseDto }) course!: ClassCourseDto;
  @ApiProperty({ example: '2027S-MATH-G7A' }) code!: string;
  @ApiProperty({ example: '2027 春季 國一數學 A 班' }) name!: string;
  @ApiProperty({ example: '2027-02-16', description: '開班日（台北日期）' }) termStart!: string;
  @ApiProperty({ example: '2027-05-11', description: '結業日（台北日期）' }) termEnd!: string;
  @ApiProperty({ example: 12, description: '整期總堂數，插班與退費計算的分母' })
  totalSessions!: number;
  @ApiProperty({ example: 20, description: '人數上限' }) capacity!: number;
  @ApiProperty({ enum: ClassStatus, enumName: 'ClassStatus' }) status!: ClassStatus;
  @ApiProperty({ example: 8, description: '目前在讀（ACTIVE）的報名數' })
  activeEnrollmentCount!: number;
}

export class CreateClassDto {
  @ApiProperty()
  @IsUUID()
  courseId!: string;

  @ApiProperty({ example: '2027S-MATH-G7A', description: '分校內唯一；英數字與 -' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/, { message: 'code 只能包含英數字與 -，最多 50 字' })
  code!: string;

  @ApiProperty({ example: '2027 春季 國一數學 A 班' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '2027-02-16' })
  @IsTaipeiDate()
  termStart!: string;

  @ApiProperty({ example: '2027-05-11' })
  @IsTaipeiDate()
  termEnd!: string;

  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions!: number;

  @ApiProperty({ example: 20 })
  @IsInt()
  @Min(1)
  @Max(1000)
  capacity!: number;
}

/** 狀態請用 open / close 動作變更，不在這裡修改。 */
export class UpdateClassDto extends PartialType(CreateClassDto) {}

export class ClassListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依代碼或名稱搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ enum: ClassStatus, enumName: 'ClassStatus' })
  @IsOptional()
  @IsEnum(ClassStatus)
  status?: ClassStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;
}
