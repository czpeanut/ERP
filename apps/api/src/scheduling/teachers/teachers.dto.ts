import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';

export class TeacherTeamDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '中部國中數學' }) name!: string;
  @ApiProperty({ description: 'false 表示兼任' }) isPrimary!: boolean;
}

export class TeacherDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '王老師' }) name!: string;
  @ApiProperty({ type: String, nullable: true, description: '藝名' }) stageName!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '數學' }) subject!: string | null;
  @ApiProperty({ type: [String], description: '可上課的縣市區 ID' }) areaIds!: string[];
  @ApiProperty({ type: [TeacherTeamDto], description: '所屬團隊，主要團隊在前' })
  teams!: TeacherTeamDto[];
  @ApiProperty({ type: String, nullable: true, example: '0912-000-001' }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true, description: '關聯的登入帳號（可選）' })
  userId!: string | null;
  @ApiProperty() active!: boolean;
}

export class TeacherListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依姓名或電話搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '只列出這個團隊的成員（含兼任）' })
  @IsOptional()
  @IsUUID()
  teamId?: string;

  @ApiPropertyOptional({ description: '只列出可在這個縣市區上課的老師' })
  @IsOptional()
  @IsUUID()
  areaId?: string;

  @ApiPropertyOptional({ description: '只列出在職的老師（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}

export class CreateTeacherDto {
  @ApiProperty({ example: '王老師' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({ example: '0912-000-001' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ description: '藝名' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  stageName?: string;

  @ApiPropertyOptional({ example: '數學' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  subject?: string;

  @ApiPropertyOptional({ type: [String], description: '可上課的縣市區 ID' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  areaIds?: string[];

  @ApiPropertyOptional({ description: '關聯的登入帳號 ID（老師要自己維護時段時才需要）' })
  @IsOptional()
  @IsUUID()
  userId?: string;
}

export class UpdateTeacherDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 清除' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '藝名；傳 null 清除' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  stageName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 清除' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  subject?: string | null;

  @ApiPropertyOptional({ type: [String], description: '可上課的縣市區 ID（整組取代）' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  areaIds?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, description: '傳 null 解除關聯' })
  @ValidateIf((_, v) => v !== null)
  @IsOptional()
  @IsUUID()
  userId?: string | null;

  @ApiPropertyOptional({ description: '離職時設為 false（老師資料不刪除，已排的課堂仍會引用）' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
