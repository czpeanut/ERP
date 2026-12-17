import { Injectable, Module } from '@nestjs/common';
import type { Prisma } from '@erp/db';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * 給其他模組使用的課堂查詢（唯讀）。只依賴 PrismaService，
 * 讓 CoreModule 可以 import 而不會和 SchedulingModule 形成循環相依。
 */
@Injectable()
export class SessionQueriesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 班級在 `at` 之後（含）第一堂尚未上的課的序號（seq）；全部上完或沒有課堂時回傳 null。
   * 報名插班時用來當 startSessionSeq 的預設值。
   *
   * 「尚未上」以原本排定的時間判斷：
   * - 原定時間在 `at` 之後、但已取消的課堂**算**尚未上：取消後會補課（沿用原堂次），
   *   插班生從這堂開始上，補課那天一起上，按期總堂數不變。
   * - 原定時間在 `at` 之前、已取消且還沒補課的課堂**不算**：startSessionSeq 是「從第幾堂起都上」的門檻，
   *   無法表示「補上第 2 堂、再從第 10 堂起上」，所以插班生不上、也不計費這堂補課。
   * - 補課堂（isMakeup）沿用原堂次，不另外列入。
   */
  async nextUnheldSessionSeq(
    branchId: string,
    classId: string,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<number | null> {
    const next = await (tx ?? this.prisma).session.findFirst({
      where: {
        branchId,
        classId,
        isMakeup: false,
        startsAt: { gte: at },
      },
      orderBy: [{ startsAt: 'asc' }, { seq: 'asc' }],
      select: { seq: true },
    });
    return next?.seq ?? null;
  }
}

/** 只提供 SessionQueriesService 的模組；CoreModule 與 SchedulingModule 都可以 import。 */
@Module({
  providers: [SessionQueriesService],
  exports: [SessionQueriesService],
})
export class SessionQueriesModule {}
