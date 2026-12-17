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
   * 班級在 `at` 之後（含）第一堂尚未開始、未取消的課堂序號（seq）；全部上完或沒有課堂時回傳 null。
   * 補課堂（isMakeup）沿用原堂次，不列入。報名插班時用來當 startSessionSeq 的預設值。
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
        status: { not: 'CANCELLED' },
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
