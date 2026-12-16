import { Injectable } from '@nestjs/common';
import { ApprovalStatus, InvoiceStatus, Prisma } from '@erp/db';
import { toTaipeiDateString } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { StudentsService } from '../../core/students.service';
import { addDays, fromDbDate, taipeiDayRange, toDbDate } from '../shared/dates';
import { conflict, notFound } from '../shared/errors';
import { computeBalance, type InvoiceBalance, type LineDraft, sumLines } from './invoice-calc';
import { nextInvoiceNumber } from './invoice-number';
import type {
  InvoiceDetailDto,
  InvoiceDto,
  InvoiceListQueryDto,
  InvoiceStudentDto,
  VoidInvoiceDto,
} from './invoices.dto';

/** 分校沒有設定時的繳費期限（與 schema.prisma 的 BranchSetting.invoiceDueDays 預設一致）。 */
export const DEFAULT_INVOICE_DUE_DAYS = 7;

export interface CreateInvoiceInput {
  branchId: string;
  studentId: string;
  enrollmentId: string | null;
  lines: LineDraft[];
  dueDays: number;
  createdById: string;
  /** 開立時間；預設為現在。 */
  issuedAt?: Date;
}

type InvoiceRow = Prisma.InvoiceGetPayload<object>;

/**
 * 帳單。明細只新增不修改（trigger 強制）；`totalAmount` 在開立時寫入，等於明細加總。
 * `status` 是由沖帳與調整單推導的快取（見 `computeBalance`），由 `refreshStatus` 更新。
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給帳務模組其他功能使用 ─────────────

  /** 開立帳單（含明細），必須在呼叫端的交易內執行。 */
  async create(tx: Prisma.TransactionClient, input: CreateInvoiceInput): Promise<InvoiceDetailDto> {
    const issuedAt = input.issuedAt ?? new Date();
    const issuedDate = toTaipeiDateString(issuedAt);
    const year = Number(issuedDate.slice(0, 4));
    const totalAmount = sumLines(input.lines);
    const number = await nextInvoiceNumber(tx, input.branchId, year);

    const invoice = await tx.invoice.create({
      data: {
        branchId: input.branchId,
        studentId: input.studentId,
        enrollmentId: input.enrollmentId,
        number,
        issuedAt,
        dueDate: toDbDate(addDays(issuedDate, input.dueDays)),
        // 應收為 0（例如全額折抵）視為已付清
        status: totalAmount <= 0 ? InvoiceStatus.PAID : InvoiceStatus.OPEN,
        totalAmount,
        createdById: input.createdById,
        lines: { create: input.lines },
      },
    });
    const detail = await this.detail(tx, invoice.branchId, invoice.id);
    await this.audit.record(
      {
        action: 'create',
        entity: 'invoices',
        entityId: invoice.id,
        branchId: input.branchId,
        userId: input.createdById,
        after: detail,
      },
      tx,
    );
    return detail;
  }

  /**
   * 鎖定帳單列（`SELECT … FOR UPDATE`），同一張帳單的收款、沖正、作廢依序處理。
   * 不存在或不屬於該分校時丟出 404。
   */
  async lock(tx: Prisma.TransactionClient, branchId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const unique = [...new Set(ids)].sort();
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM invoices
      WHERE id IN (${Prisma.join(unique)}) AND "branchId" = ${branchId}
      ORDER BY id
      FOR UPDATE`;
    if (rows.length !== unique.length) {
      const found = new Set(rows.map((r) => r.id));
      throw notFound('找不到這張帳單', { invoiceId: unique.find((id) => !found.has(id)) });
    }
  }

  /** 目前的應收、已收、餘額與推導出的狀態。 */
  async balance(tx: Prisma.TransactionClient, invoice: InvoiceRow): Promise<InvoiceBalance> {
    const [allocated, adjustments] = await Promise.all([
      tx.paymentAllocation.aggregate({ where: { invoiceId: invoice.id }, _sum: { amount: true } }),
      tx.adjustment.aggregate({
        where: { invoiceId: invoice.id, status: ApprovalStatus.APPROVED },
        _sum: { amount: true },
      }),
    ]);
    return computeBalance({
      status: invoice.status,
      totalAmount: invoice.totalAmount,
      approvedAdjustments: adjustments._sum.amount ?? 0,
      allocated: allocated._sum.amount ?? 0,
    });
  }

  /** 依沖帳與調整單重新推導狀態並寫回快取欄位。回傳新的狀態。 */
  async refreshStatus(tx: Prisma.TransactionClient, invoiceId: string): Promise<InvoiceBalance> {
    const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const b = await this.balance(tx, invoice);
    if (b.status !== invoice.status) {
      await tx.invoice.update({ where: { id: invoiceId }, data: { status: b.status } });
    }
    return b;
  }

  // ───────────── API ─────────────

  async list(branchId: string, query: InvoiceListQueryDto): Promise<Page<InvoiceDto>> {
    const issuedAt = taipeiDayRange(query.issuedFrom, query.issuedTo);
    const where: Prisma.InvoiceWhereInput = {
      branchId,
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(issuedAt.gte || issuedAt.lt ? { issuedAt } : {}),
      ...(query.q ? { number: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        orderBy: [{ issuedAt: 'desc' }, { number: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.invoice.count({ where }),
    ]);
    const [students, balances] = await Promise.all([
      this.studentsById(rows.map((r) => r.studentId)),
      this.balances(this.prisma, rows),
    ]);
    const items = rows.map((r) => toDto(r, balances.get(r.id)!, students.get(r.studentId)!));
    return toPage(items, total, query);
  }

  get(branchId: string, id: string): Promise<InvoiceDetailDto> {
    return this.detail(this.prisma, branchId, id);
  }

  /** 作廢：需填原因；已有收款（沖帳淨額不為 0）的帳單不可作廢。 */
  void(branchId: string, id: string, dto: VoidInvoiceDto): Promise<InvoiceDetailDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, branchId, [id]);
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id } });
      if (invoice.status === InvoiceStatus.VOID) {
        throw conflict('帳單已作廢', { invoiceId: id });
      }
      const b = await this.balance(tx, invoice);
      if (b.paidAmount !== 0) {
        throw conflict('帳單已有收款，不能作廢；請先沖正收款', {
          invoiceId: id,
          paidAmount: b.paidAmount,
        });
      }
      await tx.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.VOID, voidReason: dto.reason },
      });
      await this.audit.record(
        {
          action: 'void',
          entity: 'invoices',
          entityId: id,
          before: { status: invoice.status },
          after: { status: InvoiceStatus.VOID, voidReason: dto.reason },
        },
        tx,
      );
      return this.detail(tx, branchId, id);
    });
  }

  // ───────────── 內部 ─────────────

  private async detail(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<InvoiceDetailDto> {
    const invoice = await db.invoice.findFirst({
      where: { id, branchId },
      include: { lines: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
    });
    if (!invoice) throw notFound('找不到這張帳單');
    const student = await this.students.findById(invoice.studentId, db);
    return {
      ...toDto(invoice, await this.balance(db, invoice), student),
      lines: invoice.lines.map((l) => ({
        id: l.id,
        kind: l.kind,
        description: l.description,
        amount: l.amount,
      })),
    };
  }

  /** 一次計算多張帳單的餘額（列表用）。 */
  private async balances(
    db: Prisma.TransactionClient,
    invoices: InvoiceRow[],
  ): Promise<Map<string, InvoiceBalance>> {
    const ids = invoices.map((i) => i.id);
    if (ids.length === 0) return new Map();
    const [allocated, adjustments] = await Promise.all([
      db.paymentAllocation.groupBy({
        by: ['invoiceId'],
        where: { invoiceId: { in: ids } },
        _sum: { amount: true },
      }),
      db.adjustment.groupBy({
        by: ['invoiceId'],
        where: { invoiceId: { in: ids }, status: ApprovalStatus.APPROVED },
        _sum: { amount: true },
      }),
    ]);
    const alloc = new Map(allocated.map((g) => [g.invoiceId, g._sum.amount ?? 0]));
    const adj = new Map(adjustments.map((g) => [g.invoiceId, g._sum.amount ?? 0]));
    return new Map(
      invoices.map((i) => [
        i.id,
        computeBalance({
          status: i.status,
          totalAmount: i.totalAmount,
          approvedAdjustments: adj.get(i.id) ?? 0,
          allocated: alloc.get(i.id) ?? 0,
        }),
      ]),
    );
  }

  /** 學生資料屬於 A3，透過 StudentsService 讀取（一頁最多 100 筆，逐筆查詢）。 */
  private async studentsById(ids: string[]): Promise<Map<string, InvoiceStudentDto>> {
    const unique = [...new Set(ids)];
    const found = await Promise.all(unique.map((id) => this.students.findById(id)));
    return new Map(found.map((s) => [s.id, { id: s.id, code: s.code, name: s.name }]));
  }
}

function toDto(i: InvoiceRow, b: InvoiceBalance, student: InvoiceStudentDto): InvoiceDto {
  return {
    id: i.id,
    branchId: i.branchId,
    number: i.number,
    studentId: i.studentId,
    student: { id: student.id, code: student.code, name: student.name },
    enrollmentId: i.enrollmentId,
    issuedAt: i.issuedAt.toISOString(),
    dueDate: fromDbDate(i.dueDate),
    status: i.status,
    totalAmount: i.totalAmount,
    dueAmount: b.dueAmount,
    paidAmount: b.paidAmount,
    balanceAmount: b.balanceAmount,
    voidReason: i.voidReason,
  };
}
