import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'vitest/config';

const testEnvPath = resolve(import.meta.dirname, '../../.env.test');
const testEnv: Record<string, string> = {};
if (existsSync(testEnvPath)) {
  const parsed = loadEnv({ path: testEnvPath });
  if (parsed.parsed) {
    Object.assign(testEnv, parsed.parsed);
  }
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
    env: testEnv,
  },
});
