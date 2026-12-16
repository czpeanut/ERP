import 'reflect-metadata';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { SwaggerModule } from '@nestjs/swagger';
import { buildOpenApi, createApp } from './app.factory';

loadEnv({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

async function bootstrap() {
  const app = await createApp();
  if (process.env.NODE_ENV !== 'production') {
    SwaggerModule.setup('docs', app, buildOpenApi(app));
  }
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3001);
  await app.listen(port);
}

void bootstrap();
