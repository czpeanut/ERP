import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { SchoolLevel } from '@erp/shared';

// ───────────── 品牌 ─────────────

export class BrandDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '逸學' }) name!: string;
  @ApiProperty() active!: boolean;
}

export class CreateBrandDto {
  @ApiProperty({ example: '逸學' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  name!: string;
}

export class UpdateBrandDto extends PartialType(CreateBrandDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

// ───────────── 區域與縣市區 ─────────────

export class AreaDto {
  @ApiProperty() id!: string;
  @ApiProperty() regionId!: string;
  @ApiProperty({ example: '台中' }) name!: string;
  @ApiProperty() sortOrder!: number;
}

export class RegionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '中部' }) name!: string;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ type: [AreaDto], description: '所屬縣市區，依 sortOrder 排序' }) areas!: AreaDto[];
}

export class CreateRegionDto {
  @ApiProperty({ example: '中部' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  name!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateRegionDto extends PartialType(CreateRegionDto) {}

export class CreateAreaDto {
  @ApiProperty()
  @IsUUID()
  regionId!: string;

  @ApiProperty({ example: '台中' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  name!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateAreaDto extends PartialType(CreateAreaDto) {}

// ───────────── 團隊 ─────────────

export class TeamLeaderDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
}

export class TeamSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() regionId!: string;
  @ApiProperty({ example: '中部' }) regionName!: string;
  @ApiProperty({ enum: SchoolLevel, enumName: 'SchoolLevel' }) schoolLevel!: SchoolLevel;
  @ApiProperty({ example: '數學' }) subject!: string;
  @ApiProperty({ example: '中部國中數學' }) name!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty({ type: TeamLeaderDto, nullable: true }) leader!: TeamLeaderDto | null;
  @ApiProperty() active!: boolean;
  @ApiProperty({ description: '成員人數（含兼任）' }) memberCount!: number;
}

export class TeamMemberDto {
  @ApiProperty() teacherId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true, description: '藝名' }) stageName!: string | null;
  @ApiProperty({ type: String, nullable: true }) subject!: string | null;
  @ApiProperty({ description: '是否為主要團隊；false 表示兼任' }) isPrimary!: boolean;
  @ApiProperty() active!: boolean;
}

export class TeamDto extends TeamSummaryDto {
  @ApiProperty({ type: [TeamMemberDto] }) members!: TeamMemberDto[];
}

export class TeamListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  regionId?: string;

  @ApiPropertyOptional({ enum: SchoolLevel, enumName: 'SchoolLevel' })
  @IsOptional()
  @IsEnum(SchoolLevel)
  schoolLevel?: SchoolLevel;

  @ApiPropertyOptional({ description: '只列出啟用中的團隊（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}

export class CreateTeamDto {
  @ApiProperty()
  @IsUUID()
  regionId!: string;

  @ApiProperty({ enum: SchoolLevel, enumName: 'SchoolLevel' })
  @IsEnum(SchoolLevel)
  schoolLevel!: SchoolLevel;

  @ApiProperty({ example: '數學' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  subject!: string;

  @ApiPropertyOptional({ example: '中部國中數學', description: '省略時用「區域＋學制＋學科」' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '團隊負責人的使用者 ID；設定時自動加上 TEAM_LEADER 角色',
  })
  @IsOptional()
  @IsUUID()
  leaderId?: string | null;
}

export class UpdateTeamDto extends PartialType(CreateTeamDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class SetTeamMemberDto {
  @ApiPropertyOptional({
    default: true,
    description: '是否為主要團隊。設為主要團隊時，老師原本的主要團隊會改成兼任',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
