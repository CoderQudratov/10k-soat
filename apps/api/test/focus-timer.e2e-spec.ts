import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Focus Timer Engine & Rollups (e2e)', () => {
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
        email: 'timer@10ksoat.test',
        password: 'Password123!',
        displayName: 'Timer Master',
        timezone: 'Asia/Tashkent',
        device: { deviceIdentifier: 'web-1', platform: 'WEB', name: 'Web' },
      })
      .expect(201);

    token = reg.body.data.tokens.accessToken;
    webDeviceId = reg.body.data.deviceId;

    const mobDev = await request(server)
      .post('/api/v1/users/me/devices')
      .set('authorization', `Bearer ${token}`)
      .send({ deviceIdentifier: 'ios-1', platform: 'IOS', name: 'iPhone' })
      .expect(201);
    mobileDeviceId = mobDev.body.data.id;

    const skill = await request(server)
      .post('/api/v1/skills')
      .set('authorization', `Bearer ${token}`)
      .send({ customName: 'Piano Performance', targetHours: 100 })
      .expect(201);
    userSkillId = skill.body.data.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('tracks accurate focused time excluding pauses/breaks, prevents concurrent sessions, supports device handoff, and updates rollups', async () => {
    const server = ctx.app.getHttpServer();
    const t0 = '2026-12-18T10:00:00.000Z';
    const t1 = '2026-12-18T10:25:00.000Z'; // +1500s focused
    const t2 = '2026-12-18T10:30:00.000Z'; // +300s break
    const t3 = '2026-12-18T10:45:00.000Z'; // +900s focused
    const t4 = '2026-12-18T10:50:00.000Z'; // +300s pause
    const t5 = '2026-12-18T11:20:00.000Z'; // +1800s focused -> total 4200s = 70m = 1.17h

    // Start on Web
    const started = await request(server)
      .post('/api/v1/focus-sessions/start')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'POMODORO',
        plannedDurationSeconds: 1500,
        deviceId: webDeviceId,
        idempotencyKey: 'idem-start-1',
        startedAt: t0,
      })
      .expect(201);

    const sessionId = started.body.data.id;

    // Idempotent replay returns same session
    const replay = await request(server)
      .post('/api/v1/focus-sessions/start')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'POMODORO',
        deviceId: webDeviceId,
        idempotencyKey: 'idem-start-1',
        startedAt: t0,
      })
      .expect(201);
    expect(replay.body.data.id).toBe(sessionId);

    // Starting a second session while one is active fails with 409 ACTIVE_SESSION_EXISTS
    const conflict = await request(server)
      .post('/api/v1/focus-sessions/start')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'DEEP_WORK',
        deviceId: mobileDeviceId,
        idempotencyKey: 'idem-start-2',
      })
      .expect(409);
    expect(conflict.body.error.code).toBe('ACTIVE_SESSION_EXISTS');
    expect(conflict.body.error.details.activeSessionId).toBe(sessionId);

    // Break interval (300s)
    await request(server)
      .post(`/api/v1/focus-sessions/${sessionId}/break/start`)
      .set('authorization', `Bearer ${token}`)
      .send({ deviceId: webDeviceId, occurredAt: t1 })
      .expect(200);

    await request(server)
      .post(`/api/v1/focus-sessions/${sessionId}/break/end`)
      .set('authorization', `Bearer ${token}`)
      .send({ deviceId: webDeviceId, occurredAt: t2 })
      .expect(200);

    // Pause on Web, Resume on Mobile (device handoff!)
    await request(server)
      .post(`/api/v1/focus-sessions/${sessionId}/pause`)
      .set('authorization', `Bearer ${token}`)
      .send({ deviceId: webDeviceId, occurredAt: t3 })
      .expect(200);

    const activeWhilePaused = await request(server)
      .get('/api/v1/focus-sessions/active')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(activeWhilePaused.body.data.id).toBe(sessionId);
    expect(activeWhilePaused.body.data.status).toBe('PAUSED');

    await request(server)
      .post(`/api/v1/focus-sessions/${sessionId}/resume`)
      .set('authorization', `Bearer ${token}`)
      .send({ deviceId: mobileDeviceId, occurredAt: t4 })
      .expect(200);

    // Complete session
    const completed = await request(server)
      .post(`/api/v1/focus-sessions/${sessionId}/complete`)
      .set('authorization', `Bearer ${token}`)
      .send({ deviceId: mobileDeviceId, completedAt: t5, notes: 'Focused scales & Bach' })
      .expect(200);

    const sess = completed.body.data.session;
    expect(sess.status).toBe('COMPLETED');
    expect(sess.focusedSeconds).toBe(4200);
    expect(sess.breakSeconds).toBe(300);
    expect(sess.pausedSeconds).toBe(300);
    expect(sess.interruptionCount).toBe(1);
    expect(sess.events.some((e: { eventType: string }) => e.eventType === 'DEVICE_SWITCHED')).toBe(true);

    // Verify UserSkill rollup
    const updatedSkill = await request(server)
      .get(`/api/v1/skills/${userSkillId}`)
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(updatedSkill.body.data.totalFocusedSeconds).toBe(4200);
    expect(updatedSkill.body.data.totalSessionsCount).toBe(1);
    expect(updatedSkill.body.data.mastery.milestonesReached).toContain(1);

    // Verify Achievement unlocked (SESSION_1 and HOURS_1)
    const achs = await request(server)
      .get('/api/v1/achievements')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    const unlockedCodes = achs.body.data
      .filter((a: { unlocked: boolean }) => a.unlocked)
      .map((a: { code: string }) => a.code);
    expect(unlockedCodes).toEqual(expect.arrayContaining(['SESSION_1', 'HOURS_1']));

    // Verify Notification created
    const notifs = await request(server)
      .get('/api/v1/notifications')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(notifs.body.data.unreadCount).toBeGreaterThanOrEqual(2);
  });

  it('rejects overlapping manual sessions and too-short completed sessions', async () => {
    const server = ctx.app.getHttpServer();

    // Log valid manual session
    await request(server)
      .post('/api/v1/focus-sessions/manual')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'CUSTOM',
        startedAt: '2026-12-18T08:00:00.000Z',
        endedAt: '2026-12-18T09:00:00.000Z',
        idempotencyKey: 'manual-1',
      })
      .expect(201);

    // Overlapping manual session rejected with 409
    await request(server)
      .post('/api/v1/focus-sessions/manual')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'CUSTOM',
        startedAt: '2026-12-18T08:30:00.000Z',
        endedAt: '2026-12-18T09:30:00.000Z',
        idempotencyKey: 'manual-overlap',
      })
      .expect(409);

    // Too-short (< 60s) session complete rejected with 422
    const shortStart = await request(server)
      .post('/api/v1/focus-sessions/start')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'STOPWATCH',
        idempotencyKey: 'short-1',
        startedAt: '2026-12-18T12:00:00.000Z',
      })
      .expect(201);

    await request(server)
      .post(`/api/v1/focus-sessions/${shortStart.body.data.id}/complete`)
      .set('authorization', `Bearer ${token}`)
      .send({ completedAt: '2026-12-18T12:00:20.000Z' })
      .expect(422);
  });
});
