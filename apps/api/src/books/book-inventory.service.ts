import { Injectable } from '@nestjs/common';
import type { BookMovementKind, Prisma } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';
import type { AuthUser } from '../common/auth/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import type { BookMovementDto, BookSettlementDto, BookStockDto, IssueBooksDto } from './books.dto';
import { conflict, dateOnly, formatDate, notFound, unprocessable } from './errors';

interface Totals {
  carried: number;
  received: number;
  restocked: number;
  issued: number;
  remaining: number;
}

function totalsOf(rows: { kind: BookMovementKind; quantity: number }[]): Totals {
  const t: Totals = { carried: 0, received: 0, restocked: 0, issued: 0, remaining: 0 };
  for (const r of rows) {
    if (r.kind === 'CARRIED_FORWARD') t.carried += r.quantity;
    else if (r.kind === 'RECEIVED') t.received += r.quantity;
    else if (r.kind === 'RESTOCKED') t.restocked += r.quantity;
    else t.issued += r.quantity;
  }
  t.remaining = t.carried + t.received + t.restocked - t.issued;
  return t;
}

/**
 * 分校書庫：進書、補書由叫書單送達時自動記錄；發書由分校輸入；
 * 「入庫並記錄」把目前這一期的紀錄結清，剩餘數量結轉為下一期的期初。
 */
