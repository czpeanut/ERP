import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import type { ErpRequest } from '../../common/auth/access.decorators';
import {
  AuthenticationService,
  type SessionAuthenticator,
} from '../../common/auth/authentication.service';
import { readCookie, SESSION_COOKIE } from '../../common/auth/cookies';
import { PrismaService } from '../../prisma/prisma.service';

/** Session 絕對有效期：登入後 7 天一定要重新登入。 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** 閒置逾時：超過 12 小時沒有任何請求就失效。 */
export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000;
/** lastSeenAt 最多每 5 分鐘更新一次，避免每個請求都寫資料庫。 */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * 資料庫 Session（user_sessions）。cookie 只存隨機 token，資料庫只存 SHA-256(token)。
 * 實作 SessionAuthenticator 接入 AuthenticationService，權限守衛不用改。
 */
@Injectable()
export class SessionsService implements SessionAuthenticator, OnApplicationBootstrap {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationService,
  ) {}

  /**
   * 在 bootstrap 階段註冊。若已有其他實作（例如測試以假的 SessionAuthenticator 取代），
   * 保留既有的並記錄警告，不覆蓋。
   */
  onApplicationBootstrap() {
    try {
      this.auth.registerSessionAuthenticator(this);
    } catch {
      this.logger.warn('已有其他 SessionAuthenticator，正式登入的 Session 驗證不會啟用');
    }
  }

  /** 建立 Session，回傳要放進 cookie 的 token（只在這裡出現一次）。 */
  async create(
    userId: string,
    meta: { ip: string | null; userAgent: string | null },
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await tx.userSession.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
      },
    });
    return { token, expiresAt };
  }

  async authenticate(req: ErpRequest): Promise<string | null> {
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return null;
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, expiresAt: true, lastSeenAt: true, revokedAt: true },
    });
    const now = Date.now();
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= now ||
      session.lastSeenAt.getTime() + SESSION_IDLE_MS <= now
    ) {
      return null;
    }
    if (session.lastSeenAt.getTime() + TOUCH_INTERVAL_MS <= now) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now) },
      });
    }
    return session.userId;
  }

  /** 登出：撤銷這個 token 的 Session。回傳被撤銷的 Session 所屬使用者（沒有則為 null）。 */
  async revokeToken(token: string): Promise<string | null> {
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, revokedAt: true },
    });
    if (!session || session.revokedAt) return null;
    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    return session.userId;
  }

  /** 撤銷使用者所有 Session（帳號停用、改密碼時使用）。 */
  async revokeAllForUser(
    userId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const { count } = await tx.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return count;
  }
}
