import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '@erp/db';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTaipeiDate } from '../../common/http/validators';

const MAX_AMOUNT = 100_000_000;

export class PaymentAllocationDto {
  @ApiProperty() invoiceId!: string;
  @ApiProperty({ example: 'INV-2027-000123' }) invoiceNumber!: string;
  @ApiProperty({ example: 5000, description: '沖帳金額（元）；沖正為負數' }) amount!: number;
}

export class PaymentReceiptDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'TPE-01-2027-000123' }) number!: string;
  @ApiProperty() issuedAt!: string;
  @ApiProperty({ type: String, nullable: true }) voidedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) voidReason!: string | null;
}

export class PaymentDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ type: String, nullable: true }) studentId!: string | null;
  @ApiProperty({ type: String, nullable: true }) guardianId!: string | null;
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' }) method!: PaymentMethod;
  @ApiProperty({ example: 10000, description: '金額（元）；沖正為負數' }) amount!: number;
  @ApiProperty({ example: '2027-03-02', description: '歸屬的營業日（台北日期）' })
  businessDate!: string;
  @ApiProperty() receivedAt!: string;
  @ApiProperty() receivedById!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '這筆是沖正時，指向原收款' })
  reversalOfId!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '已被沖正時，指向沖正的那筆收款' })
  reversedById!: string | null;
  @ApiProperty({ type: [PaymentAllocationDto] }) allocations!: PaymentAllocationDto[];
  @ApiProperty({ example: 0, description: '未沖帳金額（預收款，元）' }) unallocatedAmount!: number;
  @ApiProperty({
    type: PaymentReceiptDto,
    nullable: true,
    description: '目前有效（未作廢）的收據；沒有時為 null（沖正紀錄、或收據已作廢尚未補開）',
  })
  receipt!: PaymentReceiptDto | null;
  @ApiProperty({
    type: [PaymentReceiptDto],
    description: '這筆收款開過的所有收據（含已作廢），依開立時間排序',
  })
  receipts!: PaymentReceiptDto[];
}

export class AllocationInputDto {
  @ApiProperty()
  @IsUUID()
  invoiceId!: string;

  @ApiProperty({ example: 5000, description: '沖到這張帳單的金額（正整數元）' })
  @IsInt({ message: '$property 必須是整數元' })
  @Min(1)
  @Max(MAX_AMOUNT)
  amount!: number;
}

export class CreatePaymentDto {
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiProperty({ example: 10000, description: '收款金額（正整數元）' })
  @IsInt({ message: '$property 必須是整數元' })
  @Min(1)
  @Max(MAX_AMOUNT)
  amount!: number;

  @ApiPropertyOptional({
    example: '2027-03-02',
    description: '營業日（台北日期）；未指定為今天。不可晚於今天，已日結的營業日不可收款',
  })
  @IsOptional()
  @IsTaipeiDate()
  businessDate?: string;

  @ApiPropertyOptional({
    description: '付款的學生；未指定時，若沖帳的帳單都屬於同一位學生則自動帶入',
  })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ description: '付款的家長（例如兄弟姊妹合併繳費）' })
  @IsOptional()
  @IsUUID()
  guardianId?: string;

  @ApiPropertyOptional({ example: '現金，找零 0 元' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @ApiProperty({
    type: [AllocationInputDto],
    description: '沖帳明細；合計不可超過收款金額，剩下的為預收款。每張帳單只能出現一次',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AllocationInputDto)
  allocations!: AllocationInputDto[];
}

export class ReversePaymentDto {
  @ApiProperty({ example: '金額輸入錯誤' })
  @IsString()
  @IsNotEmpty({ message: '請填寫沖正原因' })
  @MaxLength(200)
  reason!: string;

  @ApiPropertyOptional({
    example: '2027-03-03',
    description: '沖正歸屬的營業日（台北日期）；未指定為今天',
  })
  @IsOptional()
  @IsTaipeiDate()
  businessDate?: string;
}

export class PaymentListQueryDto extends PageQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ description: '沖到這張帳單的收款' })
  @IsOptional()
  @IsUUID()
  invoiceId?: string;

  @ApiPropertyOptional({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @ApiPropertyOptional({ example: '2027-03-01', description: '營業日起（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  businessDateFrom?: string;

  @ApiPropertyOptional({ example: '2027-03-31', description: '營業日迄（台北日期，含）' })
  @IsOptional()
  @IsTaipeiDate()
  businessDateTo?: string;
}
