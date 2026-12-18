import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Skills & Mastery Goals (e2e)', () => {
  let ctx: TestContext;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
    const reg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'skills@10ksoat.test',
        password: 'Password123!',
        displayName: 'Skill Builder',
      })
      .expect(201);
    token = reg.body.data.tokens.accessToken;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('lists categories & catalog, creates custom/catalog skills, customizes targets, and tracks goals', async () => {
    const server = ctx.app.getHttpServer();

    const cats = await request(server).get('/api/v1/skills/categories').expect(200);
    expect(cats.body.data.length).toBeGreaterThan(0);

    const catalog = await request(server)
      .get('/api/v1/skills/catalog?q=TypeScript')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(catalog.body.data.length).toBeGreaterThan(0);

    const tsCatalogId = catalog.body.data[0].id;

    // Create tracked skill from catalog with default 10,000h target
    const s1 = await request(server)
      .post('/api/v1/skills')
      .set('authorization', `Bearer ${token}`)
      .send({ skillId: tsCatalogId })
      .expect(201);
    expect(s1.body.data.targetHours).toBe(10000);
    expect(s1.body.data.mastery.currentLevel).toBe(1);

    // Customize target hours to 500h
    const updated = await request(server)
      .patch(`/api/v1/skills/${s1.body.data.id}`)
      .set('authorization', `Bearer ${token}`)
      .send({ targetHours: 500, customName: 'TypeScript Backend' })
      .expect(200);
    expect(updated.body.data.targetHours).toBe(500);
    expect(updated.body.data.displayName).toBe('TypeScript Backend');

    // Create daily goal
    const goal = await request(server)
      .post('/api/v1/goals')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId: s1.body.data.id,
        title: 'Daily 60m TypeScript',
        type: 'DAILY',
        targetMinutes: 60,
      })
      .expect(201);

    const progress = await request(server)
      .get('/api/v1/goals/progress')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(progress.body.data).toHaveLength(1);
    expect(progress.body.data[0].id).toBe(goal.body.data.id);
    expect(progress.body.data[0].progress.targetMinutes).toBe(60);

    // Soft-delete skill returns 204 and hides from active list
    await request(server)
      .delete(`/api/v1/skills/${s1.body.data.id}`)
      .set('authorization', `Bearer ${token}`)
      .expect(204);

    const listAfterDelete = await request(server)
      .get('/api/v1/skills')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(listAfterDelete.body.data).toHaveLength(0);
  });
});
