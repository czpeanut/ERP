import type { INestApplication, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ErrorResponseDto } from './common/http/error-response.dto';

export async function createApp(
  logger: LogLevel[] | false = ['error', 'warn', 'log'],
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger });
  app.enableCors({ origin: corsOrigin(), credentials: true });
  app.enableShutdownHooks();
  return app;
}

/**
 * 允許的前端網址（CORS，帶 cookie）。WEB_ORIGIN 以逗號分隔多個網址。
 * 正式環境一定要設定：沒設定時開發環境允許任何來源，但正式環境這樣會讓任何網站都能帶著使用者的登入呼叫 API。
 */
export function corsOrigin(env: NodeJS.ProcessEnv = process.env): string[] | true {
  const origins = (env.WEB_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
  if (origins.length > 0) return origins;
  if (env.NODE_ENV === 'production') {
    throw new Error('正式環境必須設定 WEB_ORIGIN（允許的前端網址，多個以逗號分隔）');
  }
  return true;
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('補習班 ERP API')
    .setVersion('0.1.0')
    .setDescription(
      '分校層級的 API 需帶 x-branch-id 標頭。以 POST /auth/login 登入，Session 存在 erp_session cookie。',
    )
    .addSecurity('session', { type: 'apiKey', in: 'cookie', name: 'erp_session' })
    .build();
  return SwaggerModule.createDocument(app, config, { extraModels: [ErrorResponseDto] });
}
