import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Health, Swagger OpenAPI & Rate Limiting (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('serves /health, /health/ready, and /docs-json OpenAPI spec', async () => {
    const server = ctx.app.getHttpServer();

    const live = await request(server).get('/health').expect(200);
    expect(live.body.data.status).toBe('ok');

    const ready = await request(server).get('/health/ready').expect(200);
    expect(ready.body.data.status).toBe('ok');

    const docs = await request(server).get('/docs-json').expect(200);
    expect(docs.body.openapi).toBe('3.0.0');
    expect(docs.body.paths['/api/v1/focus-sessions/start']).toBeDefined();
  });

  it('enforces global rate limiting when threshold is exceeded', async () => {
    const throttledCtx = await createTestApp({ enableThrottler: true, throttleLimit: 2 });

    try {
      const server = throttledCtx.app.getHttpServer();
      await request(server).get('/health').expect(200);
      await request(server).get('/health').expect(200);
      await request(server).get('/health').expect(429);
    } finally {
      await throttledCtx.close();
    }
  });
});
