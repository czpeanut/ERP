import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  BranchScoped,
  CurrentBranch,
  CurrentUser,
  HqOnly,
} from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  BranchDto,
  BranchListQueryDto,
  BranchSettingDto,
  BranchSummaryDto,
  CreateBranchDto,
  CurrentBranchDto,
  UpdateBranchDto,
  UpdateBranchSettingDto,
} from './branches.dto';
import { BranchesService } from './branches.service';

/**
 * 分校相關的 API。也是 @Authenticated、@HqOnly 與 @BranchScoped 用法的範例：
 * 分校層級的查詢一律用 @CurrentBranch() 取得的 ID 過濾。
 *
 * 注意路由順序：`branches/current` 必須宣告在 `branches/:id` 之前。
 */
@ApiTags('branches')
@Controller()
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  /** 分校列表（總部）。也是分頁列表 API 的範例，見 docs/api-conventions.md。 */
  @Get('branches')
  @HqOnly()
  @ApiPageResponse(BranchSummaryDto)
  list(@Query() query: BranchListQueryDto): Promise<Page<BranchSummaryDto>> {
    return this.branches.list(query);
  }

  /** 目前使用者可以進入的分校（前端用來做分校切換）。 */
  @Get('me/branches')
  @Authenticated()
  @ApiOkResponse({ type: [BranchSummaryDto] })
  myBranches(@CurrentUser() user: AuthUser): Promise<BranchSummaryDto[]> {
    const branchIds = user.roles.flatMap((r) => (r.branchId ? [r.branchId] : []));
    return this.branches.mine(isHqAdmin(user) ? null : branchIds);
  }

  @Get('branches/current')
  @BranchScoped()
  @ApiOkResponse({ type: CurrentBranchDto })
  current(@CurrentBranch() branchId: string): Promise<CurrentBranchDto> {
    return this.branches.current(branchId);
  }

  /** 修改目前分校的設定（分校主任；總部管理者帶 x-branch-id 也可）。 */
  @Patch('branches/current/setting')
  @BranchScoped('BRANCH_MANAGER')
  @ApiOkResponse({ type: BranchSettingDto })
  updateSetting(
    @CurrentBranch() branchId: string,
    @Body() dto: UpdateBranchSettingDto,
  ): Promise<BranchSettingDto> {
    return this.branches.updateSetting(branchId, dto);
  }

  @Post('branches')
  @HqOnly()
  @ApiCreatedResponse({ type: BranchDto })
  create(@Body() dto: CreateBranchDto): Promise<BranchDto> {
    return this.branches.create(dto);
  }

  @Get('branches/:id')
  @HqOnly()
  @ApiOkResponse({ type: BranchDto })
  get(@Param('id') id: string): Promise<BranchDto> {
    return this.branches.get(id);
  }

  /** 修改分校資料（代碼不可修改）。可用 active=true 重新啟用。 */
  @Patch('branches/:id')
  @HqOnly()
  @ApiOkResponse({ type: BranchDto })
  update(@Param('id') id: string, @Body() dto: UpdateBranchDto): Promise<BranchDto> {
    return this.branches.update(id, dto);
  }

  /** 停用分校（不實際刪除）。停用後無法再被選為操作分校。 */
  @Delete('branches/:id')
  @HqOnly()
  @ApiOkResponse({ type: BranchDto })
  remove(@Param('id') id: string): Promise<BranchDto> {
    return this.branches.deactivate(id);
  }
}
