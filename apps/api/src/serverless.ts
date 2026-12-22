import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

type ExpressHandler = (req: unknown, res: unknown) => void;

let cachedHandler: Promise<ExpressHandler> | null = null;

async function createHandler(): Promise<ExpressHandler> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  configureApp(app);
  await app.init();
  return app.getHttpAdapter().getInstance() as ExpressHandler;
}

/**
 * Serverless entry (Vercel Functions). Boots the same Nest application as `main.ts`
 * once per warm instance and reuses it across invocations. Local development keeps
 * using `main.ts` + `app.listen()`.
 */
export function getServerlessHandler(): Promise<ExpressHandler> {
  if (!cachedHandler) {
    cachedHandler = createHandler().catch((err: unknown) => {
      cachedHandler = null;
      throw err;
    });
  }
  return cachedHandler;
}
