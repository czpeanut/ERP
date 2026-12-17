import { describe, expect, it } from 'vitest';
import { corsOrigin } from './app.factory';

describe('corsOrigin', () => {
  it('使用 WEB_ORIGIN 列出的網址（去掉空白與空項目）', () => {
    expect(
      corsOrigin({
        WEB_ORIGIN: 'https://erp.example.tw, https://admin.example.tw,',
        NODE_ENV: 'production',
      }),
    ).toEqual(['https://erp.example.tw', 'https://admin.example.tw']);
  });

  it('開發環境沒設定時允許任何來源', () => {
    expect(corsOrigin({ NODE_ENV: 'development' })).toBe(true);
    expect(corsOrigin({})).toBe(true);
  });

  it('正式環境沒設定時拒絕啟動', () => {
    expect(() => corsOrigin({ NODE_ENV: 'production' })).toThrow(/WEB_ORIGIN/);
    expect(() => corsOrigin({ NODE_ENV: 'production', WEB_ORIGIN: ' , ' })).toThrow(/WEB_ORIGIN/);
  });
});
