import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Tasks & Work Planner + Sync (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function registerUser(email: string) {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email, password: 'StrongPassword123!', displayName: email.split('@')[0] })
      .expect(201);
    return res.body.data.tokens.accessToken as string;
  }

  it('supports CRUD, filtering, completion toggle, ownership isolation, and offline sync', async () => {
    const server = ctx.app.getHttpServer();
    const tokenA = await registerUser('planner-a@example.com');
    const tokenB = await registerUser('planner-b@example.com');

    // Create a skill for User A
    const catalog = await request(server)
      .get('/api/v1/skills/catalog')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const skillRes = await request(server)
      .post('/api/v1/skills')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ skillId: catalog.body.data[0].id, targetHours: 10000 })
      .expect(201);
    const userSkillId = skillRes.body.data.id as string;

    // Create planned task + backlog task
    const todayTask = await request(server)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Ship planner module',
        description: 'End-to-end API and UI',
        userSkillId,
        priority: 'HIGH',
        plannedDate: '2026-12-23',
        estimatedMinutes: 50,
      })
      .expect(201);
    const taskId = todayTask.body.data.id as string;
    expect(todayTask.body.data.plannedDate).toBe('2026-12-23');
    expect(todayTask.body.data.version).toBe(1);

    await request(server)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Backlog reading', priority: 'LOW' })
      .expect(201);

    // Filter by plannedDate
    const filtered = await request(server)
      .get('/api/v1/tasks?plannedDate=2026-12-23')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].title).toBe('Ship planner module');

    // Strict ownership isolation
    await request(server)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(server)
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'DONE' })
      .expect(404);
    await request(server)
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Toggle DONE sets completedAt & increments version
    const completed = await request(server)
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'DONE' })
      .expect(200);
    expect(completed.body.data.completedAt).toBeTruthy();
    expect(completed.body.data.version).toBe(2);

    // Register device for offline sync
    const dev = await request(server)
      .post('/api/v1/users/me/devices')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ deviceIdentifier: 'planner-dev-1', platform: 'IOS', name: 'iPhone 16' })
      .expect(201);
    const deviceId = dev.body.data.id as string;

    // Sync push: TASK_CREATE, stale TASK_UPDATE conflict, TASK_DELETE
    const syncPush = await request(server)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        deviceId,
        mutations: [
          {
            clientMutationId: 'task-create-mut-1',
            operation: 'TASK_CREATE',
            clientTimestamp: '2026-12-23T01:00:00.000Z',
            payload: {
              title: 'Offline Mobile Task',
              priority: 'URGENT',
              plannedDate: '2026-12-23',
              estimatedMinutes: 25,
            },
          },
          {
            clientMutationId: 'task-stale-upd-1',
            operation: 'TASK_UPDATE',
            entityId: taskId,
            expectedVersion: 1,
            clientTimestamp: '2026-12-23T01:01:00.000Z',
            payload: { status: 'TODO' },
          },
        ],
      })
      .expect(200);

    expect(syncPush.body.data.receipts[0].status).toBe('APPLIED');
    expect(syncPush.body.data.receipts[1].status).toBe('CONFLICT');
    const syncedTaskId = syncPush.body.data.receipts[0].serverEntityId as string;

    // Sync pull returns tasks delta
    const pull = await request(server)
      .get(`/api/v1/sync/pull?deviceId=${deviceId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(pull.body.data.changes.tasks.some((t: { id: string }) => t.id === syncedTaskId)).toBe(
      true,
    );

    // Sync push TASK_DELETE
    const delPush = await request(server)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        deviceId,
        mutations: [
          {
            clientMutationId: 'task-del-mut-1',
            operation: 'TASK_DELETE',
            entityId: syncedTaskId,
            clientTimestamp: '2026-12-23T01:02:00.000Z',
            payload: {},
          },
        ],
      })
      .expect(200);
    expect(delPush.body.data.receipts[0].status).toBe('APPLIED');

    await request(server)
      .get(`/api/v1/tasks/${syncedTaskId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
  });
});
