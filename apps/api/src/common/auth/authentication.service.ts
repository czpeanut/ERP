import { Injectable } from '@nestjs/common';
import type { Role } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from './auth-user';
import type { ErpRequest } from './access.decorators';

export const DEV_USER_HEADER = 'x-dev-user-id';

/**
 * 辨識目前使用者。
 *
 * Phase 0 只有「開發用標頭」：DEV_AUTH=true 且非 production 時，以 x-dev-user-id 指定使用者。
 * 正式登入（帳密／Session）由 A3 在 Phase 1 實作，替換 resolveUser 的內容即可，
 * 權限守衛與各模組不需要修改。
 */
@Injectable()
export class AuthenticationService {
  constructor(private readonly prisma: PrismaService) {}

  static devAuthEnabled(): boolean {
    return process.env.DEV_AUTH === 'true' && process.env.NODE_ENV !== 'production';
  }

  async resolveUser(req: ErpRequest): Promise<AuthUser | null> {
    if (!AuthenticationService.devAuthEnabled()) return null;
    const raw = req.headers[DEV_USER_HEADER];
    const userId = Array.isArray(raw) ? raw[0] : raw;
    if (!userId) return null;
    return this.loadUser(userId);
  }

  async loadUser(userId: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, active: true },
      include: { roles: true },
    });
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      roles: user.roles.map((r) => ({ branchId: r.branchId, role: r.role as Role })),
    };
  }
}
