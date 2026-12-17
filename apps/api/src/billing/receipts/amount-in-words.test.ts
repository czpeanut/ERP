import { describe, expect, it } from 'vitest';
import { amountInWords } from './amount-in-words';
import { SimplePdf, textWidth, truncate } from './simple-pdf';

describe('amountInWords', () => {
  it.each([
    [0, '零元整'],
    [5, '伍元整'],
    [10, '壹拾元整'],
    [1010, '壹仟零壹拾元整'],
    [12345, '壹萬貳仟參佰肆拾伍元整'],
    [10005, '壹萬零伍元整'],
    [100500, '壹拾萬零伍佰元整'],
    [1000000, '壹佰萬元整'],
    [6667, '陸仟陸佰陸拾柒元整'],
    [100000001, '壹億零壹元整'],
    [100_000_000, '壹億元整'],
    [120030400, '壹億貳仟零參萬零肆佰元整'],
    [-500, '負伍佰元整'],
  ])('%i → %s', (amount, words) => {
    expect(amountInWords(amount)).toBe(words);
  });

  it('拒絕非整數', () => {
    expect(() => amountInWords(1.5)).toThrow();
  });
});

describe('SimplePdf', () => {
  it('產生結構正確的 PDF：xref 位移指向各物件', () => {
    const buf = new SimplePdf().text(10, 10, '收據 ABC-123').line(0, 0, 10, 10).toBuffer({
      title: '收據',
    });
    const text = buf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);

    const startxref = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const offsets = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    expect(offsets).toHaveLength(8);
    offsets.forEach((off, i) => expect(text.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true));

    // 文字以 UTF-16BE 十六進位寫入：「收」= U+6536
    expect(text).toContain('<6536');
    expect(text).toContain('/Encoding /UniCNS-UCS2-H');
  });

  it('文字寬度與截斷', () => {
    expect(textWidth('收據', 10)).toBe(20);
    expect(textWidth('AB', 10)).toBe(10);
    expect(truncate('一二三四五六', 10, 40)).toBe('一二三…');
    expect(truncate('短', 10, 40)).toBe('短');
  });
});
