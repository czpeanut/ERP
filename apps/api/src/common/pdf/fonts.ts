import { join } from 'node:path';

/**
 * 收據等 PDF 使用的繁體中文字型（Noto Sans TC Regular，SIL OFL 1.1，授權見 assets/fonts/OFL.txt）。
 * 編譯後在 dist/common/pdf/，原始碼在 src/common/pdf/，兩者到套件根目錄的層數相同。
 * 可用環境變數 PDF_FONT_PATH 改用其他字型檔。
 */
export function cjkFontPath(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.PDF_FONT_PATH ||
    join(__dirname, '..', '..', '..', 'assets', 'fonts', 'NotoSansTC-Regular.ttf')
  );
}
