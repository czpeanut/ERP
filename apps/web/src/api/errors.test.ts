import { describe, expect, it } from 'vitest';
import { ApiError, toApiError, unwrap } from './errors';

const res = (status: number) => new Response(null, { status });

describe('api errors', () => {
  it('錯誤回應轉成 ApiError，保留後端訊息', () => {
    const body = {
      statusCode: 409,
      code: 'CONFLICT',
      message: '班級已額滿',
      details: { capacity: 20 },
    };
    expect(() => unwrap({ error: body, response: res(409) })).toThrow('班級已額滿');
    const err = toApiError(body);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('CONFLICT');
    expect(err.isConflict).toBe(true);
    expect(err.details).toEqual({ capacity: 20 });
  });

  it('網路錯誤顯示無法連線', () => {
    expect(toApiError(new TypeError('Failed to fetch')).message).toContain('無法連線');
  });

  it('成功時回傳資料', () => {
    expect(unwrap({ data: [1, 2], response: res(200) })).toEqual([1, 2]);
  });
});
