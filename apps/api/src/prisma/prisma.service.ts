import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPgPoolAndAdapter, PrismaClient } from '@10k-soat/database';
import type { AppEnv } from '../config/env.schema.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly pool: ReturnType<typeof createPgPoolAndAdapter>['pool'];

  constructor(config: ConfigService<AppEnv, true>) {
    const url = config.get('DATABASE_URL', { infer: true });
    const { pool, adapter } = createPgPoolAndAdapter(url);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
