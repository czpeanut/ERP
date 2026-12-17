import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { Role } from '@erp/shared';
import { ErrorCode } from '@erp/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { runWithAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../shared/not-found';
import type { MeDto } from './auth.dto';
import { burnPasswordCheck, verifyPassword } from './password';
import { SessionsService } from './sessions.service';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MS = 15 * 60 * 1000;

const INVALID = '帳號或密碼錯誤';

export interface LoginMeta {
  ip: string | null;
  userAgent: string | null;
}

/** 帳號密碼登入。連續失敗 5 次鎖定 15 分鐘；停用的帳號無法登入。 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  async login(
    email: string,
    password: string,
    meta: LoginMeta,
  ): Promise<{ token: string; expiresAt: Date; userId: string }> {
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' } },
      select: { id: true, active: true, passwordHash: true, lockedUntil: true },
    });
    // 帳號不存在、停用或沒設密碼：一樣回「帳號或密碼錯誤」，不透露帳號是否存在。
    if (!user || !user.active || !user.passwordHash) {
      await burnPasswordCheck(password);
      throw unauthorized(INVALID);
    }
    // 登入前稽核紀錄還沒有使用者，明確帶入
    const audit = (action: string, after?: unknown) =>
      runWithAuditContext({ userId: user.id, branchId: null, ip: meta.ip }, () =>
        this.audit.record({ action, entity: 'users', entityId: user.id, after }),
      );

    const now = Date.now();
    if (user.lockedUntil && user.lockedUntil.getTime() > now) {
      throw locked(user.lockedUntil);
    }

    if (!(await verifyPassword(user.passwordHash, password))) {
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (updated.failedLoginCount >= MAX_FAILED_LOGINS) {
        const lockedUntil = new Date(now + LOCK_MS);
        await this.prisma.user.update({
          where: { id: user.id },
          data: { failedLoginCount: 0, lockedUntil },
        });
        await audit('lock', { lockedUntil });
        throw locked(lockedUntil);
      }
      await audit('login-failed', { failedLoginCount: updated.failedLoginCount });
      throw unauthorized(INVALID);
    }

    const session = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      return this.sessions.create(user.id, meta, tx);
    });
    await audit('login');
    return { ...session, userId: user.id };
  }

  async logout(token: string | null, ip: string | null): Promise<void> {
    if (!token) return;
    const userId = await this.sessions.revokeToken(token);
    if (userId) {
      await runWithAuditContext({ userId, branchId: null, ip }, () =>
        this.audit.record({ action: 'logout', entity: 'users', entityId: userId }),
      );
    }
  }

  async me(userId: string): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: {
          include: { branch: { select: { name: true } } },
          orderBy: [{ branchId: 'asc' }, { role: 'asc' }],
        },
      },
    });
    if (!user) throw notFound('找不到使用者');
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roles: user.roles.map((r) => ({
        branchId: r.branchId,
        branchName: r.branch?.name ?? null,
        role: r.role as Role,
      })),
    };
  }
}

function unauthorized(message: string) {
  return new UnauthorizedException({ code: ErrorCode.UNAUTHENTICATED, message });
}

function locked(until: Date) {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  return new UnauthorizedException({
    code: ErrorCode.UNAUTHENTICATED,
    message: `登入失敗次數過多，帳號已暫時鎖定，請於 ${minutes} 分鐘後再試`,
    details: { lockedUntil: until.toISOString() },
  });
}
