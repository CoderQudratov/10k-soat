import { Inject, Injectable, Optional } from '@nestjs/common';
import { randomBytes, scrypt as scryptCb, type ScryptOptions, timingSafeEqual } from 'node:crypto';

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export interface PasswordHasherOptions {
  cost?: number;
}

export const PASSWORD_HASHER_OPTIONS = 'PASSWORD_HASHER_OPTIONS';

@Injectable()
export class PasswordHasherService {
  private readonly cost: number;
  private readonly dummyHash: string;

  constructor(@Optional() @Inject(PASSWORD_HASHER_OPTIONS) options?: PasswordHasherOptions) {
    this.cost = options?.cost ?? 16384;
    // Precomputed dummy scrypt hash used for constant-time rejection of unknown emails
    const salt = '00112233445566778899aabbccddeeff';
    this.dummyHash = `scrypt:${this.cost}:8:1:${salt}:${'0'.repeat(128)}`;
  }

  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const key = await scryptAsync(password, salt, 64, {
      N: this.cost,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    });
    return `scrypt:${this.cost}:8:1:${salt}:${key.toString('hex')}`;
  }

  async verify(password: string, storedHash?: string | null): Promise<boolean> {
    const target = storedHash && storedHash.startsWith('scrypt:') ? storedHash : this.dummyHash;
    const parts = target.split(':');
    if (parts.length !== 6) {
      return false;
    }
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = parts[4]!;
    const expectedHex = parts[5]!;

    const derived = await scryptAsync(password, salt, 64, {
      N,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    const matches = timingSafeEqual(derived, expected);
    return Boolean(storedHash) && matches;
  }
}
