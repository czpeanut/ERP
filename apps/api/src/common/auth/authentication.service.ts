import { Injectable } from '@nestjs/common';
import type { Role } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from './auth-user';
import type { ErpRequest } from './access.decorators';

export const DEV_USER_HEADER = 'x-dev-user-id';

/**
 * 由請求辨識登入的使用者（例如讀 Session cookie），回傳使用者 ID；未登入回傳 null。
 * 實作放在 core/auth（A3），於 onModuleInit 呼叫 `AuthenticationService.registerSessionAuthenticator`。
 * 回傳的使用者若已停用，AuthenticationService 仍會視為未登入。
 */
export interface SessionAuthenticator {
  authenticate(req: ErpRequest): Promise<string | null>;
}

/**
 * 辨識目前使用者，依序：
 * 1. 開發用標頭 x-dev-user-id（只在 DEV_AUTH=true 且非 production 時有效）
 * 2. 已註冊的 SessionAuthenticator（正式登入，A3 實作）
 *
 * 權限守衛與各模組只透過 resolveUser 取得使用者，不需要知道登入方式。
 */
@Injectable()
export class AuthenticationService {
  private sessionAuthenticator: SessionAuthenticator | null = null;

  constructor(private readonly prisma: PrismaService) {}

  static devAuthEnabled(): boolean {
    return process.env.DEV_AUTH === 'true' && process.env.NODE_ENV !== 'production';
  }

  /** 註冊正式登入的實作。只能註冊一次，避免兩個模組互相覆蓋。 */
  registerSessionAuthenticator(authenticator: SessionAuthenticator): void {
    if (this.sessionAuthenticator && this.sessionAuthenticator !== authenticator) {
      throw new Error('SessionAuthenticator 已註冊過，只能有一個登入實作');
    }
    this.sessionAuthenticator = authenticator;
  }

  async resolveUser(req: ErpRequest): Promise<AuthUser | null> {
    if (AuthenticationService.devAuthEnabled()) {
      const raw = req.headers[DEV_USER_HEADER];
      const devUserId = Array.isArray(raw) ? raw[0] : raw;
      if (devUserId) return this.loadUser(devUserId);
    }
    if (!this.sessionAuthenticator) return null;
    const userId = await this.sessionAuthenticator.authenticate(req);
    return userId ? this.loadUser(userId) : null;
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
