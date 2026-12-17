/**
 * 定稿課表的 PDF：分校課表（A4 橫式）與講師邀課函（A4 直式）。
 * 字型為內附的 Noto Sans TC（`common/pdf/fonts`），pdfkit 只內嵌用到的字。
 */
import PDFDocument from 'pdfkit';
import { cjkFontPath } from '../../common/pdf/fonts';

export interface PlanPdfEntry {
  weekday: number;
  startMinute: number;
  endMinute: number;
  className: string;
  grade: string;
  teacherName: string;
  classroomName: string;
  termStart: string;
  termEnd: string;
}

export interface BranchContact {
  name: string;
  phone: string | null;
  email: string | null;
  lineId: string | null;
  address: string | null;
  /** 班主任（分校主任）姓名 */
  managers: string[];
}

export interface TimetableView {
  branch: BranchContact;
  term: string;
  planName: string;
  finalizedDate: string;
  entries: PlanPdfEntry[];
  teachers: { name: string; subject: string | null; phone: string | null; email: string | null }[];
}

export interface InvitationView {
  branch: BranchContact;
  term: string;
  planName: string;
  issuedDate: string;
  teacherName: string;
  entries: PlanPdfEntry[];
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const GRAY = '#595959';
const MARGIN = 48;

export const weekdayLabel = (d: number) => `星期${WEEKDAYS[d] ?? '?'}`;
export const minuteLabel = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

interface Column {
  header: string;
  width: number;
}

/** 簡單的表格版面：自動換頁，換頁時重印表頭。 */
class Layout {
  y: number;
  constructor(
    readonly doc: PDFKit.PDFDocument,
    readonly width: number,
    readonly height: number,
  ) {
    this.y = MARGIN;
  }

  get left() {
    return MARGIN;
  }
  get right() {
    return this.width - MARGIN;
  }

  text(
    s: string,
    opts: { size?: number; color?: string; x?: number; align?: 'left' | 'center' | 'right' } = {},
  ) {
    const size = opts.size ?? 11;
    this.doc.fontSize(size).fillColor(opts.color ?? 'black');
    const w = this.doc.widthOfString(s);
    const x =
      opts.align === 'center'
        ? this.width / 2 - w / 2
        : opts.align === 'right'
          ? this.right - w
          : (opts.x ?? this.left);
    this.doc.text(s, x, this.y, { lineBreak: false });
    this.y += size * 1.6;
  }

  paragraph(s: string, size = 11) {
    this.doc.fontSize(size).fillColor('black');
    const h = this.doc.heightOfString(s, { width: this.right - this.left, lineGap: 4 });
    this.ensure(h);
    this.doc.text(s, this.left, this.y, { width: this.right - this.left, lineGap: 4 });
    this.y += h + 8;
  }

  gap(n = 8) {
    this.y += n;
  }

  ensure(h: number) {
    if (this.y + h > this.height - MARGIN) {
      this.doc.addPage();
      this.y = MARGIN;
      return true;
    }
    return false;
  }

  private fit(s: string, size: number, maxWidth: number) {
    this.doc.fontSize(size);
    if (this.doc.widthOfString(s) <= maxWidth) return s;
    const chars = [...s];
    while (chars.length > 0 && this.doc.widthOfString(chars.join('') + '…') > maxWidth) chars.pop();
    return chars.join('') + '…';
  }

  private row(cells: string[], cols: Column[], size: number, header = false) {
    let x = this.left;
    this.doc.fontSize(size).fillColor(header ? GRAY : 'black');
    cells.forEach((c, i) => {
      const w = cols[i]!.width;
      this.doc.text(this.fit(c, size, w - 6), x + 3, this.y + 5, { lineBreak: false });
      x += w;
    });
    const h = size + 10;
    this.y += h;
    this.doc
      .moveTo(this.left, this.y)
      .lineTo(this.right, this.y)
      .lineWidth(header ? 0.8 : 0.3)
      .strokeColor(header ? 'black' : '#bfbfbf')
      .stroke();
  }

