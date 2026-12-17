import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { InvoiceLineKind, InvoiceStatus } from '@erp/db';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTaipeiDate } from '../../common/http/validators';

export class InvoiceLineDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: InvoiceLineKind, enumName: 'InvoiceLineKind' }) kind!: InvoiceLineKind;
  @ApiProperty({ example: '學費（插班：第 5 堂起，8/12 堂）' }) description!: string;
  @ApiProperty({ example: 6667, description: '金額（元）；折扣為負數' }) amount!: number;
}

export class InvoiceStudentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'S2027-0001' }) code!: string;
  @ApiProperty({ example: '王小明' }) name!: string;
}

export class InvoiceDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({
    example: 'INV-2027-000123',
    description: '分校內唯一，格式 INV-<年度>-<6 位流水號>',
  })
  number!: string;
  @ApiProperty() studentId!: string;
  @ApiProperty({ type: InvoiceStudentDto }) student!: InvoiceStudentDto;
  @ApiProperty({ type: String, nullable: true }) enrollmentId!: string | null;
  @ApiProperty({ description: '開立時間（UTC）' }) issuedAt!: string;
  @ApiProperty({ example: '2027-03-09', description: '繳費期限（台北日期）' }) dueDate!: string;
  @ApiProperty({ enum: InvoiceStatus, enumName: 'InvoiceStatus' }) status!: InvoiceStatus;
  @ApiProperty({ example: 8467, description: '明細加總（元），開立時寫入' }) totalAmount!: number;
  @ApiProperty({ example: 8467, description: '應收 = totalAmount + 已核准調整（元）' })
  dueAmount!: number;
  @ApiProperty({ example: 0, description: '已收（沖帳加總，元）' }) paidAmount!: number;
  @ApiProperty({ example: 8467, description: '未付餘額（元）；作廢為 0' }) balanceAmount!: number;
  @ApiProperty({ type: String, nullable: true }) voidReason!: string | null;
}

export class InvoiceDetailDto extends InvoiceDto {
  @ApiProperty({ type: [InvoiceLineDto] }) lines!: InvoiceLineDto[];
}

export class InvoiceListQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ enum: InvoiceStatus, enumName: 'InvoiceStatus' })
  @IsOptional()
  @IsEnum(InvoiceStatus)
  status?: InvoiceStatus;

  @ApiPropertyOptional({ example: '2027-03-01', description: '開立日起（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  issuedFrom?: string;

  @ApiPropertyOptional({ example: '2027-03-31', description: '開立日迄（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  issuedTo?: string;

  @ApiPropertyOptional({ description: '依帳單編號搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;
}

export class VoidInvoiceDto {
  @ApiProperty({ example: '報名資料輸入錯誤，重新開立' })
  @IsString()
  @IsNotEmpty({ message: '請填寫作廢原因' })
  @MaxLength(200)
  reason!: string;
}
