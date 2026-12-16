import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';
import { IsTaipeiDate } from '../../common/http/validators';

export class AuditLogQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '資料表名稱，例如 students、invoices', example: 'students' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entity?: string;

  @ApiPropertyOptional({ description: '資料 ID（需同時指定 entity 才有意義）' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @ApiPropertyOptional({ description: '動作，例如 create、update、void', example: 'update' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  action?: string;

  @ApiPropertyOptional({ description: '操作者的使用者 ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: '起始日期（台北日期，含當天）', example: '2027-03-01' })
  @IsOptional()
  @IsTaipeiDate()
  from?: string;

  @ApiPropertyOptional({ description: '結束日期（台北日期，含當天）', example: '2027-03-31' })
  @IsOptional()
  @IsTaipeiDate()
  to?: string;
}

export class HqAuditLogQueryDto extends AuditLogQueryDto {
  @ApiPropertyOptional({ description: '只看某個分校；省略表示全部（含不屬於分校的紀錄）' })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class AuditLogDto {
  @ApiProperty({ description: '流水號（字串）', example: '1024' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) userId!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '操作者姓名' }) userName!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) branchId!: string | null;
  @ApiProperty({ example: 'update' }) action!: string;
  @ApiProperty({ example: 'students' }) entity!: string;
  @ApiProperty() entityId!: string;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: '修改前的資料',
  })
  before!: unknown;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: '修改後的資料',
  })
  after!: unknown;
  @ApiProperty({ type: String, nullable: true }) ip!: string | null;
  @ApiProperty({ example: '2027-03-02T11:00:00.000Z' }) createdAt!: string;
}
