import { Global, Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AllExceptionsFilter } from './all-exceptions.filter';

/**
 * 全域的請求驗證與錯誤格式。註冊為 APP_PIPE / APP_FILTER，
 * 因此在測試（Test.createTestingModule）中也會生效。
 */
@Global()
@Module({
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true, // 去掉 DTO 未宣告的欄位
        forbidNonWhitelisted: true, // 帶了未宣告的欄位直接 400
        transform: true, // 轉成 DTO 類別，套用預設值與型別轉換
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class HttpModule {}
