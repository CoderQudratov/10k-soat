import { describe, expect, it } from 'vitest';
import { PasswordHasherService } from './password-hasher.service.js';

describe('PasswordHasherService', () => {
  const hasher = new PasswordHasherService({ cost: 1024 });

  it('hashes and verifies matching passwords', async () => {
    const hash = await hasher.hash('StrongPassword123!');
    expect(hash.startsWith('scrypt:1024:')).toBe(true);
    expect(await hasher.verify('StrongPassword123!', hash)).toBe(true);
    expect(await hasher.verify('WrongPassword123!', hash)).toBe(false);
  });

  it('returns false safely when storedHash is null or undefined (dummy hash path)', async () => {
    expect(await hasher.verify('any-password', null)).toBe(false);
    expect(await hasher.verify('any-password', undefined)).toBe(false);
  });
});
