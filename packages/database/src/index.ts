import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

export function createPgPoolAndAdapter(connectionString?: string): {
  pool: Pool;
  adapter: PrismaPg;
} {
  const url = connectionString ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL must be defined before instantiating PrismaClient');
  }
  // Serverless instances should keep few connections (Neon pooler multiplexes them).
  const poolMax = Number(process.env.PG_POOL_MAX) || 15;
  const pool = new Pool({
    connectionString: url,
    max: poolMax,
  });
  const adapter = new PrismaPg(pool);
  return { pool, adapter };
}

export function createPrismaClient(connectionString?: string): PrismaClient {
  const { adapter } = createPgPoolAndAdapter(connectionString);
  return new PrismaClient({ adapter });
}
