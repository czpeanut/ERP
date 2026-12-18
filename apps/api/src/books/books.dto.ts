import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { BookMovementKind, BookOrderKind, BookOrderStatus } from '@erp/db';
import { IsTaipeiDate } from '../common/http/validators';

const TERM = /^\d{4}[SF]$/;
const TERM_MESSAGE = '學期代碼格式為 西元年 + S（春）或 F（秋），例如 2027F';

// ───────────── 廠商 ─────────────

export class VendorDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '大地印刷' }) name!: string;
  @ApiProperty({ type: String, nullable: true }) contactName!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '叫書時寄信的信箱' })
  email!: string | null;
  @ApiProperty() active!: boolean;
}

export class CreateVendorDto {
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsEmail({}, { message: '信箱格式錯誤' })
  email?: string | null;
}

export class UpdateVendorDto extends PartialType(CreateVendorDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}

export class VendorAccountDto {
  @ApiProperty() userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
}

// ───────────── 書單 ─────────────

export class BookDto {
  @ApiProperty() id!: string;
  @ApiProperty() teamId!: string;
  @ApiProperty({ example: '北部國中數學' }) teamName!: string;
  @ApiProperty({ example: '2027F' }) term!: string;
  @ApiProperty({ example: 2, description: '年級 1–3' }) grade!: number;
  @ApiProperty({ example: '國二數學講義（上）' }) title!: string;
  @ApiProperty() vendorId!: string;
  @ApiProperty() vendorName!: string;
  @ApiProperty({ type: Number, nullable: true, description: '單價（元）' }) unitPrice!:
    number | null;
  @ApiProperty({ type: String, nullable: true }) coverUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) handoutUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty() active!: boolean;
}

export class CreateBookDto {
  @ApiProperty({ example: '2027F' }) @Matches(TERM, { message: TERM_MESSAGE }) term!: string;
  @ApiProperty({ minimum: 1, maximum: 3 }) @IsInt() @Min(1) @Max(3) grade!: number;
  @ApiProperty() @IsString() @IsNotEmpty() @MaxLength(100) title!: string;
  @ApiProperty() @IsUUID() vendorId!: string;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  unitPrice?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({}, { message: '封面網址格式錯誤' })
  coverUrl?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({}, { message: '講義網址格式錯誤' })
  handoutUrl?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class UpdateBookDto {
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3) grade?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @MaxLength(100) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() vendorId?: string;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  unitPrice?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({}, { message: '封面網址格式錯誤' })
  coverUrl?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({}, { message: '講義網址格式錯誤' })
  handoutUrl?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}

export class BookListQueryDto {
  @ApiPropertyOptional({ example: '2027F' })
  @IsOptional()
  @Matches(TERM, { message: TERM_MESSAGE })
  term?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3) grade?: number;
}

export class CopyBooksQueryDto {
  @ApiProperty({ example: '2027S' }) @Matches(TERM, { message: TERM_MESSAGE }) from!: string;
  @ApiProperty({ example: '2027F' }) @Matches(TERM, { message: TERM_MESSAGE }) to!: string;
}

// ───────────── 叫書 ─────────────

export class BookOrderLineDto {
  @ApiProperty() bookId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() grade!: number;
  @ApiProperty() term!: string;
  @ApiProperty() quantity!: number;
}

export class BookOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ example: '台北總校' }) branchName!: string;
  @ApiProperty() vendorId!: string;
  @ApiProperty() vendorName!: string;
  @ApiProperty({ enum: BookOrderKind, enumName: 'BookOrderKind' }) kind!: BookOrderKind;
  @ApiProperty({ enum: BookOrderStatus, enumName: 'BookOrderStatus' }) status!: BookOrderStatus;
  @ApiProperty() requestedById!: string;
  @ApiProperty() requestedByName!: string;
  @ApiProperty({ type: String, nullable: true }) teacherName!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '廠商填的預計送出日' })
  expectedDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) deliveredOn!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: [BookOrderLineDto] }) lines!: BookOrderLineDto[];
  @ApiProperty({ description: '總本數' }) totalQuantity!: number;
}

export class CreateBookOrderLineDto {
  @ApiProperty() @IsUUID() bookId!: string;
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) @Max(100000) quantity!: number;
}

