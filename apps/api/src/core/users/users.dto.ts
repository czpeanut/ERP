import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Role } from '@erp/shared';
import { PageQueryDto } from '../../common/http/pagination';
import { MIN_PASSWORD_LENGTH } from '../auth/password';

/** 分校主任可以指派的角色。 */
export const BRANCH_ASSIGNABLE_ROLES = [Role.STAFF, Role.TEACHER] as const;
export type BranchAssignableRole = (typeof BRANCH_ASSIGNABLE_ROLES)[number];

const PasswordField = () => (target: object, key: string) => {
  ApiProperty({ minLength: MIN_PASSWORD_LENGTH, maxLength: 200 })(target, key);
  IsString()(target, key);
  MinLength(MIN_PASSWORD_LENGTH, { message: `密碼至少 ${MIN_PASSWORD_LENGTH} 個字元` })(
    target,
    key,
  );
  MaxLength(200)(target, key);
};

export class UserRoleDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true, description: 'HQ_ADMIN 為 null（所有分校）' })
  branchId!: string | null;
  @ApiProperty({ type: String, nullable: true }) branchName!: string | null;
  @ApiProperty({ enum: Role, enumName: 'Role' }) role!: Role;
}

export class UserDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'staff.tpe@example.com' }) email!: string;
  @ApiProperty({ example: '王小美' }) name!: string;
  @ApiProperty() active!: boolean;
  @ApiProperty({ description: '是否已設定密碼' }) hasPassword!: boolean;
  @ApiProperty({ type: String, nullable: true, description: '登入失敗鎖定到此時間' })
  lockedUntil!: string | null;
  @ApiProperty({ type: [UserRoleDto] }) roles!: UserRoleDto[];
}

export class RoleAssignmentDto {
  @ApiPropertyOptional({
    description:
      '分校 ID；HQ_ADMIN、TEAM_LEADER、VENDOR 必須省略，其他角色必須指定（區主任每間負責的分校各指派一次）',
  })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiProperty({ enum: Role, enumName: 'Role' })
  @IsEnum(Role)
  role!: Role;
}

export class CreateUserDto {
  @ApiProperty({ example: 'staff.tpe@example.com' })
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @ApiProperty({ example: '王小美' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({ description: '初始密碼；省略時之後再設定' })
  @IsOptional()
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH, { message: `密碼至少 ${MIN_PASSWORD_LENGTH} 個字元` })
  @MaxLength(200)
  password?: string;

  @ApiPropertyOptional({ type: [RoleAssignmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RoleAssignmentDto)
  roles?: RoleAssignmentDto[];
}

export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ description: '停用後無法登入，已登入的 Session 立即失效' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class SetPasswordDto {
  @PasswordField()
  password!: string;
}

export class ChangeMyPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  currentPassword!: string;

  @PasswordField()
  newPassword!: string;
}

export class UserListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: '依姓名或 email 搜尋' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: '只列出啟用中的帳號（預設 true）' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  active?: boolean = true;
}

export class CreateBranchUserDto {
  @ApiProperty({ example: 'staff.tpe@example.com' })
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @ApiProperty({ example: '王小美' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name!: string;

  @PasswordField()
  password!: string;

  @ApiProperty({ enum: BRANCH_ASSIGNABLE_ROLES, description: '分校主任只能指派 STAFF 或 TEACHER' })
  @IsIn(BRANCH_ASSIGNABLE_ROLES)
  role!: BranchAssignableRole;
}
