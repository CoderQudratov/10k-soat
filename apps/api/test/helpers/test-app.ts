import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PasswordHasherService } from '../../src/auth/password-hasher.service.js';
import { RATE_LIMIT_OPTIONS, RateLimitGuard } from '../../src/common/rate-limit.guard.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  resetDatabase: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(options?: {
  enableThrottler?: boolean;
  throttleLimit?: number;
}): Promise<TestContext> {
  const builder = Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PasswordHasherService)
    .useValue(new PasswordHasherService({ cost: 1024 }));

  if (!options?.enableThrottler) {
    builder.overrideProvider(RateLimitGuard).useValue({ canActivate: () => true });
  } else if (options.throttleLimit !== undefined) {
    builder.overrideProvider(RATE_LIMIT_OPTIONS).useValue({
      ttlMs: 60000,
      limit: options.throttleLimit,
    });
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  const prisma = app.get(PrismaService);
  await ensureReferenceSeeds(prisma);

  const resetDatabase = async () => {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "sync_mutation_logs",
        "sync_cursors",
        "audit_logs",
        "notifications",
        "user_achievements",
        "streaks",
        "daily_skill_activities",
        "daily_activities",
        "practice_journals",
        "practice_tasks",
        "focus_session_events",
        "focus_sessions",
        "mastery_goals",
        "user_skills",
        "devices",
        "user_settings",
        "user_profiles",
        "verification_tokens",
        "auth_sessions",
        "auth_accounts",
        "users"
      RESTART IDENTITY CASCADE;
    `);
    await prisma.skill.deleteMany({ where: { isSystem: false } });
    await ensureReferenceSeeds(prisma);
  };

  return {
    app,
    prisma,
    resetDatabase,
    close: async () => {
      await app.close();
    },
  };
}

async function ensureReferenceSeeds(prisma: PrismaService) {
  const cat = await prisma.skillCategory.upsert({
    where: { slug: 'software-engineering' },
    update: {},
    create: {
      slug: 'software-engineering',
      name: 'Software Engineering',
      displayOrder: 1,
    },
  });

  await prisma.skill.upsert({
    where: { slug: 'typescript-engineering' },
    update: { isSystem: true, categoryId: cat.id },
    create: {
      slug: 'typescript-engineering',
      name: 'TypeScript Engineering',
      categoryId: cat.id,
      isSystem: true,
    },
  });

  const achSeeds = [
    {
      code: 'SESSION_1',
      name: 'First Step',
      description: 'Complete your first focused practice session.',
      category: 'SESSIONS' as const,
      thresholdValue: 1,
    },
    {
      code: 'HOURS_1',
      name: 'First Hour',
      description: 'Log 1 hour of focused deliberate practice.',
      category: 'HOURS' as const,
      thresholdValue: 1,
    },
    {
      code: 'JOURNAL_1',
      name: 'Reflective Mind',
      description: 'Write your first practice journal entry.',
      category: 'JOURNAL' as const,
      thresholdValue: 1,
    },
  ];

  for (const ach of achSeeds) {
    await prisma.achievement.upsert({
      where: { code: ach.code },
      update: {},
      create: ach,
    });
  }
}
