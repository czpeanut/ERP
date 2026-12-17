import { describe, expect, it } from 'vitest';
import { extractPdfText } from '../../common/pdf/pdf-text.testutil';
import { renderReceipt, type ReceiptView } from './receipt-pdf';

const view: ReceiptView = {
  branch: { name: '快樂補習班 台北一分校', address: '臺北市中正區', phone: '02-1234-5678' },
  number: 'TPE-01-2027-000123',
  issuedDate: '2027-03-02',
  businessDate: '2027-03-02',
  student: '王堃喆（S202700001）',
  method: '現金',
  rows: [
    { item: '學費（插班：第 5 堂起，8/12 堂）、教材費', invoice: 'INV-2027-000045', amount: 7467 },
    { item: '預收款', invoice: '', amount: 4878 },
  ],
  total: 12345,
  voided: null,
};

describe('renderReceipt', () => {
  it('內嵌繁體中文字型子集，不再使用非嵌入的 MSung-Light', async () => {
    const pdf = await renderReceipt(view);
    const raw = pdf.toString('latin1');
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).toContain('/FontFile2');
    expect(raw).not.toContain('MSung');
    expect(pdf.length).toBeLessThan(200_000);
  });

  it('內容：補習班名稱、收據編號、學生（含罕用字）、項目、金額與金額大寫', async () => {
    const texts = extractPdfText(await renderReceipt(view));
    expect(texts).toEqual(
      expect.arrayContaining([
        '快樂補習班 台北一分校',
        '收據編號：TPE-01-2027-000123',
        '學生：王堃喆（S202700001）',
        '學費（插班：第 5 堂起，8/12 堂）、教材費',
        'INV-2027-000045',
        'NT$7,467',
        '預收款',
        'NT$12,345',
        '金額大寫：新臺幣壹萬貳仟參佰肆拾伍元整',
        '臺北市中正區\u3000電話 02-1234-5678',
      ]),
    );
    expect(texts.join('')).not.toContain('作\u3000廢');
  });

  it('作廢的收據加上作廢標記與原因', async () => {
    const texts = extractPdfText(await renderReceipt({ ...view, voided: { reason: '列印錯誤' } }));
    expect(texts).toEqual(expect.arrayContaining(['作\u3000廢', '作廢原因：列印錯誤']));
  });

  it('字型沒有的字不讓產生 PDF 失敗；過長的項目截斷', async () => {
    const pdf = await renderReceipt({
      ...view,
      student: '測試𠀀𪚥（BMP 以外）',
      rows: [{ item: '很長的項目'.repeat(20), invoice: 'INV-1', amount: 1 }],
      total: 1,
    });
    const texts = extractPdfText(pdf);
    expect(texts.find((t) => t.startsWith('很長的項目'))?.endsWith('…')).toBe(true);
  });
});
