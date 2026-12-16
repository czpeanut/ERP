import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  BranchScoped,
  CurrentBranch,
  CurrentUser,
  HqOnly,
} from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  ChangeMyPasswordDto,
  CreateBranchUserDto,
  CreateUserDto,
  RoleAssignmentDto,
  SetPasswordDto,
  UpdateUserDto,
  UserDto,
  UserListQueryDto,
} from './users.dto';
import { UsersService } from './users.service';

/** 總部：帳號與所有分校的角色。 */
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @HqOnly()
  @ApiPageResponse(UserDto)
  list(@Query() query: UserListQueryDto): Promise<Page<UserDto>> {
    return this.users.list(query);
  }

  @Get(':id')
  @HqOnly()
  @ApiOkResponse({ type: UserDto })
  get(@Param('id') id: string): Promise<UserDto> {
    return this.users.get(id);
  }

  @Post()
  @HqOnly()
  @ApiCreatedResponse({ type: UserDto })
  create(@Body() dto: CreateUserDto): Promise<UserDto> {
    return this.users.create(dto);
  }

  /** 修改姓名、email，或停用／啟用。停用時該帳號所有 Session 立即失效。 */
  @Patch(':id')
  @HqOnly()
  @ApiOkResponse({ type: UserDto })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.users.update(actor.id, id, dto);
  }

  /** 重設密碼：解除登入鎖定，該帳號所有 Session 失效。 */
  @Post(':id/password')
  @HqOnly()
  @HttpCode(204)
  @ApiNoContentResponse()
  setPassword(@Param('id') id: string, @Body() dto: SetPasswordDto): Promise<void> {
    return this.users.setPassword(id, dto.password);
  }

  /** 指派角色：HQ_ADMIN 不指定分校，其他角色必須指定分校。 */
  @Post(':id/roles')
  @HqOnly()
  @ApiCreatedResponse({ type: UserDto })
  assignRole(@Param('id') id: string, @Body() dto: RoleAssignmentDto): Promise<UserDto> {
    return this.users.assignRole(id, dto);
  }

  @Delete(':id/roles/:roleId')
  @HqOnly()
  @ApiOkResponse({ type: UserDto })
  removeRole(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Param('roleId') roleId: string,
  ): Promise<UserDto> {
    return this.users.removeRole(actor.id, id, roleId);
  }
}

/**
 * 分校主任：管理目前分校的行政與老師帳號。只能指派 STAFF、TEACHER，
 * 回應中的 roles 只含目前分校的角色。
 */
@ApiTags('users')
@Controller('branch-users')
export class BranchUsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @BranchScoped('BRANCH_MANAGER')
  @ApiPageResponse(UserDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: UserListQueryDto,
  ): Promise<Page<UserDto>> {
    return this.users.list(query, branchId);
  }

  /** 新增帳號並指派目前分校的 STAFF 或 TEACHER。 */
  @Post()
  @BranchScoped('BRANCH_MANAGER')
  @ApiCreatedResponse({ type: UserDto })
  create(@CurrentBranch() branchId: string, @Body() dto: CreateBranchUserDto): Promise<UserDto> {
    return this.users.createBranchUser(branchId, dto);
  }

  /** 指派目前分校的 STAFF 或 TEACHER 給既有帳號（例如其他分校的老師也來本分校上課）。 */
  @Put(':userId/roles/:role')
  @BranchScoped('BRANCH_MANAGER')
  @ApiOkResponse({ type: UserDto })
  assignRole(
    @CurrentBranch() branchId: string,
    @Param('userId') userId: string,
    @Param('role') role: string,
  ): Promise<UserDto> {
    return this.users.assignBranchRole(branchId, userId, role);
  }

  @Delete(':userId/roles/:role')
  @BranchScoped('BRANCH_MANAGER')
  @ApiOkResponse({ type: UserDto })
  removeRole(
    @CurrentBranch() branchId: string,
    @Param('userId') userId: string,
    @Param('role') role: string,
  ): Promise<UserDto> {
    return this.users.removeBranchRole(branchId, userId, role);
  }

  /** 重設密碼：只限所有角色都是本分校行政或老師的帳號。 */
  @Post(':userId/password')
  @BranchScoped('BRANCH_MANAGER')
  @HttpCode(204)
  @ApiNoContentResponse()
  setPassword(
    @CurrentBranch() branchId: string,
    @Param('userId') userId: string,
    @Body() dto: SetPasswordDto,
  ): Promise<void> {
    return this.users.setBranchUserPassword(branchId, userId, dto.password);
  }
}

/** 使用者本人。 */
@ApiTags('users')
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  /** 修改自己的密碼。成功後所有 Session（含目前這個）失效，需要重新登入。 */
  @Post('password')
  @Authenticated()
  @HttpCode(204)
  @ApiNoContentResponse()
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangeMyPasswordDto): Promise<void> {
    return this.users.changeOwnPassword(user.id, dto.currentPassword, dto.newPassword);
  }
}
