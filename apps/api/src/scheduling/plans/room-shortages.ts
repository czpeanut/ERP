export interface WeeklySlot {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

/** 有生效期間的排課規則（台北日期字串，effectiveTo 為 null 表示不限）。 */
export interface DatedSlot extends WeeklySlot {
  effectiveFrom: string;
  effectiveTo: string | null;
}

/**
 * 依生效期間找出教室不足的時段：在每個規則開始生效的日期，只計算當天有效的規則，
 * 所以學期中途替換的規則（舊的結束、新的開始）不會被重複計算。
 */
export function findDatedRoomShortages(slots: DatedSlot[], available: number): RoomShortage[] {
  const dates = [...new Set(slots.map((s) => s.effectiveFrom))];
  const seen = new Map<string, RoomShortage>();
  for (const d of dates) {
    const active = slots.filter(
      (s) => s.effectiveFrom <= d && (s.effectiveTo === null || s.effectiveTo >= d),
    );
    for (const r of findRoomShortages(active, available)) {
      const key = `${r.weekday}-${r.startMinute}-${r.endMinute}`;
      const prev = seen.get(key);
      if (!prev || prev.needed < r.needed) seen.set(key, r);
    }
  }
  return [...seen.values()].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
}

export interface RoomShortage extends WeeklySlot {
  needed: number;
  available: number;
}

/**
 * 找出同一時段上課的班級數超過教室數的時段（半開區間 [start, end)）。
 * 同一個班級的多條規則各算一間教室；人數相同的相鄰時段合併成一段。
 */
export function findRoomShortages(slots: WeeklySlot[], available: number): RoomShortage[] {
  const result: RoomShortage[] = [];
  for (let weekday = 0; weekday <= 6; weekday++) {
    const deltas = new Map<number, number>();
    for (const s of slots) {
      if (s.weekday !== weekday || s.startMinute >= s.endMinute) continue;
      deltas.set(s.startMinute, (deltas.get(s.startMinute) ?? 0) + 1);
      deltas.set(s.endMinute, (deltas.get(s.endMinute) ?? 0) - 1);
    }
    const points = [...deltas.keys()].sort((a, b) => a - b);
    let count = 0;
    for (let i = 0; i < points.length - 1; i++) {
      count += deltas.get(points[i]!)!;
      if (count <= available) continue;
      const last = result.at(-1);
      if (
        last &&
        last.weekday === weekday &&
        last.endMinute === points[i] &&
        last.needed === count
      ) {
        last.endMinute = points[i + 1]!;
      } else {
        result.push({
          weekday,
          startMinute: points[i]!,
          endMinute: points[i + 1]!,
          needed: count,
          available,
        });
      }
    }
  }
  return result;
}
