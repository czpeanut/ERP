/**
 * 極簡 PDF 產生器（收據用），不需要額外套件或字型檔。
 *
 * 中文使用 PDF 規格內建的非嵌入 CJK 字型 `MSung-Light`（Adobe-CNS1，繁體中文）
 * 搭配 `UniCNS-UCS2-H` 編碼：文字以 UTF-16BE 寫入，由閱讀器（Acrobat、Chrome、pdf.js、macOS 預覽程式）
 * 以系統的繁體中文字型顯示。不嵌入字型，檔案很小（幾 KB）。
 *
 * 座標單位為 pt（1/72 英吋），原點在頁面左上角（內部轉成 PDF 的左下角座標）。
 */

export const A4 = { width: 595.28, height: 841.89 } as const;

export type Align = 'left' | 'center' | 'right';

interface TextOp {
  kind: 'text';
  x: number;
  y: number;
  size: number;
  text: string;
  align: Align;
  gray: number;
}
interface LineOp {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}
interface RectOp {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  width: number;
  gray: number;
}
type Op = TextOp | LineOp | RectOp;

/** 估計文字寬度（pt）：全形字 1 em、半形字 0.5 em。 */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += ch.codePointAt(0)! < 0x2e80 ? 0.5 : 1;
  return em * size;
}

/** 截斷到指定寬度，超過時以「…」結尾。 */
export function truncate(text: string, size: number, maxWidth: number): string {
  if (textWidth(text, size) <= maxWidth) return text;
  let out = '';
  for (const ch of text) {
    if (textWidth(out + ch + '…', size) > maxWidth) break;
    out += ch;
  }
  return out + '…';
}

export class SimplePdf {
  private readonly ops: Op[] = [];

  text(
    x: number,
    y: number,
    text: string,
    opts: { size?: number; align?: Align; gray?: number } = {},
  ): this {
    this.ops.push({
      kind: 'text',
      x,
      y,
      text,
      size: opts.size ?? 11,
      align: opts.align ?? 'left',
      gray: opts.gray ?? 0,
    });
    return this;
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.6): this {
    this.ops.push({ kind: 'line', x1, y1, x2, y2, width });
    return this;
  }

  rect(x: number, y: number, w: number, h: number, opts: { width?: number; gray?: number } = {}) {
    this.ops.push({ kind: 'rect', x, y, w, h, width: opts.width ?? 0.6, gray: opts.gray ?? 0 });
    return this;
  }

  /** 輸出單頁 A4 PDF。 */
  toBuffer(meta: { title?: string } = {}): Buffer {
    const content = this.ops.map(renderOp).join('\n');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.width} ${A4.height}] ` +
        '/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
      `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
      '<< /Type /Font /Subtype /Type0 /BaseFont /MSung-Light /Encoding /UniCNS-UCS2-H ' +
        '/DescendantFonts [6 0 R] >>',
      '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /MSung-Light ' +
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (CNS1) /Supplement 0 >> ' +
        '/FontDescriptor 7 0 R /DW 1000 /W [1 95 500] >>',
      '<< /Type /FontDescriptor /FontName /MSung-Light /Flags 6 ' +
        '/FontBBox [-160 -249 1015 1071] /ItalicAngle 0 /Ascent 880 /Descent -120 ' +
        '/CapHeight 880 /StemV 93 >>',
      `<< /Title <${utf16Hex(meta.title ?? '', true)}> /Producer (ERP) >>`,
    ];

    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(Buffer.byteLength(out, 'latin1'));
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
    out +=
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\n` +
      `startxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }
}

function renderOp(op: Op): string {
  const h = A4.height;
  switch (op.kind) {
    case 'text': {
      const w = textWidth(op.text, op.size);
      const x = op.align === 'center' ? op.x - w / 2 : op.align === 'right' ? op.x - w : op.x;
      return (
        `BT ${n(op.gray)} g /F1 ${n(op.size)} Tf ${n(x)} ${n(h - op.y)} Td ` +
        `<${utf16Hex(op.text)}> Tj ET`
      );
    }
    case 'line':
      return `${n(op.width)} w ${n(op.x1)} ${n(h - op.y1)} m ${n(op.x2)} ${n(h - op.y2)} l S`;
    case 'rect':
      return `${n(op.gray)} G ${n(op.width)} w ${n(op.x)} ${n(h - op.y - op.h)} ${n(op.w)} ${n(op.h)} re S 0 G`;
  }
}

function n(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** UTF-16BE 十六進位字串；`bom` 為 PDF 文字字串（例如 /Title）用。BMP 以外的字元以「?」代替。 */
function utf16Hex(text: string, bom = false): string {
  let hex = bom ? 'FEFF' : '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    hex += (cp > 0xffff ? 0x3f : cp).toString(16).toUpperCase().padStart(4, '0');
  }
  return hex;
}
