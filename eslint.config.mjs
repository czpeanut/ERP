import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/generated/**',
      'apps/web/src/api/schema.d.ts',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // 金額必須是整數：禁止 parseFloat，避免浮點數金額混進帳務。
      'no-restricted-globals': [
        'error',
        { name: 'parseFloat', message: '金額請用整數，見 packages/shared/money' },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Number',
          property: 'parseFloat',
          message: '金額請用整數，見 packages/shared/money',
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // 跨模組不可直接 import 其他模組的內部檔案，只能透過該模組匯出的 service。
    files: ['apps/api/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../billing/*/**',
                '../../billing/*/**',
                '../scheduling/*/**',
                '../../scheduling/*/**',
                '../payroll/*/**',
                '../../payroll/*/**',
                '../core/*/**',
                '../../core/*/**',
                '../books/*/**',
                '../../books/*/**',
                '../ops/*/**',
                '../../ops/*/**',
              ],
              message:
                '跨模組請 import 該模組根目錄匯出的 service（例如 ../billing/billing.service），不要 import 內部檔案',
            },
          ],
          paths: [
            {
              name: '@nestjs/event-emitter',
              message:
                '請用 common/events 的 DomainEventBus 與 @OnDomainEvent（@OnEvent 預設會吞掉錯誤，交易不會回復）',
            },
          ],
        },
      ],
    },
  },
  {
    // 只有 common/events 可以直接使用 @nestjs/event-emitter
    files: ['apps/api/src/common/events/**/*.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
);
