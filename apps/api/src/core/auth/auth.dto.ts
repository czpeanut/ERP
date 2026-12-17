import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@erp/shared';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'manager.tpe@example.com' })
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @ApiProperty({ example: 'correct horse battery staple' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  password!: string;
}

export class MeRoleDto {
  @ApiProperty({ type: String, nullable: true, description: 'HQ_ADMIN 為 null（所有分校）' })
  branchId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '台北總校' }) branchName!: string | null;
  @ApiProperty({ enum: Role, enumName: 'Role' }) role!: Role;
}

export class MeDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '台北主任' }) name!: string;
  @ApiProperty({ example: 'manager.tpe@example.com' }) email!: string;
  @ApiProperty({ type: [MeRoleDto] }) roles!: MeRoleDto[];
}
