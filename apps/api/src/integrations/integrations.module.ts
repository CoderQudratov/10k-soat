import {
  Injectable,
  Logger,
  Module,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../config/env.schema.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  async send(message: EmailMessage): Promise<{ delivered: boolean; provider: string }> {
    const provider = this.config.get('EMAIL_PROVIDER', { infer: true });
    const from = this.config.get('EMAIL_FROM', { infer: true });

    if (provider === 'resend') {
      const apiKey = this.config.get('RESEND_API_KEY', { infer: true });
      if (!apiKey) {
        this.logger.warn('EMAIL_PROVIDER=resend configured without RESEND_API_KEY; skipping delivery');
        return { delivered: false, provider };
      }
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!res.ok) {
        this.logger.error(`Resend delivery failed with HTTP ${res.status}`);
        return { delivered: false, provider };
      }
      return { delivered: true, provider };
    }

    if (provider === 'smtp') {
      const host = this.config.get('SMTP_HOST', { infer: true });
      if (!host) {
        this.logger.warn('EMAIL_PROVIDER=smtp configured without SMTP_HOST; skipping delivery');
        return { delivered: false, provider };
      }
      // SMTP transport adapter point (nodemailer can be plugged here when SMTP credentials are provisioned)
      this.logger.log({ provider: 'smtp', host, to: message.to, subject: message.subject }, 'SMTP email queued');
      return { delivered: false, provider };
    }

    this.logger.log({ provider: 'log', from, to: message.to, subject: message.subject }, 'Email dispatched (log adapter)');
    return { delivered: true, provider: 'log' };
  }
}

export interface PushMessage {
  pushTokens: string[];
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  async send(message: PushMessage): Promise<{ deliveredCount: number; provider: string }> {
    const provider = this.config.get('PUSH_PROVIDER', { infer: true });
    if (message.pushTokens.length === 0) {
      return { deliveredCount: 0, provider };
    }

    if (provider === 'expo') {
      const accessToken = this.config.get('EXPO_ACCESS_TOKEN', { infer: true });
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(
          message.pushTokens.map((to) => ({
            to,
            title: message.title,
            body: message.body,
            data: message.data,
          })),
        ),
      });
      if (!res.ok) {
        this.logger.error(`Expo push failed with HTTP ${res.status}`);
        return { deliveredCount: 0, provider };
      }
      return { deliveredCount: message.pushTokens.length, provider };
    }

    this.logger.log(
      { provider: 'log', tokenCount: message.pushTokens.length, title: message.title },
      'Push notification dispatched (log adapter)',
    );
    return { deliveredCount: message.pushTokens.length, provider: 'log' };
  }
}

@Injectable()
export class ErrorMonitoringService {
  private readonly logger = new Logger(ErrorMonitoringService.name);

  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  captureException(err: unknown, context?: Record<string, unknown>): void {
    const dsn = this.config.get('SENTRY_DSN', { infer: true });
    if (dsn) {
      this.logger.error({ err, context, sentryConfigured: true }, 'Captured unhandled exception');
    } else {
      this.logger.error({ err, context }, 'Captured unhandled exception');
    }
  }
}

@Module({
  providers: [EmailService, PushService, ErrorMonitoringService],
  exports: [EmailService, PushService, ErrorMonitoringService],
})
export class IntegrationsModule {}
