import { Injectable } from '@nestjs/common';
import type { BookOrderStatus, Prisma } from '@erp/db';
import { isHqAdmin, rolesInBranch, type AuthUser } from '../common/auth/auth-user';
import { NotificationsService } from '../common/notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  BookOrderDto,
  ConfirmBookOrderDto,
  CreateBookOrderDto,
  DeliverBookOrderDto,
} from './books.dto';
import { conflict, dateOnly, formatDate, notFound, unprocessable } from './errors';

const orderInclude = {
  branch: { select: { name: true } },
  vendor: { select: { name: true } },
  requestedBy: { select: { name: true } },
  teacher: { select: { name: true } },
  lines: {
    include: { book: { select: { title: true, grade: true, term: true } } },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.BookOrderInclude;
type OrderRow = Prisma.BookOrderGetPayload<{ include: typeof orderInclude }>;

const KIND_LABEL = { INITIAL: '叫書', RESTOCK: '補書' } as const;

/** 叫書、補書，以及廠商確認與送達。 */
@Injectable()
export class BookOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ───────────── 分校 ─────────────

  /** 建立叫書單：依廠商拆成多張單，各自通知廠商。 */
  async create(branchId: string, user: AuthUser, dto: CreateBookOrderDto): Promise<BookOrderDto[]> {
    const ids = dto.lines.map((l) => l.bookId);
    if (new Set(ids).size !== ids.length) throw unprocessable('同一本書請合併成一行');
    const books = await this.prisma.book.findMany({
      where: { id: { in: ids }, active: true },
      select: { id: true, vendorId: true, vendor: { select: { active: true } } },
    });
    if (books.length !== ids.length) throw unprocessable('有書不存在或已停用');
    if (books.some((b) => !b.vendor.active)) throw unprocessable('有書的廠商已停用');
    const vendorOf = new Map(books.map((b) => [b.id, b.vendorId]));
    const byVendor = new Map<string, typeof dto.lines>();
    for (const line of dto.lines) {
      const v = vendorOf.get(line.bookId)!;
      byVendor.set(v, [...(byVendor.get(v) ?? []), line]);
    }
    const teacher = this.isTeacherOnly(user, branchId)
      ? await this.prisma.teacher.findUnique({ where: { userId: user.id }, select: { id: true } })
      : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const out: OrderRow[] = [];
      for (const [vendorId, lines] of byVendor) {
        const order = await tx.bookOrder.create({
          data: {
            branchId,
            vendorId,
            kind: dto.kind,
            requestedById: user.id,
            teacherId: teacher?.id ?? null,
            note: dto.note ?? null,
            lines: { create: lines.map((l) => ({ bookId: l.bookId, quantity: l.quantity })) },
          },
          include: orderInclude,
        });
        out.push(order);
        await this.notifyVendor(tx, order);
      }
      return out;
    });
    return created.map(toOrderDto);
  }

  async listForBranch(
    branchId: string,
    user: AuthUser,
    status?: BookOrderStatus,
  ): Promise<BookOrderDto[]> {
    const rows = await this.prisma.bookOrder.findMany({
      where: {
        branchId,
        status,
        ...(this.isTeacherOnly(user, branchId) ? { requestedById: user.id } : {}),
      },
      include: orderInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return rows.map(toOrderDto);
  }

  async getForBranch(branchId: string, user: AuthUser, id: string): Promise<BookOrderDto> {
    const order = await this.prisma.bookOrder.findFirst({
      where: { id, branchId },
      include: orderInclude,
    });
    if (!order) throw notFound('找不到這張叫書單');
    if (this.isTeacherOnly(user, branchId) && order.requestedById !== user.id) {
      throw notFound('找不到這張叫書單');
    }
    return toOrderDto(order);
  }

  /** 取消：只有廠商尚未確認的單可以取消；講師只能取消自己的單。 */
  async cancel(branchId: string, user: AuthUser, id: string): Promise<BookOrderDto> {
    const order = await this.getForBranch(branchId, user, id);
    if (order.status !== 'ORDERED') throw conflict('廠商已確認的叫書單不能取消，請直接聯絡廠商');
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.bookOrder.updateMany({
        where: { id, status: 'ORDERED' },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (n.count === 0) throw conflict('叫書單狀態已變更，請重新整理');
      const row = await tx.bookOrder.findUniqueOrThrow({ where: { id }, include: orderInclude });
      await this.notifications.notify(tx, {
        userIds: await this.vendorUserIds(tx, row.vendorId),
        kind: 'book_order.cancelled',
        title: `${row.branch.name}取消了${KIND_LABEL[row.kind]}單`,
        body: orderSummary(row),
        link: `/vendor/orders/${row.id}`,
        email: true,
        extraEmails: await this.vendorEmails(tx, row.vendorId),
      });
      return toOrderDto(row);
    });
  }

  // ───────────── 廠商 ─────────────

  async listForVendor(vendorId: string, status?: BookOrderStatus): Promise<BookOrderDto[]> {
    const rows = await this.prisma.bookOrder.findMany({
      where: { vendorId, status },
      include: orderInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });
    return rows.map(toOrderDto);
  }

  async getForVendor(vendorId: string, id: string): Promise<BookOrderDto> {
    const row = await this.prisma.bookOrder.findFirst({
      where: { id, vendorId },
      include: orderInclude,
    });
    if (!row) throw notFound('找不到這張叫書單');
    return toOrderDto(row);
  }

  /** 廠商確認並填預計送出日 → 製作中。 */
  async confirm(vendorId: string, id: string, dto: ConfirmBookOrderDto): Promise<BookOrderDto> {
    await this.getForVendor(vendorId, id);
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.bookOrder.updateMany({
        where: { id, vendorId, status: 'ORDERED' },
        data: {
          status: 'IN_PRODUCTION',
          expectedDate: dateOnly(dto.expectedDate),
          confirmedAt: new Date(),
        },
      });
      if (n.count === 0) throw conflict('只有「已叫書」的單可以確認');
      const row = await tx.bookOrder.findUniqueOrThrow({ where: { id }, include: orderInclude });
      await this.notifyBranch(tx, row, {
        kind: 'book_order.confirmed',
        title: `${row.vendor.name}已確認${KIND_LABEL[row.kind]}單`,
        body: `預計 ${dto.expectedDate} 送出。\n${orderSummary(row)}`,
      });
      return toOrderDto(row);
    });
  }

  /** 廠商標記送達 → 分校書庫自動記錄進書或補書。 */
  async deliver(vendorId: string, id: string, dto: DeliverBookOrderDto): Promise<BookOrderDto> {
    await this.getForVendor(vendorId, id);
    return this.prisma.$transaction(async (tx) => {
      const n = await tx.bookOrder.updateMany({
        where: { id, vendorId, status: 'IN_PRODUCTION' },
        data: {
          status: 'DELIVERED',
          deliveredOn: dateOnly(dto.deliveredOn),
          deliveredAt: new Date(),
        },
      });
      if (n.count === 0) throw conflict('只有「製作中」的單可以標記送達');
      const row = await tx.bookOrder.findUniqueOrThrow({ where: { id }, include: orderInclude });
      for (const line of row.lines) {
        await tx.bookMovement.create({
          data: {
            branchId: row.branchId,
            bookId: line.bookId,
            kind: row.kind === 'INITIAL' ? 'RECEIVED' : 'RESTOCKED',
            quantity: line.quantity,
            occurredOn: dateOnly(dto.deliveredOn),
            orderId: row.id,
          },
        });
      }
      await this.notifyBranch(tx, row, {
        kind: 'book_order.delivered',
        title: `${row.vendor.name}的${KIND_LABEL[row.kind]}已送達`,
        body: `送達日 ${dto.deliveredOn}，已記入分校書庫。\n${orderSummary(row)}`,
      });
      return toOrderDto(row);
    });
  }

  // ───────────── 內部 ─────────────

  private isTeacherOnly(user: AuthUser, branchId: string): boolean {
    if (isHqAdmin(user)) return false;
    const roles = rolesInBranch(user, branchId);
    return !roles.includes('BRANCH_MANAGER') && !roles.includes('STAFF');
  }

  private async vendorUserIds(tx: Prisma.TransactionClient, vendorId: string): Promise<string[]> {
    const users = await tx.user.findMany({
      where: { vendorId, active: true },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  private async vendorEmails(tx: Prisma.TransactionClient, vendorId: string): Promise<string[]> {
    const v = await tx.vendor.findUnique({ where: { id: vendorId }, select: { email: true } });
    return v?.email ? [v.email] : [];
  }

  private async notifyVendor(tx: Prisma.TransactionClient, order: OrderRow): Promise<void> {
    await this.notifications.notify(tx, {
      userIds: await this.vendorUserIds(tx, order.vendorId),
      kind: 'book_order.created',
      title: `${order.branch.name}的${KIND_LABEL[order.kind]}單`,
      body: orderSummary(order),
      link: `/vendor/orders/${order.id}`,
      email: true,
      extraEmails: await this.vendorEmails(tx, order.vendorId),
    });
  }

  /** 通知叫書的人與分校的班主任、行政。 */
  private async notifyBranch(
    tx: Prisma.TransactionClient,
    order: OrderRow,
    msg: { kind: string; title: string; body: string },
  ): Promise<void> {
    const staff = await tx.userBranchRole.findMany({
      where: { branchId: order.branchId, role: { in: ['BRANCH_MANAGER', 'STAFF'] } },
      select: { userId: true },
    });
    await this.notifications.notify(tx, {
      userIds: [order.requestedById, ...staff.map((s) => s.userId)],
      ...msg,
      link: `/book-orders/${order.id}`,
      email: true,
    });
  }
}

function orderSummary(o: OrderRow): string {
  const lines = o.lines.map(
    (l) => `・${l.book.title}（${l.book.term} ${l.book.grade} 年級）× ${l.quantity}`,
  );
  return [
    `分校：${o.branch.name}`,
    `叫書人：${o.requestedBy.name}`,
    ...lines,
    o.note ? `備註：${o.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function toOrderDto(o: OrderRow): BookOrderDto {
  return {
    id: o.id,
    branchId: o.branchId,
    branchName: o.branch.name,
    vendorId: o.vendorId,
    vendorName: o.vendor.name,
    kind: o.kind,
    status: o.status,
    requestedById: o.requestedById,
    requestedByName: o.requestedBy.name,
    teacherName: o.teacher?.name ?? null,
    note: o.note,
    expectedDate: o.expectedDate ? formatDate(o.expectedDate) : null,
    deliveredOn: o.deliveredOn ? formatDate(o.deliveredOn) : null,
    createdAt: o.createdAt.toISOString(),
    lines: o.lines.map((l) => ({
      bookId: l.bookId,
      title: l.book.title,
      grade: l.book.grade,
      term: l.book.term,
      quantity: l.quantity,
    })),
    totalQuantity: o.lines.reduce((s, l) => s + l.quantity, 0),
  };
}
