import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsTaipeiDate } from '../../common/http/validators';

export class HolidayDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '2027-04-05' }) date!: string;
  @ApiProperty({ example: '清明節' }) name!: string;
  @ApiProperty({ type: String, nullable: true, description: 'null 表示所有分校停課（總部設定）' })
  branchId!: string | null;
}

export class HolidayListQueryDto {
  @ApiProperty({ example: '2027-01-01', description: '台北日期（含）' })
  @IsTaipeiDate()
  from!: string;

  @ApiProperty({ example: '2027-12-31', description: '台北日期（含）' })
  @IsTaipeiDate()
  to!: string;
}

export class CreateHolidayDto {
  @ApiProperty({ example: '2027-04-05' })
  @IsTaipeiDate()
  date!: string;

  @ApiProperty({ example: '清明節' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({
    description: 'true：所有分校停課（只限總部）；false 或省略：只有目前分校（x-branch-id）停課',
  })
  @IsOptional()
  @IsBoolean()
  allBranches?: boolean;
}
