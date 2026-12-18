import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ErrorCode } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from './access.decorators';
import { AuthenticationService } from './authentication.service';

export class DemoUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: [String], description: '角色（含分校代碼），例如 BRANCH_MANAGER@TPE-01' })
  roles!: string[];
}

/**
 * 開發／試用環境的一鍵登入清單。只在 DEV_AUTH=true 且非 production 時回應，否則 404。
 * 前端登入頁用它列出可模擬的帳號，搭配 x-dev-user-id 標頭登入。
 */
@ApiTags('dev')
@Controller('dev')
export class DevLoginController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('demo-users')
  @Public()
  @ApiOkResponse({ type: [DemoUserDto] })
  async demoUsers(): Promise<DemoUserDto[]> {
    if (!AuthenticationService.devAuthEnabled()) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: '找不到資源' });
    }
    const users = await this.prisma.user.findMany({
      where: { active: true },
      include: {
        roles: { include: { branch: { select: { code: true } } } },
        ledTeams: { select: { name: true } },
      },
      // 最早建立的帳號（種子資料）排在前面；測試資料庫可能有大量測試帳號，只取前 30 個
      orderBy: { createdAt: 'asc' },
      take: 30,
    });
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roles: [
        // 團隊負責人改列出帶隊名的版本，避免同一角色出現兩次
        ...u.roles
          .filter((r) => !(r.role === 'TEAM_LEADER' && u.ledTeams.length > 0))
          .map((r) => (r.branch ? `${r.role}@${r.branch.code}` : r.role)),
        ...u.ledTeams.map((t) => `TEAM_LEADER@${t.name}`),
        ...(u.vendorId ? ['VENDOR'] : []),
      ],
    }));
  }
}
