import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { LoggerModule } from 'nestjs-pino';
import { AchievementsModule } from './achievements/achievements.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { RATE_LIMIT_OPTIONS, RateLimitGuard } from './common/rate-limit.guard.js';
import { type AppEnv, validateEnv } from './config/env.schema.js';
import { FocusSessionsModule } from './focus-sessions/focus-sessions.module.js';
import { GoalsModule } from './goals/goals.module.js';
import { HealthModule } from './health/health.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { JournalModule } from './journal/journal.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.service.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SkillsModule } from './skills/skills.module.js';
import { StreaksModule } from './streaks/streaks.module.js';
import { SyncModule } from './sync/sync.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['../../.env', '.env'],
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'],
          autoLogging: config.get('NODE_ENV', { infer: true }) !== 'test',
        },
      }),
    }),
    TerminusModule,
    PrismaModule,
    IntegrationsModule,
    HealthModule,
    AuthModule,
    UsersModule,
    ProfilesModule,
    SettingsModule,
    SkillsModule,
    GoalsModule,
    FocusSessionsModule,
    JournalModule,
    AnalyticsModule,
    CalendarModule,
    StreaksModule,
    AchievementsModule,
    NotificationsModule,
    TasksModule,
    SyncModule,
  ],
  providers: [
    {
      provide: RATE_LIMIT_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        ttlMs: config.get('THROTTLE_TTL_MS', { infer: true }),
        limit: config.get('THROTTLE_LIMIT', { infer: true }),
      }),
    },
    RateLimitGuard,
    { provide: APP_GUARD, useExisting: RateLimitGuard },
  ],
})
export class AppModule {}
