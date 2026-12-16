import type { TimeRange } from '@erp/shared';

/** 合併重疊或剛好接續的半開區間，回傳依開始時間排序的結果。 */
export function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = ranges
    .filter((r) => r.start.getTime() < r.end.getTime())
    .slice()
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: TimeRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start.getTime() <= last.end.getTime()) {
      if (r.end.getTime() > last.end.getTime()) last.end = new Date(r.end.getTime());
    } else {
      out.push({ start: new Date(r.start.getTime()), end: new Date(r.end.getTime()) });
    }
  }
  return out;
}

/** 從 ranges 扣掉 cuts 覆蓋的部分。 */
export function subtractRanges(
  ranges: readonly TimeRange[],
  cuts: readonly TimeRange[],
): TimeRange[] {
  const merged = mergeRanges(cuts);
  const out: TimeRange[] = [];
  for (const r of mergeRanges(ranges)) {
    let pieces: TimeRange[] = [r];
    for (const c of merged) {
      const next: TimeRange[] = [];
      for (const p of pieces) {
        if (c.end.getTime() <= p.start.getTime() || c.start.getTime() >= p.end.getTime()) {
          next.push(p);
          continue;
        }
        if (c.start.getTime() > p.start.getTime()) next.push({ start: p.start, end: c.start });
        if (c.end.getTime() < p.end.getTime()) next.push({ start: c.end, end: p.end });
      }
      pieces = next;
    }
    out.push(...pieces);
  }
  return out;
}

/** 把區間裁切到 window 之內，完全在外面的捨棄。 */
export function clipRanges(ranges: readonly TimeRange[], window: TimeRange): TimeRange[] {
  const out: TimeRange[] = [];
  for (const r of ranges) {
    const start = Math.max(r.start.getTime(), window.start.getTime());
    const end = Math.min(r.end.getTime(), window.end.getTime());
    if (start < end) out.push({ start: new Date(start), end: new Date(end) });
  }
  return out;
}

/** target 是否完全落在 ranges 的聯集之內。 */
export function coveredBy(target: TimeRange, ranges: readonly TimeRange[]): boolean {
  return mergeRanges(ranges).some(
    (r) => r.start.getTime() <= target.start.getTime() && target.end.getTime() <= r.end.getTime(),
  );
}
