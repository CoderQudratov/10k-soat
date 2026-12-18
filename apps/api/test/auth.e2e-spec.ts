import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers/test-app.js';

describe('Auth & Security (e2e)', () => {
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

  it('registers, logs in, verifies email, resets password, and enforces validation', async () => {
    const server = ctx.app.getHttpServer();

    // Validation rejects invalid email and null fields
    await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: '123', displayName: null })
      .expect(400);

    // Register
    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@10ksoat.test',
        password: 'StrongPassword123!',
        displayName: 'Alice',
        timezone: 'Asia/Tashkent',
        device: {
          deviceIdentifier: 'web-alice-1',
          platform: 'WEB',
          name: 'Chrome Linux',
        },
      })
      .expect(201);

    expect(reg.body.data.user.email).toBe('alice@10ksoat.test');
    expect(reg.body.data.tokens.accessToken).toBeTruthy();
    expect(reg.body.data.tokens.refreshToken).toBeTruthy();
    expect(reg.headers['x-request-id']).toBeTruthy();

    // Duplicate email rejected with 409
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@10ksoat.test',
        password: 'StrongPassword123!',
        displayName: 'Alice 2',
      })
      .expect(409);

    // Confirm email verification
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: reg.body.data.verificationTokenPreview })
      .expect(200);

    // Wrong password rejected with 401
    await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'alice@10ksoat.test', password: 'WrongPassword!' })
      .expect(401);

    // Login returns 200
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'alice@10ksoat.test', password: 'StrongPassword123!' })
      .expect(200);

    const { accessToken, refreshToken } = login.body.data.tokens;

    // Access /users/me
    const me = await request(server)
      .get('/api/v1/users/me')
      .set('authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body.data.emailVerifiedAt).not.toBeNull();

    // Refresh rotation
    const refreshed = await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);
    const nextRefresh = refreshed.body.data.tokens.refreshToken;
    const nextAccess = refreshed.body.data.tokens.accessToken;
    expect(nextRefresh).not.toBe(refreshToken);

    // Reuse detection: replaying old refreshToken revokes entire token family
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Now even the rotated token & access token from that family are rejected
    await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: nextRefresh })
      .expect(401);

    await request(server)
      .get('/api/v1/users/me')
      .set('authorization', `Bearer ${nextAccess}`)
      .expect(401);

    // Password reset revokes old sessions and allows login with new password
    const resetReq = await request(server)
      .post('/api/v1/auth/password-reset/request')
      .send({ email: 'alice@10ksoat.test' })
      .expect(200);

    await request(server)
      .post('/api/v1/auth/password-reset/confirm')
      .send({
        token: resetReq.body.data.tokenPreview,
        newPassword: 'BrandNewPassword456!',
      })
      .expect(200);

    await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'alice@10ksoat.test', password: 'BrandNewPassword456!' })
      .expect(200);
  });

  it('enforces strict cross-user ownership isolation', async () => {
    const server = ctx.app.getHttpServer();

    const alice = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'alice2@test.dev', password: 'Password123!', displayName: 'Alice' })
      .expect(201);

    const bob = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'bob@test.dev', password: 'Password123!', displayName: 'Bob' })
      .expect(201);

    const aliceToken = alice.body.data.tokens.accessToken;
    const bobToken = bob.body.data.tokens.accessToken;

    const skillRes = await request(server)
      .post('/api/v1/skills')
      .set('authorization', `Bearer ${aliceToken}`)
      .send({ customName: 'Rust Systems', targetHours: 500 })
      .expect(201);

    const skillId = skillRes.body.data.id;

    // Bob cannot read, update, or delete Alice's skill
    await request(server)
      .get(`/api/v1/skills/${skillId}`)
      .set('authorization', `Bearer ${bobToken}`)
      .expect(404);

    await request(server)
      .patch(`/api/v1/skills/${skillId}`)
      .set('authorization', `Bearer ${bobToken}`)
      .send({ targetHours: 10 })
      .expect(404);

    await request(server)
      .delete(`/api/v1/skills/${skillId}`)
      .set('authorization', `Bearer ${bobToken}`)
      .expect(404);
  });
});
