import { describe, expect, it } from 'vitest';
import { findRoomShortages } from './room-shortages';

const slot = (weekday: number, startMinute: number, endMinute: number) => ({
  weekday,
  startMinute,
  endMinute,
});

describe('findRoomShortages', () => {
  it('教室足夠時沒有結果', () => {
    expect(findRoomShortages([slot(1, 1140, 1260), slot(1, 1140, 1260)], 2)).toEqual([]);
  });

  it('同時段超過教室數，列出重疊的區間', () => {
    expect(
      findRoomShortages([slot(1, 1080, 1200), slot(1, 1140, 1260), slot(1, 1140, 1230)], 2),
    ).toEqual([{ weekday: 1, startMinute: 1140, endMinute: 1200, needed: 3, available: 2 }]);
  });

  it('半開區間：前一堂結束與下一堂開始同一分鐘不算重疊', () => {
    expect(findRoomShortages([slot(2, 600, 720), slot(2, 720, 840)], 1)).toEqual([]);
  });

  it('不同星期分開計算；人數相同的相鄰時段合併', () => {
    const r = findRoomShortages(
      [slot(3, 600, 700), slot(3, 600, 650), slot(3, 650, 700), slot(4, 600, 700)],
      1,
    );
    expect(r).toEqual([{ weekday: 3, startMinute: 600, endMinute: 700, needed: 2, available: 1 }]);
  });

  it('沒有教室時，每個有課的時段都不足', () => {
    expect(findRoomShortages([slot(0, 540, 600)], 0)).toEqual([
      { weekday: 0, startMinute: 540, endMinute: 600, needed: 1, available: 0 },
    ]);
  });
});
