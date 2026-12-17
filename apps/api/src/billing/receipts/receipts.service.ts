import { Injectable } from '@nestjs/common';
import type { PaymentMethod, Prisma } from '@erp/db';
import { formatTwd, sumTwd, toTaipeiDateString } from '@erp/shared';
import { type Page, pageArgs, toPage } from '../../common/http/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { BranchesService } from '../../core/branches.service';
import { StudentsService } from '../../core/students.service';
import { fromDbDate, taipeiDayRange } from '../shared/dates';
import { conflict, notFound } from '../shared/errors';
import { amountInWords } from './amount-in-words';
import type { ReceiptDto, ReceiptListQueryDto, VoidReceiptDto } from './receipts.dto';
import { A4, SimplePdf, truncate } from './simple-pdf';

const withPayment = {
  payment: {
    select: { studentId: true, amount: true, method: true, businessDate: true },
  },
} satisfies Prisma.ReceiptInclude;
type ReceiptRow = Prisma.ReceiptGetPayload<{ include: typeof withPayment }>;

const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: '現金',
  BANK_TRANSFER: '轉帳',
  CARD: '刷卡',
};

/**
 * 收據。每筆收款（正數）自動開立一張；沖正收款時原收據自動作廢。收據不可刪除、只能作廢一次（trigger 強制）。
 *
 * 編號 `<分校代碼>-<年度>-<6 位流水號>`，例如 `TPE-01-2027-000123`：
 * 取號時在同一個交易中對 `receipt_sequences`（分校 × 年度）`SELECT … FOR UPDATE`，
 * 同一分校的取號依序進行；交易回復時計數器一起回復，所以連號不跳號。作廢的編號不重用。
 */
