import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BRANCH_HEADER, TEAM_HEADER, VENDOR_HEADER } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ACCESS_KEY, type AccessRule, type ErpRequest } from './access.decorators';
import { isHqAdmin, rolesInBranch } from './auth-user';
import { AuthenticationService } from './authentication.service';

/**
 * 全域守衛：依 handler 宣告的存取規則做登入與分校權限檢查。
 * 分校範圍的檢查只在這裡實作一次，各模組不要自行判斷使用者能否進入某分校。
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthenticationService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    // 未宣告存取規則：一律拒絕（啟動檢查也會擋下，這是第二道防線）。
    if (!rule) throw new ForbiddenException('此 API 未宣告存取規則');
    if (rule.kind === 'public') return true;

    const req = ctx.switchToHttp().getRequest<ErpRequest>();
    const user = await this.auth.resolveUser(req);
    if (!user) throw new UnauthorizedException('請先登入');
    req.user = user;

    if (rule.kind === 'authenticated') return true;
    if (rule.kind === 'hq') {
      if (!isHqAdmin(user)) throw new ForbiddenException('僅限總部管理者');
      return true;
    }

    if (rule.kind === 'team') {
      const rawTeam = req.headers[TEAM_HEADER];
      const teamId = Array.isArray(rawTeam) ? rawTeam[0] : rawTeam;
      if (!teamId) throw new ForbiddenException(`缺少 ${TEAM_HEADER} 標頭`);
      const team = await this.prisma.team.findFirst({
        where: { id: teamId, active: true },
        select: { leaderId: true },
      });
      if (!team) throw new ForbiddenException('團隊不存在或已停用');
      if (!isHqAdmin(user) && team.leaderId !== user.id) {
        throw new ForbiddenException('只有團隊負責人可以操作這個團隊');
      }
      req.teamId = teamId;
      return true;
    }

    if (rule.kind === 'vendor') {
      const own = await this.prisma.user.findUnique({
        where: { id: user.id },
        select: { vendorId: true },
      });
      let vendorId = own?.vendorId ?? undefined;
      if (!vendorId && isHqAdmin(user)) {
        const rawVendor = req.headers[VENDOR_HEADER];
        vendorId = Array.isArray(rawVendor) ? rawVendor[0] : rawVendor;
      }
      if (!vendorId) throw new ForbiddenException('只有廠商帳號可以使用廠商入口');
      const vendor = await this.prisma.vendor.findFirst({
        where: { id: vendorId, active: true },
        select: { id: true },
      });
      if (!vendor) throw new ForbiddenException('廠商不存在或已停用');
      req.vendorId = vendorId;
      return true;
    }

    const raw = req.headers[BRANCH_HEADER];
    const branchId = Array.isArray(raw) ? raw[0] : raw;
    if (!branchId) throw new ForbiddenException(`缺少 ${BRANCH_HEADER} 標頭`);

    if (!isHqAdmin(user)) {
      const roles = rolesInBranch(user, branchId);
      if (roles.length === 0) throw new ForbiddenException('沒有此分校的權限');
      if (rule.roles.length > 0 && !roles.some((r) => rule.roles.includes(r))) {
        throw new ForbiddenException('此分校的角色不足以執行這個操作');
      }
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, active: true },
      select: { id: true },
    });
    if (!branch) throw new ForbiddenException('分校不存在或已停用');

    req.branchId = branchId;
    return true;
  }
}
