import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { PHONE_SEARCH_PATTERN } from '../shared/phone';

export const PHONE_PATTERN = /^\+?[0-9][0-9\- ()#]{5,29}$/;

export class GuardianDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '陳媽媽' }) name!: string;
  @ApiProperty({ example: '0922-000-001' }) phone!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: String, nullable: true }) lineId!: string | null;
}

export class GuardianStudentDto {
  @ApiProperty() studentId!: string;
  @ApiProperty({ example: 'S202700001' }) code!: string;
  @ApiProperty({ example: '陳小明' }) name!: string;
  @ApiProperty({ example: '母' }) relation!: string;
  @ApiProperty() isPrimary!: boolean;
}

export class GuardianDetailDto extends GuardianDto {
  @ApiProperty({ type: [GuardianStudentDto] }) students!: GuardianStudentDto[];
}

export class CreateGuardianDto {
  @ApiProperty({ example: '陳媽媽' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: '0922-000-001' })
  @Matches(PHONE_PATTERN, { message: 'phone 格式不正確' })
  phone!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  lineId?: string | null;
}

export class UpdateGuardianDto extends PartialType(CreateGuardianDto) {}

export class GuardianListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依姓名搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '依電話搜尋（忽略 - 與空白，至少 3 碼）' })
  @IsOptional()
  @Matches(PHONE_SEARCH_PATTERN, { message: 'phone 至少要有 3 碼數字' })
  phone?: string;
}