@Injectable()
export class ReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly students: StudentsService,
    private readonly branches: BranchesService,
    private readonly audit: AuditService,
  ) {}

  // ───────────── 給收款使用（必須在收款的交易內呼叫） ─────────────

  /** 為收款開立收據。 */
  async issue(tx: Prisma.TransactionClient, branchId: string, paymentId: string) {
    const issuedAt = new Date();
    const year = Number(toTaipeiDateString(issuedAt).slice(0, 4));
    const branch = await this.branches.findInfo(branchId, tx);
    const seq = await this.nextSeq(tx, branchId, year);
    const receipt = await tx.receipt.create({
      data: {
        branchId,
        paymentId,
        year,
        seq,
        number: formatReceiptNumber(branch.code, year, seq),
        issuedAt,
      },
    });
    await this.audit.record(
      { action: 'create', entity: 'receipts', entityId: receipt.id, after: receipt },
      tx,
    );
    return receipt;
  }

  /** 沖正收款時作廢目前有效的收據（沒有有效收據時不動作）。 */
  async voidForPayment(
    tx: Prisma.TransactionClient,
    paymentId: string,
    reason: string,
  ): Promise<void> {
    const receipt = await tx.receipt.findFirst({ where: { paymentId, voidedAt: null } });
    if (!receipt) return;
    await this.markVoid(tx, receipt.id, reason);
  }

  // ───────────── API ─────────────

  async list(branchId: string, query: ReceiptListQueryDto): Promise<Page<ReceiptDto>> {
    const issuedAt = taipeiDayRange(query.issuedFrom, query.issuedTo);
    const where: Prisma.ReceiptWhereInput = {
      branchId,
      ...(query.q ? { number: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.studentId ? { payment: { studentId: query.studentId } } : {}),
      ...(issuedAt.gte || issuedAt.lt ? { issuedAt } : {}),
      ...(query.voided === true ? { voidedAt: { not: null } } : {}),
      ...(query.voided === false ? { voidedAt: null } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.receipt.findMany({
        where,
        include: withPayment,
        orderBy: [{ year: 'desc' }, { seq: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.receipt.count({ where }),
    ]);
    return toPage(rows.map(toDto), total, query);
  }

  async get(branchId: string, id: string): Promise<ReceiptDto> {
    return toDto(await this.find(this.prisma, branchId, id));
  }

  /**
   * 作廢收據（例如列印錯誤）。收款本身不受影響；作廢後可用 `reissue` 補開新編號的收據，
   * 作廢的編號不重用。要退回收款請用沖正（有效收據會自動作廢）。
   */
  void(branchId: string, id: string, dto: VoidReceiptDto): Promise<ReceiptDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM receipts WHERE id = ${id} AND "branchId" = ${branchId} FOR UPDATE`;
      const receipt = await this.find(tx, branchId, id);
      if (receipt.voidedAt) throw conflict('收據已作廢', { receiptId: id });
      await this.markVoid(tx, id, dto.reason);
      return toDto(await this.find(tx, branchId, id));
    });
  }

  /**
   * 補開收據：收款目前沒有有效收據（原收據已作廢）時，開立一張新編號的收據；舊收據維持作廢。
   * 沖正紀錄（負數收款）與已被沖正的收款不能補開。
   * 以 `SELECT … FOR UPDATE` 鎖住收款，同一筆收款的補開依序處理；資料庫的 partial unique index
   * `receipts_one_active_per_payment` 另外保證每筆收款最多一張有效收據。
   */
  reissue(branchId: string, paymentId: string): Promise<ReceiptDto> {
    return this.prisma.$transaction(async (tx) => {
      const [payment] = await tx.$queryRaw<{ id: string; reversalOfId: string | null }[]>`
        SELECT id, "reversalOfId" FROM payments
        WHERE id = ${paymentId} AND "branchId" = ${branchId}
        FOR UPDATE`;
      if (!payment) throw notFound('找不到這筆收款');
      if (payment.reversalOfId) {
        throw conflict('沖正紀錄不開立收據', { paymentId });
      }
      const reversed = await tx.payment.findUnique({
        where: { reversalOfId: paymentId },
        select: { id: true },
      });
      if (reversed) {
        throw conflict('這筆收款已經沖正，不能補開收據', { paymentId, reversedById: reversed.id });
      }
      const active = await tx.receipt.findFirst({
        where: { paymentId, voidedAt: null },
        select: { id: true, number: true },
      });
      if (active) {
        throw conflict(`收據 ${active.number} 仍有效，請先作廢再補開`, {
          paymentId,
          receiptId: active.id,
        });
      }
      const previous = await tx.receipt.findMany({
        where: { paymentId },
        select: { id: true },
        orderBy: { issuedAt: 'asc' },
      });
      const receipt = await this.issue(tx, branchId, paymentId);
      await this.audit.record(
        {
          action: 'reissue',
          entity: 'receipts',
          entityId: receipt.id,
          after: {
            paymentId,
            number: receipt.number,
            previousReceiptIds: previous.map((r) => r.id),
          },
        },
        tx,
      );
      return toDto(await this.find(tx, branchId, receipt.id));
    });
  }

  /** 收據 PDF（A4 一頁）。 */
  async pdf(branchId: string, id: string): Promise<{ filename: string; content: Buffer }> {
    const receipt = await this.find(this.prisma, branchId, id);
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: receipt.paymentId },
      include: {
        allocations: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: {
            invoice: {
              select: {
                number: true,
                lines: { select: { description: true }, orderBy: { createdAt: 'asc' } },
              },
            },
          },
        },
      },
    });
    const branch = await this.branches.findInfo(branchId);
    const student = payment.studentId ? await this.students.findById(payment.studentId) : null;

    const rows = payment.allocations.map((a) => ({
      item: a.invoice.lines.map((l) => l.description).join('、') || '學費',
      invoice: a.invoice.number,
      amount: a.amount,
    }));
    const unallocated = payment.amount - sumTwd(payment.allocations.map((a) => a.amount));
    if (unallocated !== 0) rows.push({ item: '預收款', invoice: '', amount: unallocated });

    const content = renderReceipt({
      branch,
      number: receipt.number,
      issuedDate: toTaipeiDateString(receipt.issuedAt),
      businessDate: fromDbDate(payment.businessDate),
      student: student ? `${student.name}（${student.code}）` : '—',
      method: METHOD_LABEL[payment.method],
      rows,
      total: payment.amount,
      voided: receipt.voidedAt ? { reason: receipt.voidReason ?? '' } : null,
    });
    return { filename: `${receipt.number}.pdf`, content };
  }

  // ───────────── 內部 ─────────────

  private async find(
    db: Prisma.TransactionClient,
    branchId: string,
    id: string,
  ): Promise<ReceiptRow> {
    const receipt = await db.receipt.findFirst({ where: { id, branchId }, include: withPayment });
    if (!receipt) throw notFound('找不到這張收據');
    return receipt;
  }

  /** 取號：計數器列不存在時先建立，再 `SELECT … FOR UPDATE` 鎖定後遞增。 */
  private async nextSeq(
    tx: Prisma.TransactionClient,
    branchId: string,
    year: number,
  ): Promise<number> {
    await tx.$executeRaw`
      INSERT INTO receipt_sequences ("branchId", "year", "nextSeq") VALUES (${branchId}, ${year}, 1)
      ON CONFLICT DO NOTHING`;
    const [row] = await tx.$queryRaw<{ nextSeq: number }[]>`
      SELECT "nextSeq" FROM receipt_sequences
      WHERE "branchId" = ${branchId} AND "year" = ${year}
      FOR UPDATE`;
    const seq = row!.nextSeq;
    await tx.receiptSequence.update({
      where: { branchId_year: { branchId, year } },
      data: { nextSeq: seq + 1 },
    });
    return seq;
  }

  private async markVoid(tx: Prisma.TransactionClient, id: string, reason: string) {
    const voidedAt = new Date();
    await tx.receipt.update({ where: { id }, data: { voidedAt, voidReason: reason } });
    await this.audit.record(
      {
        action: 'void',
        entity: 'receipts',
        entityId: id,
        after: { voidedAt: voidedAt.toISOString(), voidReason: reason },
      },
      tx,
    );
  }
}

export function formatReceiptNumber(branchCode: string, year: number, seq: number): string {
  return `${branchCode}-${year}-${String(seq).padStart(6, '0')}`;
}

function toDto(r: ReceiptRow): ReceiptDto {
  return {
    id: r.id,
    branchId: r.branchId,
    number: r.number,
    year: r.year,
    seq: r.seq,
    paymentId: r.paymentId,
    studentId: r.payment.studentId,
    amount: r.payment.amount,
    method: r.payment.method,
    businessDate: fromDbDate(r.payment.businessDate),
    issuedAt: r.issuedAt.toISOString(),
    voidedAt: r.voidedAt?.toISOString() ?? null,
    voidReason: r.voidReason,
  };
}

export interface ReceiptView {
  branch: { name: string; address: string | null; phone: string | null };
  number: string;
  issuedDate: string;
  businessDate: string;
  student: string;
  method: string;
  rows: { item: string; invoice: string; amount: number }[];
  total: number;
  voided: { reason: string } | null;
}

/** 收據版面（A4 直式，上半頁）。 */
export function renderReceipt(v: ReceiptView): Buffer {
  const pdf = new SimplePdf();
  const left = 56;
  const right = A4.width - 56;
  const center = A4.width / 2;

  pdf.text(center, 70, v.branch.name, { size: 18, align: 'center' });
  pdf.text(center, 98, '收\u3000據', { size: 22, align: 'center' });
  pdf.text(right, 128, `收據編號：${v.number}`, { size: 10, align: 'right' });
  pdf.text(right, 144, `開立日期：${v.issuedDate}`, { size: 10, align: 'right' });

  pdf.text(left, 170, `學生：${v.student}`, { size: 11 });
  pdf.text(left, 188, `付款方式：${v.method}\u3000\u3000營業日：${v.businessDate}`, { size: 11 });

  // 明細表
  const colInvoice = 360;
  const colAmount = right;
  let y = 206;
  pdf.line(left, y, right, y, 0.8);
  y += 16;
  pdf.text(left + 4, y, '項目', { size: 10 });
  pdf.text(colInvoice, y, '帳單編號', { size: 10 });
  pdf.text(colAmount - 4, y, '金額', { size: 10, align: 'right' });
  y += 8;
  pdf.line(left, y, right, y);
  for (const row of v.rows) {
    y += 18;
    pdf.text(left + 4, y, truncate(row.item, 10, colInvoice - left - 16), { size: 10 });
    pdf.text(colInvoice, y, row.invoice, { size: 10 });
    pdf.text(colAmount - 4, y, formatTwd(row.amount), { size: 10, align: 'right' });
  }
  y += 10;
  pdf.line(left, y, right, y, 0.8);
  y += 20;
  pdf.text(left + 4, y, '合計', { size: 12 });
  pdf.text(colAmount - 4, y, formatTwd(v.total), { size: 12, align: 'right' });
  y += 22;
  pdf.text(left + 4, y, `金額大寫：新臺幣${amountInWords(v.total)}`, { size: 12 });

  y += 36;
  const contact = [v.branch.address, v.branch.phone ? `電話 ${v.branch.phone}` : null]
    .filter(Boolean)
    .join('\u3000');
  if (contact) pdf.text(left, y, contact, { size: 9, gray: 0.35 });
  pdf.text(right, y, '本收據經塗改或作廢者無效', { size: 9, align: 'right', gray: 0.35 });

  if (v.voided) {
    pdf.rect(center - 70, 120, 140, 50, { width: 2.5, gray: 0.5 });
    pdf.text(center, 156, '作\u3000廢', { size: 26, align: 'center', gray: 0.5 });
    pdf.text(center, y + 22, `作廢原因：${truncate(v.voided.reason, 10, 400)}`, {
      size: 10,
      align: 'center',
      gray: 0.35,
    });
  }
  return pdf.toBuffer({ title: `收據 ${v.number}` });
}
