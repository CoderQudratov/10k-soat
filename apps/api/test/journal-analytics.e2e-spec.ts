import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Journal, Analytics, Calendar, Streaks & Notifications (e2e)', () => {
  let ctx: TestContext;
  let token: string;
  let userSkillId: string;
  let sessionId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await ctx.resetDatabase();
    const server = ctx.app.getHttpServer();

    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'analytics@10ksoat.test',
        password: 'Password123!',
        displayName: 'Analyst',
        timezone: 'UTC',
      })
      .expect(201);
    token = reg.body.data.tokens.accessToken;

    const skill = await request(server)
      .post('/api/v1/skills')
      .set('authorization', `Bearer ${token}`)
      .send({ customName: 'Algorithms', targetHours: 1000 })
      .expect(201);
    userSkillId = skill.body.data.id;

    const manual = await request(server)
      .post('/api/v1/focus-sessions/manual')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        mode: 'DEEP_WORK',
        startedAt: '2026-12-18T10:00:00.000Z',
        endedAt: '2026-12-18T11:00:00.000Z',
        idempotencyKey: 'analytics-manual-1',
      })
      .expect(201);
    sessionId = manual.body.data.session.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('creates/updates/deletes journal entries and serves analytics, calendar, streaks, and notifications', async () => {
    const server = ctx.app.getHttpServer();

    const journal = await request(server)
      .post('/api/v1/journal')
      .set('authorization', `Bearer ${token}`)
      .send({
        userSkillId,
        focusSessionId: sessionId,
        title: 'Dynamic Programming Breakthrough',
        notes: 'Solved 4 knapsack variations cleanly.',
        outcomes: 'Mastered state compression.',
        moodRating: 5,
        energyRating: 4,
        tags: ['dp', 'algorithms'],
      })
      .expect(201);
    const journalId = journal.body.data.id;

    // Duplicate 1:1 session journal rejected with 409
    await request(server)
      .post('/api/v1/journal')
      .set('authorization', `Bearer ${token}`)
      .send({
        focusSessionId: sessionId,
        title: 'Duplicate',
        notes: 'Should fail',
      })
      .expect(409);

    // Filter journal by tag
    const list = await request(server)
      .get('/api/v1/journal?tag=dp')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(list.body.data).toHaveLength(1);

    // Analytics overview
    const overview = await request(server)
      .get('/api/v1/analytics/overview')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(overview.body.data.totalFocusedSeconds).toBe(3600);
    expect(overview.body.data.totalJournalEntries).toBe(1);

    // Skill analytics & trends
    const skillStats = await request(server)
      .get(`/api/v1/analytics/skills/${userSkillId}`)
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(skillStats.body.data.modeDistribution[0].mode).toBe('DEEP_WORK');

    const trends = await request(server)
      .get('/api/v1/analytics/trends?days=7')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(trends.body.data.series).toHaveLength(7);

    // Calendar heatmap & day detail
    const heatmap = await request(server)
      .get('/api/v1/calendar/heatmap?from=2026-12-01&to=2026-12-31')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(heatmap.body.data.days.some((d: { date: string }) => d.date === '2026-12-18')).toBe(true);

    const dayDetail = await request(server)
      .get('/api/v1/calendar/day/2026-12-18')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(dayDetail.body.data.summary.totalFocusedSeconds).toBe(3600);

    // Streaks
    const streaks = await request(server)
      .get('/api/v1/streaks')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(streaks.body.data.global.longestStreak).toBeGreaterThanOrEqual(1);

    // Notifications read-all
    await request(server)
      .post('/api/v1/notifications/read-all')
      .set('authorization', `Bearer ${token}`)
      .expect(200);

    const notifsAfter = await request(server)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('authorization', `Bearer ${token}`)
      .expect(200);
    expect(notifsAfter.body.data.unreadCount).toBe(0);

    // Soft-delete journal entry
    await request(server)
      .delete(`/api/v1/journal/${journalId}`)
      .set('authorization', `Bearer ${token}`)
      .expect(204);
  });
});
