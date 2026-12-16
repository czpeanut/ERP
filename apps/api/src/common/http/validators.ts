import { applyDecorators } from '@nestjs/common';
import { IsInt, Matches, Max, Min } from 'class-validator';

/** 台北日期字串 `YYYY-MM-DD`（不含時間），用於開班日、營業日、生效日等。 */
export const IsTaipeiDate = () =>
  applyDecorators(
    Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, {
      message: '$property 必須是 YYYY-MM-DD 格式',
    }),
  );

/** 新台幣金額：整數元，不可為負數（需要負數的欄位請另外處理）。 */
export const IsTwdAmount = () =>
  applyDecorators(IsInt({ message: '$property 必須是整數元' }), Min(0), Max(100_000_000));

/** 台北時間午夜起算的分鐘數，0–1440。 */
export const IsMinuteOfDay = () => applyDecorators(IsInt(), Min(0), Max(1440));