  table(cols: Column[], rows: string[][], size = 10) {
    // 欄寬依比例縮放到版面寬度
    const total = cols.reduce((s, c) => s + c.width, 0);
    const scaled = cols.map((c) => ({ ...c, width: (c.width / total) * (this.right - this.left) }));
    const rowH = size + 10;
    this.ensure(rowH * 2);
    this.row(
      scaled.map((c) => c.header),
      scaled,
      size,
      true,
    );
    for (const r of rows) {
      if (this.ensure(rowH))
        this.row(
          scaled.map((c) => c.header),
          scaled,
          size,
          true,
        );
      this.row(r, scaled, size);
    }
  }
}

function contactLines(b: BranchContact): string[] {
  return [
    b.managers.length ? `班主任：${b.managers.join('、')}` : null,
    b.phone ? `電話：${b.phone}` : null,
    b.email ? `Email：${b.email}` : null,
    b.lineId ? `LINE：${b.lineId}` : null,
    b.address ? `地址：${b.address}` : null,
  ].filter((s): s is string => s !== null);
}

/** 分校定稿課表：依星期、時間排序的課程表與講師聯絡方式。 */
export function renderTimetable(v: TimetableView): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 0,
    info: { Title: `${v.branch.name} ${v.planName}`, Producer: 'ERP' },
  });
  const done = collect(doc);
  doc.font(cjkFontPath());
  const l = new Layout(doc, 841.89, 595.28);

  l.text(`${v.branch.name}\u3000${v.planName}`, { size: 18, align: 'center' });
  l.text(`學期 ${v.term}\u3000定稿日期 ${v.finalizedDate}`, {
    size: 10,
    color: GRAY,
    align: 'center',
  });
  l.gap();
  l.table(
    [
      { header: '星期', width: 60 },
      { header: '時間', width: 90 },
      { header: '班級', width: 220 },
      { header: '年級', width: 50 },
      { header: '講師', width: 100 },
      { header: '教室', width: 80 },
      { header: '期間', width: 150 },
    ],
    v.entries.map((e) => [
      weekdayLabel(e.weekday),
      `${minuteLabel(e.startMinute)}–${minuteLabel(e.endMinute)}`,
      e.className,
      e.grade,
      e.teacherName,
      e.classroomName,
      `${e.termStart} – ${e.termEnd}`,
    ]),
  );
  l.gap(16);
  l.ensure(80);
  l.text('講師聯絡方式', { size: 13 });
  l.table(
    [
      { header: '講師', width: 120 },
      { header: '學科', width: 80 },
      { header: '電話', width: 140 },
      { header: 'Email', width: 260 },
    ],
    v.teachers.map((t) => [t.name, t.subject ?? '', t.phone ?? '', t.email ?? '']),
  );
  const contacts = contactLines(v.branch);
  if (contacts.length) {
    l.gap(16);
    l.ensure(20 + contacts.length * 18);
    l.text('分校聯絡方式', { size: 13 });
    for (const c of contacts) l.text(c, { size: 10 });
  }
  doc.end();
  return done;
}

/** 講師邀課函：授課的班級與時段，以及班主任聯絡方式。 */
export function renderInvitation(v: InvitationView): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: { Title: `邀課函 ${v.teacherName}`, Producer: 'ERP' },
  });
  const done = collect(doc);
  doc.font(cjkFontPath());
  const l = new Layout(doc, 595.28, 841.89);

  l.gap(20);
  l.text('邀\u3000課\u3000函', { size: 22, align: 'center' });
  l.text(`${v.branch.name}\u3000${v.planName}`, { size: 11, color: GRAY, align: 'center' });
  l.gap(16);
  l.text(`${v.teacherName}${v.teacherName.endsWith('老師') ? '' : ' 老師'}您好：`, { size: 12 });
  l.gap(4);
  l.paragraph(
    `感謝您對本班的支持。${v.term} 學期課表已定稿，誠摯邀請您於${v.branch.name}擔任以下課程的授課講師：`,
    11,
  );
  l.table(
    [
      { header: '星期', width: 60 },
      { header: '時間', width: 90 },
      { header: '班級', width: 200 },
      { header: '教室', width: 70 },
      { header: '期間', width: 140 },
    ],
    v.entries.map((e) => [
      weekdayLabel(e.weekday),
      `${minuteLabel(e.startMinute)}–${minuteLabel(e.endMinute)}`,
      e.className,
      e.classroomName,
      `${e.termStart} – ${e.termEnd}`,
    ]),
  );
  l.gap(16);
  l.paragraph('如對課程時間有任何問題，請與班主任聯絡：', 11);
  for (const c of contactLines(v.branch)) l.text(c, { size: 11 });
  l.gap(24);
  l.text(v.branch.name, { size: 11, align: 'right' });
  l.text(v.issuedDate, { size: 11, align: 'right' });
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
