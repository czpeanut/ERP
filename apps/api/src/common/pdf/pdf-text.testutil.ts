/**
 * 測試用：從 pdfkit 產生的 PDF 抽出文字（只給 *.test.ts 使用）。
 *
 * pdfkit 以 Identity-H 編碼寫入字型的 glyph ID，並附上 ToUnicode CMap。
 * 這裡解壓所有 FlateDecode stream，讀出 CMap 的 bfchar／bfrange 對照，
 * 再把內容 stream 中 `[<…> …] TJ` 的十六進位字串轉回文字。每個 TJ 視為一段文字。
 */
import { inflateSync } from 'node:zlib';

function streams(pdf: Buffer): string[] {
  const out: string[] = [];
  const raw = pdf.toString('latin1');
  // 「endstream」也含 stream，排除它
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const bytes = pdf.subarray(start, end);
    try {
      out.push(inflateSync(bytes).toString('latin1'));
    } catch {
      out.push(bytes.toString('latin1'));
    }
    re.lastIndex = end;
  }
  return out;
}

function hexToText(hex: string): string {
  let s = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) {
    s += String.fromCodePoint(Number.parseInt(hex.slice(i, i + 4), 16));
  }
  return s;
}

/** 回傳 PDF 中每個 TJ 的文字。 */
export function extractPdfText(pdf: Buffer): string[] {
  const all = streams(pdf);
  const map = new Map<string, string>();
  for (const s of all) {
    if (!s.includes('begincmap')) continue;
    for (const block of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, g, u] of block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        map.set(g!.toLowerCase().padStart(4, '0'), hexToText(u!));
      }
    }
    for (const block of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      const body = block[1]!;
      for (const r of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]*)\]/g)) {
        const start = Number.parseInt(r[1]!, 16);
        [...r[3]!.matchAll(/<([0-9a-fA-F]+)>/g)].forEach((u, i) =>
          map.set((start + i).toString(16).padStart(4, '0'), hexToText(u[1]!)),
        );
      }
      // 陣列形式已處理過，去掉後再找「<起> <迄> <起始碼>」形式，避免把陣列內容誤當成區間
      const scalar = body.replace(/<[0-9a-fA-F]+>\s*<[0-9a-fA-F]+>\s*\[[^\]]*\]/g, '');
      for (const r of scalar.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const [lo, hi, u] = [r[1]!, r[2]!, r[3]!].map((h) => Number.parseInt(h, 16)) as [
          number,
          number,
          number,
        ];
        for (let g = lo; g <= hi; g += 1) {
          map.set(g.toString(16).padStart(4, '0'), String.fromCodePoint(u + g - lo));
        }
      }
    }
  }
  const texts: string[] = [];
  for (const s of all) {
    for (const tj of s.matchAll(/\[((?:<[0-9a-fA-F]*>|[-\d.\s])*)\]\s*TJ/g)) {
      let t = '';
      for (const [, hex] of tj[1]!.matchAll(/<([0-9a-fA-F]*)>/g)) {
        for (let i = 0; i + 4 <= hex!.length; i += 4) {
          t += map.get(hex!.slice(i, i + 4).toLowerCase()) ?? '\uFFFD';
        }
      }
      if (t) texts.push(t);
    }
  }
  return texts;
}
