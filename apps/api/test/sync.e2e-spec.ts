import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Offline & Cross-Device Synchronization (e2e)', () => {
  let ctx: TestContext;
  let token: string;
  let webDeviceId: string;
  let mobileDeviceId: string;
  let userSkillId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
    const server = ctx.app.getHttpServer();

    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'sync@10ksoat.test',
        password: 'Password123!',
        displayName: 'Sync User',
        device: { deviceIdentifier: 'web-sync-1', platform: 'WEB', name: 'Web' },
      })
      .expect(201);
    token = reg.body.data.tokens.accessToken;
    webDeviceId = reg.body.data.deviceId;

    const mobDev = await request(server)
      .post('/api/v1/users/me/devices')
      .set('authorization', `Bearer ${token}`)
      .send({ deviceIdentifier: 'android-sync-1', platform: 'ANDROID', name: 'Pixel' })
      .expect(201);
    mobileDeviceId = mobDev.body.data.id;

    const skill = await request(server)
      .post('/api/v1/skills')
      .set('authorization', `Bearer ${token}`)
      .send({ customName: 'Japanese Language', targetHours: 2000 })
      .expect(201);
    userSkillId = skill.body.data.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('pushes offline mutations idempotently, detects conflicts, and pulls deltas across devices', async () => {
    const server = ctx.app.getHttpServer();

    // Mobile pushes an offline session + journal + skill update
    const pushRes = await request(server)
      .post('/api/v1/sync/push')
      .set('authorization', `Bearer ${token}`)
      .send({
        deviceId: mobileDeviceId,
        mutations: [
          {
            clientMutationId: 'mut-session-1',
            operation: 'MANUAL_SESSION_CREATE',
            clientTimestamp: '2026-12-18T09:00:00.000Z',
            payload: {
              userSkillId,
              mode: 'FLOWTIME',
              startedAt: '2026-12-18T07:00:00.000Z',
              endedAt: '2026-12-18T08:00:00.000Z',
            },
          },
          {
            clientMutationId: 'mut-journal-1',
            operation: 'JOURNAL_CREATE',
            clientTimestamp: '2026-12-18T09:05:00.000Z',
            payload: {
              userSkillId,
              title: 'Kanji Review Offline',
              notes: 'Reviewed 50 N3 kanji offline.',
            },
          },
          {
            clientMutationId: 'mut-skill-conflict',
            operation: 'USER_SKILL_UPDATE',
            entityId: userSkillId,
            expectedVersion: 999, // stale version -> CONFLICT
            clientTimestamp: '2026-12-18T09:10:00.000Z',
            payload: { targetHours: 3000 },
          },
        ],
      })
      .expect(200);

    const receipts = pushRes.body.data.receipts;
    expect(receipts[0].status).toBe('APPLIED');
    expect(receipts[1].status).toBe('APPLIED');
    expect(receipts[2].status).toBe('CONFLICT');

    // Replay same mut-session-1 -> DUPLICATE receipt without double counting
    const replayRes = await request(server)
      .post('/api/v1/sync/push')
      .set('authorization', `Bearer ${token}`)
      .send({
        deviceId: mobileDeviceId,
        mutations: [
          {
            clientMutationId: 'mut-session-1',
            operation: 'MANUAL_SESSION_CREATE',
            clientTimestamp: '2026-12-18T09:00:00.000Z',
            payload: {
              userSkillId,
              mode: 'FLOWTIME',
              startedAt: '2026-12-18T07:00:00.000Z',
              endedAt: '2026-12-18T08:00:00.000Z',
            },
          },
        ],
      })
      .expect(200);
    expect(replayRes.body.data.receipts[0].status).toBe('DUPLICATE');

    // Web pulls deltas and receives Mobile's session, journal, and updated skill hours
    const pullRes = await request(server)
      .get(`/api/v1/sync/pull?deviceId=${webDeviceId}`)
      .set('authorization', `Bearer ${token}`)
      .expect(200);

    expect(pullRes.body.data.changes.focusSessions).toHaveLength(1);
    expect(pullRes.body.data.changes.journals).toHaveLength(1);
    expect(pullRes.body.data.changes.userSkills[0].totalFocusedSeconds).toBe(3600);

    // Subsequent pull from Web with no new mutations returns empty arrays
    const secondPull = await request(server)
      .get(`/api/v1/sync/pull?deviceId=${webDeviceId}`)
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(secondPull.body.data.changes.focusSessions).toHaveLength(0);
  });
});
