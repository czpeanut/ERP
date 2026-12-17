import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaymentMethod } from '@erp/db';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTaipeiDate } from '../../common/http/validators';

export class ReceiptDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ example: 'TPE-01-2027-000123', description: '<分校代碼>-<年度>-<6 位流水號>' })
  number!: string;
  @ApiProperty({ example: 2027 }) year!: number;
  @ApiProperty({ example: 123 }) seq!: number;
  @ApiProperty() paymentId!: string;
  @ApiProperty({ type: String, nullable: true }) studentId!: string | null;
  @ApiProperty({ example: 10000, description: '收款金額（元）' }) amount!: number;
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' }) method!: PaymentMethod;
  @ApiProperty({ example: '2027-03-02', description: '收款營業日（台北日期）' })
  businessDate!: string;
  @ApiProperty() issuedAt!: string;
  @ApiProperty({ type: String, nullable: true }) voidedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) voidReason!: string | null;
}

export class ReceiptListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依收據編號搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: '2027-03-01', description: '開立日起（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  issuedFrom?: string;

  @ApiPropertyOptional({ example: '2027-03-31', description: '開立日迄（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  issuedTo?: string;

  @ApiPropertyOptional({ description: 'true 只看已作廢、false 只看有效' })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  voided?: boolean;
}

export class VoidReceiptDto {
  @ApiProperty({ example: '列印錯誤' })
  @IsString()
  @IsNotEmpty({ message: '請填寫作廢原因' })
  @MaxLength(200)
  reason!: string;
}
