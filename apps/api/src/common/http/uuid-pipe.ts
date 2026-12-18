import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';
import { ErrorCode } from '@erp/shared';

/** 路徑參數的 UUID 驗證，錯誤訊息用繁體中文。 */
export const uuidPipe = new ParseUUIDPipe({
  exceptionFactory: () =>
    new BadRequestException({ code: ErrorCode.VALIDATION_FAILED, message: 'ID 格式錯誤' }),
});
