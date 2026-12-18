import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
  });
  const document = configureApp(app);
  const outPath = resolve(process.cwd(), '../../docs/openapi.json');
  writeFileSync(outPath, JSON.stringify(document, null, 2) + '\n', 'utf8');
  await app.close();
  console.log(`Exported OpenAPI specification to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
