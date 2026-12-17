import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InvoiceStatus, type Prisma } from '@erp/db';
import { ErrorCode, sumTwd, toTaipeiDateString } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { StudentsService } from '../../core/students.service';
import { InvoicesService } from '../invoices/invoices.service';
import { ReceiptsService } from '../receipts/receipts.service';
import { fromDbDate, toDbDate } from '../shared/dates';
import { conflict, notFound } from '../shared/errors';
import type {
  CreatePaymentDto,
  PaymentDto,
  PaymentReceiptDto,
  PaymentListQueryDto,
  ReversePaymentDto,
} from './payments.dto';

const withRelations = {
  allocations: {
    include: { invoice: { select: { number: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
  reversedBy: { select: { id: true } },
  receipts: { orderBy: [{ issuedAt: 'asc' }, { seq: 'asc' }] },
} satisfies Prisma.PaymentInclude;
type PaymentWithRelations = Prisma.PaymentGetPayload<{ include: typeof withRelations }>;

/**
 * 收款與沖帳。收款、沖帳明細只新增不修改（trigger 強制）。
 *
 * - 一筆收款可沖多張帳單；沖帳合計不可超過收款金額，剩下的是預收款。
 * - 每張帳單的沖帳不可超過未付餘額；已作廢的帳單不可沖帳。
 * - 收款後依沖帳重新推導帳單狀態（OPEN → PARTIALLY_PAID → PAID）。
 * - 沖正：新增一筆負數收款（`reversalOfId` 指向原收款）與對應的負數沖帳，帳單狀態隨之回復。
 * - 同一張帳單的收款、沖正、作廢以 `SELECT … FOR UPDATE` 依序處理。
 * - 已日結的營業日不可新增收款（trigger 強制，全域 filter 轉成 409 `DAY_CLOSED`）。
 * - 收款在同一個交易內開立收據；沖正時有效收據在同一個交易內作廢（沖正本身不開收據）。
 * - 收據作廢後可補開（`ReceiptsService.reissue`），每筆收款最多一張有效收據（資料庫 partial unique index）。
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoicesService,
    private readonly receipts: ReceiptsService,
    private readonly students: StudentsService,
    private readonly audit: AuditService,
  ) {}

  async list(branchId: string, query: PaymentListQueryDto): Promise<Page<PaymentDto>> {
    const businessDate = {
      ...(query.businessDateFrom ? { gte: toDbDate(query.businessDateFrom) } : {}),
      ...(query.businessDateTo ? { lte: toDbDate(query.businessDateTo) } : {}),
    };
    const where: Prisma.PaymentWhereInput = {
      branchId,
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.method ? { method: query.method } : {}),
      ...(query.invoiceId ? { allocations: { some: { invoiceId: query.invoiceId } } } : {}),
      ...(query.businessDateFrom || query.businessDateTo ? { businessDate } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        include: withRelations,
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.payment.count({ where }),
    ]);
    return toPage(rows.map(toDto), total, query);
  }

  async get(branchId: string, id: string): Promise<PaymentDto> {
    return toDto(await this.find(this.prisma, branchId, id));
  }

  create(branchId: string, userId: string, dto: CreatePaymentDto): Promise<PaymentDto> {
    const today = toTaipeiDateString(new Date());
    const businessDate = dto.businessDate ?? today;
    assertNotFuture(businessDate, today);
    assertAllocations(dto);

    return this.prisma.$transaction(async (tx) => {
      const invoiceIds = dto.allocations.map((a) => a.invoiceId);
      await this.invoices.lock(tx, branchId, invoiceIds);
      const invoices = await tx.invoice.findMany({ where: { id: { in: invoiceIds } } });
      const byId = new Map(invoices.map((i) => [i.id, i]));

      for (const a of dto.allocations) {
        const invoice = byId.get(a.invoiceId)!;
        if (invoice.status === InvoiceStatus.VOID) {
          throw conflict(`帳單 ${invoice.number} 已作廢，不能沖帳`, { invoiceId: invoice.id });
        }
        const { balanceAmount } = await this.invoices.balance(tx, invoice);
        if (a.amount > balanceAmount) {
          throw unprocessable(
            `帳單 ${invoice.number} 未付餘額為 ${balanceAmount} 元，沖帳金額不可超過`,
            { invoiceId: invoice.id, balanceAmount, amount: a.amount },
          );
        }
      }

      const studentId = await this.resolveStudent(tx, dto, invoices);
      const payment = await tx.payment.create({
        data: {
          branchId,
          studentId,
          guardianId: dto.guardianId ?? null,
          method: dto.method,
          amount: dto.amount,
          businessDate: toDbDate(businessDate),
          receivedById: userId,
          note: dto.note ?? null,
          allocations: {
            create: dto.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount })),
          },
        },
      });
      for (const id of new Set(invoiceIds)) await this.invoices.refreshStatus(tx, id);
      await this.receipts.issue(tx, branchId, payment.id);

      const result = toDto(await this.find(tx, branchId, payment.id));
      await this.audit.record(
        { action: 'create', entity: 'payments', entityId: payment.id, after: result },
        tx,
      );
      return result;
    });
  }

  /** 沖正：新增負數收款與負數沖帳，帳單狀態回復。一筆收款只能沖正一次，沖正本身不能再沖正。 */
  reverse(
    branchId: string,
    userId: string,
    id: string,
    dto: ReversePaymentDto,
  ): Promise<PaymentDto> {
    const today = toTaipeiDateString(new Date());
    const businessDate = dto.businessDate ?? today;
    assertNotFuture(businessDate, today);

    return this.prisma.$transaction(async (tx) => {
      const original = await this.find(tx, branchId, id);
      const invoiceIds = original.allocations.map((a) => a.invoiceId);
      await this.invoices.lock(tx, branchId, invoiceIds);
      // 同一筆收款的沖正依序處理（第二個請求等第一個交易結束後會看到 reversedBy）
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${id} FOR UPDATE`;

      if (original.reversalOfId) {
        throw conflict('這筆已經是沖正紀錄，不能再沖正', { paymentId: id });
      }
      const already = await tx.payment.findUnique({
        where: { reversalOfId: id },
        select: { id: true },
      });
      if (already) {
        throw conflict('這筆收款已經沖正過了', { paymentId: id, reversedById: already.id });
      }

      const reversal = await tx.payment.create({
        data: {
          branchId,
          studentId: original.studentId,
          guardianId: original.guardianId,
          method: original.method,
          amount: -original.amount,
          businessDate: toDbDate(businessDate),
          receivedById: userId,
          note: dto.reason,
          reversalOfId: original.id,
          allocations: {
            create: original.allocations.map((a) => ({
              invoiceId: a.invoiceId,
              amount: -a.amount,
            })),
          },
        },
      });
      for (const invoiceId of new Set(invoiceIds)) await this.invoices.refreshStatus(tx, invoiceId);
      // 沖正不開收據；原收款的收據自動作廢
      await this.receipts.voidForPayment(tx, original.id, `收款沖正：${dto.reason}`);

      const result = toDto(await this.find(tx, branchId, reversal.id));
      await this.audit.record(
        {
          action: 'reverse',
          entity: 'payments',
          entityId: original.id,
          after: { reversalId: reversal.id, reason: dto.reason, amount: reversal.amount },
        },
        tx,
      );
      await this.audit.record(
        { action: 'create', entity: 'payments', entityId: reversal.id, after: result },
        tx,
      );
      return result;
    });
  }

  // ───────────── 內部 ─────────────

  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<PaymentWithRelations> {
    const payment = await db.payment.findFirst({ where: { id, branchId }, include: withRelations });
    if (!payment) throw notFound('找不到這筆收款');
    return payment;
  }

  /**
   * 付款學生：有指定就用（確認存在）；沒指定時，若沖帳的帳單都屬於同一位學生則帶入。
   * 學生、家長都沒有、也無法從帳單推得時，拒絕（預收款必須知道是誰的）。
   */
  private async resolveStudent(
    tx: Prisma.TransactionClient,
    dto: CreatePaymentDto,
    invoices: { studentId: string }[],
  ): Promise<string | null> {
    if (dto.studentId) {
      await this.students.findById(dto.studentId, tx);
      return dto.studentId;
    }
    const owners = new Set(invoices.map((i) => i.studentId));
    if (owners.size === 1) return [...owners][0]!;
    if (owners.size === 0 && !dto.guardianId) {
      throw unprocessable('請指定付款的學生或家長', {});
    }
    return null;
  }
}

function assertNotFuture(businessDate: string, today: string) {
  if (businessDate > today) {
    throw unprocessable('營業日不能晚於今天', { businessDate, today });
  }
}

function assertAllocations(dto: CreatePaymentDto) {
  const ids = dto.allocations.map((a) => a.invoiceId);
  if (new Set(ids).size !== ids.length) {
    throw new BadRequestException({
      code: ErrorCode.VALIDATION_FAILED,
      message: '同一張帳單只能出現一次',
    });
  }
  const allocated = sumTwd(dto.allocations.map((a) => a.amount));
  if (allocated > dto.amount) {
    throw unprocessable(`沖帳合計 ${allocated} 元，超過收款金額 ${dto.amount} 元`, {
      allocatedAmount: allocated,
      amount: dto.amount,
    });
  }
}

function unprocessable(message: string, details: Record<string, unknown>) {
  return new UnprocessableEntityException({
    code: ErrorCode.CONSTRAINT_VIOLATION,
    message,
    details,
  });
}

function toDto(p: PaymentWithRelations): PaymentDto {
  const allocated = sumTwd(p.allocations.map((a) => a.amount));
  const activeReceipt = p.receipts.find((r) => r.voidedAt === null);
  return {
    id: p.id,
    branchId: p.branchId,
    studentId: p.studentId,
    guardianId: p.guardianId,
    method: p.method,
    amount: p.amount,
    businessDate: fromDbDate(p.businessDate),
    receivedAt: p.receivedAt.toISOString(),
    receivedById: p.receivedById,
    note: p.note,
    reversalOfId: p.reversalOfId,
    reversedById: p.reversedBy?.id ?? null,
    allocations: p.allocations.map((a) => ({
      invoiceId: a.invoiceId,
      invoiceNumber: a.invoice.number,
      amount: a.amount,
    })),
    unallocatedAmount: p.amount - allocated,
    receipt: activeReceipt ? toReceiptSummary(activeReceipt) : null,
    receipts: p.receipts.map(toReceiptSummary),
  };
}

function toReceiptSummary(r: PaymentWithRelations['receipts'][number]): PaymentReceiptDto {
  return {
    id: r.id,
    number: r.number,
    issuedAt: r.issuedAt.toISOString(),
    voidedAt: r.voidedAt?.toISOString() ?? null,
    voidReason: r.voidReason,
  };
}
