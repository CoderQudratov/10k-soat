import {
  type INestApplication,
  StandardSchemaValidationPipe,
  VERSION_NEUTRAL,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { requestIdMiddleware } from './common/request-id.middleware.js';
import { ResponseEnvelopeInterceptor } from './common/response-envelope.interceptor.js';
import type { AppEnv } from './config/env.schema.js';
import { ErrorMonitoringService } from './integrations/integrations.module.js';

export function buildSwaggerDocument(app: INestApplication) {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('10K SOAT API')
    .setDescription(
      'Cross-platform skill mastery and deliberate practice tracking platform API. 10,000 hours is a customizable tracking benchmark.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}

export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService<AppEnv, true>);
  const errorMonitoring = app.get(ErrorMonitoringService, { strict: false });

  app.enableShutdownHooks();
  app.use(requestIdMiddleware);
  app.use(helmet());
  app.useBodyParser('json', { limit: '100kb' });

  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  if (trustProxy > 0) {
    app.set('trust proxy', trustProxy);
  }

  const corsOrigins = config
    .get('CORS_ORIGINS', { infer: true })
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });

  app.setGlobalPrefix('api', {
    exclude: ['health', 'health/ready', 'docs', 'docs-json'],
  });
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: ['1', VERSION_NEUTRAL],
  });

  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());
  app.useGlobalFilters(new HttpErrorFilter(errorMonitoring));

  const document = buildSwaggerDocument(app);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs-json',
  });

  return document;
}
