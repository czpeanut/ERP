import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import type { ErpRequest } from '../../common/auth/access.decorators';

/** 稽核日誌自動帶入的請求資訊。 */
export interface AuditContext {
  userId: string | null;
  branchId: string | null;
  ip: string | null;
}

const storage = new AsyncLocalStorage<AuditContext>();

/** 目前請求的稽核資訊；不在 HTTP 請求中（例如 seed、排程）時為 undefined。 */
export function currentAuditContext(): AuditContext | undefined {
  return storage.getStore();
}

/** 在指定的稽核資訊下執行（給排程、測試等非 HTTP 情境使用）。 */
export function runWithAuditContext<T>(ctx: AuditContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/**
 * 全域 interceptor：把目前使用者、分校、IP 放進 AsyncLocalStorage，
 * 讓 AuditService 不需要從 controller 一路傳參數就能取得。
 * Interceptor 在守衛之後執行，所以 request.user / request.branchId 已經由 AccessGuard 驗證過。
 */
@Injectable()
export class AuditContextInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<ErpRequest & { ip?: string }>();
    const audit: AuditContext = {
      userId: req.user?.id ?? null,
      branchId: req.branchId ?? null,
      ip: req.ip ?? null,
    };
    // handler 在 subscribe 時才執行，所以要在 storage.run 裡 subscribe。
    return new Observable((subscriber) =>
      storage.run(audit, () => next.handle().subscribe(subscriber)),
    );
  }
}
