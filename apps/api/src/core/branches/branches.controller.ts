import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  Authenticated,
  BranchScoped,
  CurrentBranch,
  CurrentUser,
} from '../../common/auth/access.decorators';
import { type AuthUser, isHqAdmin } from '../../common/auth/auth-user';
import { PrismaService } from '../../prisma/prisma.service';

export class BranchSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'TPE-01' }) code!: string;
  @ApiProperty({ example: '台北總校' }) name!: string;
  @ApiProperty({ example: '臺北市' }) county!: string;
}

export class CurrentBranchDto extends BranchSummaryDto {
  @ApiProperty({ example: 30, description: '老師跨分校上課的交通緩衝分鐘數' })
  travelBufferMinutes!: number;
}

/**
 * 分校相關的 API。也是 @Authenticated 與 @BranchScoped 用法的範例：
 * 分校層級的查詢一律用 @CurrentBranch() 取得的 ID 過濾。
 */
@ApiTags('branches')
@Controller()
export class BranchesController {
  constructor(private readonly prisma: PrismaService) {}

  /** 目前使用者可以進入的分校（前端用來做分校切換）。 */
  @Get('me/branches')
  @Authenticated()
  @ApiOkResponse({ type: [BranchSummaryDto] })
  async myBranches(@CurrentUser() user: AuthUser): Promise<BranchSummaryDto[]> {
    const branchIds = user.roles.flatMap((r) => (r.branchId ? [r.branchId] : []));
    return this.prisma.branch.findMany({
      where: { active: true, ...(isHqAdmin(user) ? {} : { id: { in: branchIds } }) },
      select: { id: true, code: true, name: true, county: true },
      orderBy: { code: 'asc' },
    });
  }

  @Get('branches/current')
  @BranchScoped()
  @ApiOkResponse({ type: CurrentBranchDto })
  async current(@CurrentBranch() branchId: string): Promise<CurrentBranchDto> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      include: { setting: true },
    });
    if (!branch) throw new NotFoundException();
    return {
      id: branch.id,
      code: branch.code,
      name: branch.name,
      county: branch.county,
      travelBufferMinutes: branch.setting?.travelBufferMinutes ?? 30,
    };
  }
}
