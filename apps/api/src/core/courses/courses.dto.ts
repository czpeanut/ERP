import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTwdAmount } from '../../common/http/validators';

export class CourseDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'MATH-G7' }) code!: string;
  @ApiProperty({ example: '國一數學' }) name!: string;
  @ApiProperty({ example: '數學' }) subject!: string;
  @ApiProperty({ type: String, nullable: true, example: '國一' }) gradeLevel!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 600,
    description: '預設鐘點費（元／小時），老師沒有個別費率時使用',
  })
  defaultHourlyRate!: number | null;
  @ApiProperty() active!: boolean;
}

export class CreateCourseDto {
  @ApiProperty({ example: 'MATH-G7', description: '課程代碼，全公司唯一；英數字與 -' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{0,31}$/, { message: 'code 只能包含英數字與 -，最多 32 字' })
  code!: string;

  @ApiProperty({ example: '國一數學' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '數學' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  subject!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '國一' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  gradeLevel?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 600 })
  @IsOptional()
  @IsTwdAmount()
  defaultHourlyRate?: number | null;
}

export class UpdateCourseDto extends PartialType(CreateCourseDto) {
  @ApiPropertyOptional({ description: '停用後不能再用來開新班級' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CourseListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依代碼或名稱搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '科目' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  subject?: string;

  @ApiPropertyOptional({ description: '只列出啟用中的課程（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}
