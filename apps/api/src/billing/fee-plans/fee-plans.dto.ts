import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { FeeItemKind } from '@erp/db';
import { IsTwdAmount } from '../../common/http/validators';

export class FeePlanItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: FeeItemKind, enumName: 'FeeItemKind' }) kind!: FeeItemKind;
  @ApiProperty({ example: '學費' }) name!: string;
  @ApiProperty({ example: 12000, description: '整期金額（元）' }) amount!: number;
  @ApiProperty({ description: '插班時是否依剩餘堂數比例計算' }) prorate!: boolean;
}

export class FeePlanDto {
  @ApiProperty() id!: string;
  @ApiProperty() classId!: string;
  @ApiProperty({ example: '一般' }) name!: string;
  @ApiProperty({ description: '報名時自動開帳單使用的方案；每班恰有一個' }) isDefault!: boolean;
  @ApiProperty({ example: 13500, description: '各項目金額加總（元）' }) totalAmount!: number;
  @ApiProperty({
    description: '已被帳單使用：不可刪除、不可修改項目（可改名稱、設為預設），需要調整請新增方案',
  })
  locked!: boolean;
  @ApiProperty({ type: [FeePlanItemDto] }) items!: FeePlanItemDto[];
  @ApiProperty() createdAt!: string;
}

export class FeePlanItemInputDto {
  @ApiProperty({ enum: FeeItemKind, enumName: 'FeeItemKind' })
  @IsEnum(FeeItemKind)
  kind!: FeeItemKind;

  @ApiProperty({ example: '學費' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: 12000, description: '整期金額（整數元）' })
  @IsTwdAmount()
  amount!: number;

  @ApiPropertyOptional({
    description: '插班時是否依剩餘堂數比例計算。未指定時：學費（TUITION）為 true，其他為 false',
  })
  @IsOptional()
  @IsBoolean()
  prorate?: boolean;
}

export class CreateFeePlanDto {
  @ApiProperty({ example: '一般' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({ description: '設為預設方案。班級的第一個方案一律為預設' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiProperty({ type: [FeePlanItemInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: '收費方案至少要有一個項目' })
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => FeePlanItemInputDto)
  items!: FeePlanItemInputDto[];
}

/** 改名稱或整批替換項目。預設方案請用 `POST /fee-plans/:id/set-default` 切換。 */
export class UpdateFeePlanDto {
  @ApiPropertyOptional({ example: '一般' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({
    type: [FeePlanItemInputDto],
    description: '整批替換項目；方案已被帳單使用時不可修改',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: '收費方案至少要有一個項目' })
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => FeePlanItemInputDto)
  items?: FeePlanItemInputDto[];
}