@Injectable()
export class BookInventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(branchId: string, term?: string): Promise<BookStockDto[]> {
    const bookWhere: Prisma.BookWhereInput = term ? { term } : {};
    const [movements, pending, settlements] = await Promise.all([
      this.prisma.bookMovement.findMany({
        where: { branchId, settlementId: null, book: bookWhere },
        select: { bookId: true, kind: true, quantity: true },
      }),
      this.prisma.bookOrderLine.findMany({
        where: {
          order: { branchId, status: { in: ['ORDERED', 'IN_PRODUCTION'] } },
          book: bookWhere,
        },
        select: { bookId: true, quantity: true },
      }),
      this.prisma.bookSettlement.groupBy({
        by: ['bookId'],
        where: { branchId, book: bookWhere },
        _max: { settledAt: true },
      }),
    ]);
    const bookIds = new Set([
      ...movements.map((m) => m.bookId),
      ...pending.map((p) => p.bookId),
      ...settlements.map((s) => s.bookId),
    ]);
    const books = await this.prisma.book.findMany({
      where: { id: { in: [...bookIds] } },
      include: { team: { select: { name: true } }, vendor: { select: { name: true } } },
      orderBy: [{ term: 'desc' }, { grade: 'asc' }, { title: 'asc' }],
    });
    return books.map((b) => {
      const t = totalsOf(movements.filter((m) => m.bookId === b.id));
      return {
        bookId: b.id,
        title: b.title,
        term: b.term,
        grade: b.grade,
        teamName: b.team.name,
        vendorName: b.vendor.name,
        ...t,
        onOrder: pending.filter((p) => p.bookId === b.id).reduce((s, p) => s + p.quantity, 0),
        lastSettledAt:
          settlements.find((s) => s.bookId === b.id)?._max.settledAt?.toISOString() ?? null,
      };
    });
  }

  async movements(branchId: string, bookId: string): Promise<BookMovementDto[]> {
    const rows = await this.prisma.bookMovement.findMany({
      where: { branchId, bookId },
      include: { createdBy: { select: { name: true } } },
      orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return rows.map((m) => ({
      id: m.id,
      kind: m.kind,
      quantity: m.quantity,
      occurredOn: formatDate(m.occurredOn),
      orderId: m.orderId,
      note: m.note,
      createdByName: m.createdBy?.name ?? null,
      settlementId: m.settlementId,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  /** 發書（正數）或學生退回（負數）。剩餘不可小於 0，退回不可多於已發出。 */
  async issue(
    branchId: string,
    user: AuthUser,
    bookId: string,
    dto: IssueBooksDto,
  ): Promise<BookStockDto> {
    await this.assertBook(bookId);
    await this.prisma.$transaction(async (tx) => {
      await lock(tx, branchId, bookId);
      const t = totalsOf(await this.unsettled(tx, branchId, bookId));
      if (dto.quantity > t.remaining) {
        throw unprocessable(`庫存不足：目前剩餘 ${t.remaining} 本`);
      }
      if (t.issued + dto.quantity < 0) {
        throw unprocessable(`退回數量不可多於已發出的 ${t.issued} 本`);
      }
      await tx.bookMovement.create({
        data: {
          branchId,
          bookId,
          kind: 'ISSUED',
          quantity: dto.quantity,
          occurredOn: dateOnly(dto.occurredOn),
          note: dto.note ?? null,
          createdById: user.id,
        },
      });
    });
    return this.stockOf(branchId, bookId);
  }

  /** 入庫並記錄：結清目前這一期，剩餘數量結轉為下一期的期初。紀錄保留在系統中。 */
  async settle(branchId: string, user: AuthUser, bookId: string): Promise<BookSettlementDto> {
    await this.assertBook(bookId);
    const id = await this.prisma.$transaction(async (tx) => {
      await lock(tx, branchId, bookId);
      const rows = await this.unsettled(tx, branchId, bookId);
      if (rows.length === 0) throw conflict('這本書目前沒有需要結清的紀錄');
      const t = totalsOf(rows);
      const settlement = await tx.bookSettlement.create({
        data: { branchId, bookId, settledById: user.id, ...t },
      });
      await tx.bookMovement.updateMany({
        where: { branchId, bookId, settlementId: null },
        data: { settlementId: settlement.id },
      });
      if (t.remaining > 0) {
        await tx.bookMovement.create({
          data: {
            branchId,
            bookId,
            kind: 'CARRIED_FORWARD',
            quantity: t.remaining,
            occurredOn: dateOnly(toTaipeiDateString(new Date())),
            note: '入庫結清後結轉',
            createdById: user.id,
          },
        });
      }
      return settlement.id;
    });
    return (await this.settlements(branchId, { id }))[0]!;
  }

  async settlements(
    branchId: string,
    where: { id?: string; bookId?: string; term?: string } = {},
  ): Promise<BookSettlementDto[]> {
    const rows = await this.prisma.bookSettlement.findMany({
      where: {
        branchId,
        id: where.id,
        bookId: where.bookId,
        ...(where.term ? { book: { term: where.term } } : {}),
      },
      include: { book: { select: { title: true } }, settledBy: { select: { name: true } } },
      orderBy: { settledAt: 'desc' },
      take: 500,
    });
    return rows.map((s) => ({
      id: s.id,
      bookId: s.bookId,
      title: s.book.title,
      settledByName: s.settledBy.name,
      settledAt: s.settledAt.toISOString(),
      carried: s.carried,
      received: s.received,
      restocked: s.restocked,
      issued: s.issued,
      remaining: s.remaining,
    }));
  }

  private async stockOf(branchId: string, bookId: string): Promise<BookStockDto> {
    const all = await this.summary(branchId);
    return all.find((s) => s.bookId === bookId)!;
  }

  private unsettled(tx: Prisma.TransactionClient, branchId: string, bookId: string) {
    return tx.bookMovement.findMany({
      where: { branchId, bookId, settlementId: null },
      select: { kind: true, quantity: true },
    });
  }

  private async assertBook(bookId: string): Promise<void> {
    const b = await this.prisma.book.findUnique({ where: { id: bookId }, select: { id: true } });
    if (!b) throw notFound('找不到這本書');
  }
}

/** 同一分校、同一本書的書庫異動依序處理，避免同時發書造成負庫存。 */
async function lock(tx: Prisma.TransactionClient, branchId: string, bookId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`books:${branchId}:${bookId}`}))`;
}
