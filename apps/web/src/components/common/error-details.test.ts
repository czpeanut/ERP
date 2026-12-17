import { describe, expect, it } from 'vitest';
import { detailItems } from './error-details';

describe('detailItems', () => {
  it('驗證錯誤列出原因', () => {
    expect(detailItems({ errors: ['name 不可空白', 'phone 格式錯誤'] })).toEqual([
      { label: '原因', values: ['name 不可空白', 'phone 格式錯誤'] },
    ]);
  });

  it('重複資料列出代碼與名稱', () => {
    expect(detailItems({ candidates: [{ id: 'x', code: 'S0001', name: '陳小明' }] })).toEqual([
      { label: '可能重複的資料', values: ['S0001 陳小明'] },
    ]);
  });

  it('翻譯約束名稱與狀態，隱藏 ID 欄位', () => {
    expect(
      detailItems({
        constraint: 'sessions_teacher_no_overlap',
        status: 'WITHDRAWN',
        enrollmentId: 'abc',
      }),
    ).toEqual([
      { label: '違反的規則', values: ['老師同一時段只能上一堂課'] },
      { label: '目前狀態', values: ['已退班'] },
    ]);
  });

  it('唯一值重複時說明是哪個欄位', () => {
    expect(detailItems({ constraint: 'courses_code_key' })).toEqual([
      { label: '違反的規則', values: ['課程代碼已被使用'] },
    ]);
  });

  it('沒有 details 時回傳空陣列', () => {
    expect(detailItems(undefined)).toEqual([]);
  });
});
