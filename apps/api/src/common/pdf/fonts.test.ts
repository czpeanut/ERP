import { existsSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';
import { cjkFontPath } from './fonts';

function render(text: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.font(cjkFontPath()).fontSize(14).text(text);
    doc.end();
  });
}

describe('PDF 字型', () => {
  it('預設字型檔存在', () => {
    expect(existsSync(cjkFontPath())).toBe(true);
  });

  it('可用環境變數覆寫', () => {
    expect(cjkFontPath({ PDF_FONT_PATH: '/x.ttf' })).toBe('/x.ttf');
  });

  it('嵌入字型子集並產生 PDF', async () => {
    const pdf = await render('收據 新台幣壹萬貳仟元整');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('/FontFile2');
    expect(pdf.length).toBeLessThan(200_000);
  });
});
