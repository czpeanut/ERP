import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQueryDto } from '../../common/http/pagination';

export class ClassroomDto {
  @ApiProperty() id!: string;
  @ApiProperty() branchId!: string;
  @ApiProperty({ example: 'A101' }) name!: string;
  @ApiProperty({ example: 20, description: '容納人數' }) capacity!: number;
  @ApiProperty() active!: boolean;
}

export class CreateClassroomDto {
  @ApiProperty({ example: 'A101', description: '分校內唯一' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiProperty({ example: 20 })
  @IsInt()
  @Min(1)
  @Max(1000)
  capacity!: number;
}

export class UpdateClassroomDto extends PartialType(CreateClassroomDto) {
  @ApiPropertyOptional({ description: '停用後不能再排課' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class ClassroomListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依名稱搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;

  @ApiPropertyOptional({ description: '只列出啟用中的教室（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}
