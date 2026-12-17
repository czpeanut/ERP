/**
 * 收據 PDF 版面（A4 直式，上半頁）。
 *
 * 用 pdfkit 產生，字型為內附的 Noto Sans TC（`common/pdf/fonts`）；pdfkit 只內嵌用到的字（子集），
 * 所以檔案小、而且在沒有中文字型的手機與印表機上也能正確顯示。
 */
import PDFDocument from 'pdfkit';
import { formatTwd } from '@erp/shared';
import { cjkFontPath } from '../../common/pdf/fonts';
import { amountInWords } from './amount-in-words';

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

type Align = 'left' | 'center' | 'right';

const A4_WIDTH = 595.28;
const MARGIN = 56;
const GRAY = '#595959';

export function renderReceipt(v: ReceiptView): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: { Title: `收據 ${v.number}`, Producer: 'ERP' },
  });
  const done = collect(doc);
  doc.font(cjkFontPath());

  const left = MARGIN;
  const right = A4_WIDTH - MARGIN;
  const center = A4_WIDTH / 2;

  /** 以基線座標輸出一行文字（不換行）；對齊依實際字寬計算。 */
  const text = (
    x: number,
    y: number,
    s: string,
    opts: { size?: number; align?: Align; color?: string } = {},
  ) => {
    const size = opts.size ?? 11;
    doc.fontSize(size).fillColor(opts.color ?? 'black');
    const w = doc.widthOfString(s);
    const x0 = opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x;
    doc.text(s, x0, y, { lineBreak: false, baseline: 'alphabetic' });
  };
  const line = (x1: number, y1: number, x2: number, y2: number, width = 0.6) =>
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(width).strokeColor('black').stroke();
  /** 截斷到指定寬度，超過時以「…」結尾。 */
  const fit = (s: string, size: number, maxWidth: number) => {
    doc.fontSize(size);
    if (doc.widthOfString(s) <= maxWidth) return s;
    const chars = [...s];
    while (chars.length > 0 && doc.widthOfString(chars.join('') + '…') > maxWidth) chars.pop();
    return chars.join('') + '…';
  };

  text(center, 70, v.branch.name, { size: 18, align: 'center' });
  text(center, 100, '收\u3000據', { size: 22, align: 'center' });
  text(right, 128, `收據編號：${v.number}`, { size: 10, align: 'right' });
  text(right, 144, `開立日期：${v.issuedDate}`, { size: 10, align: 'right' });

  text(left, 170, `學生：${v.student}`);
  text(left, 188, `付款方式：${v.method}\u3000\u3000營業日：${v.businessDate}`);

  // 明細表
  const colInvoice = 360;
  let y = 206;
  line(left, y, right, y, 0.8);
  y += 16;
  text(left + 4, y, '項目', { size: 10 });
  text(colInvoice, y, '帳單編號', { size: 10 });
  text(right - 4, y, '金額', { size: 10, align: 'right' });
  y += 8;
  line(left, y, right, y);
  for (const row of v.rows) {
    y += 18;
    text(left + 4, y, fit(row.item, 10, colInvoice - left - 16), { size: 10 });
    text(colInvoice, y, row.invoice, { size: 10 });
    text(right - 4, y, formatTwd(row.amount), { size: 10, align: 'right' });
  }
  y += 10;
  line(left, y, right, y, 0.8);
  y += 20;
  text(left + 4, y, '合計', { size: 12 });
  text(right - 4, y, formatTwd(v.total), { size: 12, align: 'right' });
  y += 22;
  text(left + 4, y, `金額大寫：新臺幣${amountInWords(v.total)}`, { size: 12 });

  y += 36;
  const contact = [v.branch.address, v.branch.phone ? `電話 ${v.branch.phone}` : null]
    .filter(Boolean)
    .join('\u3000');
  if (contact) text(left, y, fit(contact, 9, 300), { size: 9, color: GRAY });
  text(right, y, '本收據經塗改或作廢者無效', { size: 9, align: 'right', color: GRAY });

  if (v.voided) {
    doc
      .rect(center - 70, 120, 140, 50)
      .lineWidth(2.5)
      .strokeColor('#808080')
      .stroke();
    text(center, 155, '作\u3000廢', { size: 26, align: 'center', color: '#808080' });
    text(center, y + 22, `作廢原因：${fit(v.voided.reason, 10, 400)}`, {
      size: 10,
      align: 'center',
      color: GRAY,
    });
  }

  doc.end();
  return done;
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}
