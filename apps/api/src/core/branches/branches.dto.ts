import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';

export class BranchSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'TPE-01' }) code!: string;
  @ApiProperty({ example: '台北總校' }) name!: string;
  @ApiProperty({ example: '臺北市' }) county!: string;
}

export class BranchSettingDto {
  @ApiProperty({ example: 30, description: '老師同一天跨分校上課，兩堂之間至少間隔的分鐘數' })
  travelBufferMinutes!: number;
  @ApiProperty({ example: 7, description: '帳單預設繳費期限（天）' })
  invoiceDueDays!: number;
}

export class CurrentBranchDto extends BranchSummaryDto {
  @ApiProperty({ example: 30, description: '老師跨分校上課的交通緩衝分鐘數' })
  travelBufferMinutes!: number;
  @ApiProperty({ example: 7, description: '帳單預設繳費期限（天）' })
  invoiceDueDays!: number;
}

export class BranchBrandDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '逸學' }) name!: string;
}

export class BranchAreaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '台中' }) name!: string;
  @ApiProperty() regionId!: string;
  @ApiProperty({ example: '中部' }) regionName!: string;
}

export class BranchDto extends BranchSummaryDto {
  @ApiProperty({ type: String, nullable: true }) address!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: BranchBrandDto, nullable: true }) brand!: BranchBrandDto | null;
  @ApiProperty({ type: BranchAreaDto, nullable: true, description: '所屬縣市區' })
  area!: BranchAreaDto | null;
  @ApiProperty({ type: String, nullable: true, description: '分校聯絡信箱' }) email!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '班主任 LINE ID' })
  lineId!: string | null;
  @ApiProperty() active!: boolean;
  @ApiProperty({ type: BranchSettingDto }) setting!: BranchSettingDto;
}

/** 列表查詢 DTO 的範例：繼承 PageQueryDto，再加上篩選欄位。 */
export class BranchListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依代碼或名稱搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '只列出啟用中的分校（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}

export class UpdateBranchSettingDto {
  @ApiPropertyOptional({ example: 30, minimum: 0, maximum: 240 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  travelBufferMinutes?: number;

  @ApiPropertyOptional({ example: 7, minimum: 0, maximum: 365 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  invoiceDueDays?: number;
}

export class CreateBranchDto {
  @ApiProperty({
    example: 'TPE-01',
    description: '分校代碼，全公司唯一，也是收據字軌前綴；建立後不可修改。大寫英數字與 -',
  })
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,15}$/, { message: 'code 只能包含大寫英數字與 -，最多 16 字' })
  code!: string;

  @ApiProperty({ example: '台北總校' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: '臺北市', description: '所在縣市，決定預設退費規則' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  county!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '品牌 ID' })
  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '所屬縣市區 ID' })
  @IsOptional()
  @IsUUID()
  areaId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '分校聯絡信箱' })
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '班主任 LINE ID' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  lineId?: string | null;

  @ApiPropertyOptional({ type: UpdateBranchSettingDto, description: '省略的設定使用預設值' })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateBranchSettingDto)
  setting?: UpdateBranchSettingDto;
}

/** 分校代碼建立後不可修改（收據字軌會用到）。 */
export class UpdateBranchDto extends PartialType(OmitType(CreateBranchDto, ['code', 'setting'])) {
  @ApiPropertyOptional({ description: '停用後無法再被選為操作分校' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