export class CreateBookOrderDto {
  @ApiProperty({ enum: BookOrderKind, enumName: 'BookOrderKind' })
  @IsEnum(BookOrderKind)
  kind!: BookOrderKind;
  @ApiProperty({ type: [CreateBookOrderLineDto] })
  @IsArray()
  @ArrayMinSize(1, { message: '至少要叫一本書' })
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreateBookOrderLineDto)
  lines!: CreateBookOrderLineDto[];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class BookOrderListQueryDto {
  @ApiPropertyOptional({ enum: BookOrderStatus, enumName: 'BookOrderStatus' })
  @IsOptional()
  @IsEnum(BookOrderStatus)
  status?: BookOrderStatus;
}

export class ConfirmBookOrderDto {
  @ApiProperty({ example: '2027-08-20', description: '預計送出日' })
  @IsTaipeiDate()
  expectedDate!: string;
}

export class DeliverBookOrderDto {
  @ApiProperty({ example: '2027-08-22', description: '送達日' })
  @IsTaipeiDate()
  deliveredOn!: string;
}

// ───────────── 書庫 ─────────────

export class BookStockDto {
  @ApiProperty() bookId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() term!: string;
  @ApiProperty() grade!: number;
  @ApiProperty() teamName!: string;
  @ApiProperty() vendorName!: string;
  @ApiProperty({ description: '上一期結轉' }) carried!: number;
  @ApiProperty({ description: '進書' }) received!: number;
  @ApiProperty({ description: '補書' }) restocked!: number;
  @ApiProperty({ description: '發書（扣除退回）' }) issued!: number;
  @ApiProperty({ description: '剩餘' }) remaining!: number;
  @ApiProperty({ description: '在途（已叫書未送達）' }) onOrder!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastSettledAt!: string | null;
}

export class BookMovementDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: BookMovementKind, enumName: 'BookMovementKind' })
  kind!: BookMovementKind;
  @ApiProperty() quantity!: number;
  @ApiProperty() occurredOn!: string;
  @ApiProperty({ type: String, nullable: true }) orderId!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true }) createdByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) settlementId!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class IssueBooksDto {
  @ApiProperty({ description: '發出本數；負數表示學生退回' })
  @IsInt()
  @NotEquals(0, { message: '數量不可為 0' })
  @Min(-100000)
  @Max(100000)
  quantity!: number;
  @ApiProperty({ example: '2027-09-01' }) @IsTaipeiDate() occurredOn!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
}

export class BookSettlementDto {
  @ApiProperty() id!: string;
  @ApiProperty() bookId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() settledByName!: string;
  @ApiProperty({ type: String, format: 'date-time' }) settledAt!: string;
  @ApiProperty() carried!: number;
  @ApiProperty() received!: number;
  @ApiProperty() restocked!: number;
  @ApiProperty() issued!: number;
  @ApiProperty() remaining!: number;
}

export class BookInventoryQueryDto {
  @ApiPropertyOptional({ example: '2027F' })
  @IsOptional()
  @Matches(TERM, { message: TERM_MESSAGE })
  term?: string;
}

// ───────────── 統計 ─────────────

export class BookStatsRowDto {
  @ApiProperty() branchId!: string;
  @ApiProperty() branchName!: string;
  @ApiProperty() bookId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() grade!: number;
  @ApiProperty() teamName!: string;
  @ApiProperty({ description: '已送達的叫書本數' }) initial!: number;
  @ApiProperty({ description: '已送達的補書本數' }) restock!: number;
  @ApiProperty({ description: '發書本數（扣除退回）' }) issued!: number;
}

export class TeamBookStatsRowDto {
  @ApiProperty({ type: String, nullable: true }) teacherId!: string | null;
  @ApiProperty({ description: '講師姓名；分校人員叫書顯示「分校」' }) teacherName!: string;
  @ApiProperty() bookId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() grade!: number;
  @ApiProperty({ description: '叫書本數（不含已取消）' }) initial!: number;
  @ApiProperty({ description: '補書本數（不含已取消）' }) restock!: number;
}

export class BookStatsQueryDto {
  @ApiProperty({ example: '2027F' }) @Matches(TERM, { message: TERM_MESSAGE }) term!: string;
}
