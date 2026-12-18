import type {
  ConfirmEmailVerificationDto,
  ConfirmPasswordResetDto,
  DeviceInput,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  RegisterDto,
  RequestEmailVerificationDto,
  RequestPasswordResetDto,
} from '@10k-soat/contracts';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AppEnv } from '../config/env.schema.js';
import { EmailService } from '../integrations/integrations.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordHasherService } from './password-hasher.service.js';

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly hasher: PasswordHasherService,
    private readonly emailService: EmailService,
  ) {}

  private sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private generateOpaqueToken(): string {
    return randomBytes(48).toString('base64url');
  }

  private async upsertDeviceIfProvided(
    userId: string,
    device?: DeviceInput,
  ): Promise<string | null> {
    if (!device) return null;
    const saved = await this.prisma.device.upsert({
      where: {
        userId_deviceIdentifier: {
          userId,
          deviceIdentifier: device.deviceIdentifier,
        },
      },
      update: {
        platform: device.platform,
        name: device.name,
        appVersion: device.appVersion,
        pushToken: device.pushToken,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        deviceIdentifier: device.deviceIdentifier,
        platform: device.platform,
        name: device.name,
        appVersion: device.appVersion,
        pushToken: device.pushToken,
      },
    });
    return saved.id;
  }

  private async issueSessionTokens(
    user: { id: string; email: string; role: 'USER' | 'ADMIN' },
    deviceId: string | null,
    meta: RequestMetadata,
    tokenFamily?: string,
  ) {
    const refreshTtl = this.config.get('JWT_REFRESH_TTL_SECONDS', { infer: true });
    const accessTtl = this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
    const rawRefresh = this.generateOpaqueToken();
    const refreshHash = this.sha256(rawRefresh);
    const expiresAt = new Date(Date.now() + refreshTtl * 1000);

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        deviceId,
        refreshTokenHash: refreshHash,
        tokenFamily: tokenFamily ?? randomUUID(),
        userAgent: meta.userAgent?.slice(0, 512),
        ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt,
      },
    });

    const accessToken = await this.jwt.signAsync(
      {
        sub: user.id,
        sid: session.id,
        role: user.role,
        email: user.email,
        type: 'access',
      },
      {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        expiresIn: accessTtl,
      },
    );

    return {
      sessionId: session.id,
      tokens: {
        accessToken,
        refreshToken: rawRefresh,
      },
    };
  }

  async register(dto: RegisterDto, meta: RequestMetadata) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await this.hasher.hash(dto.password);
    const rawVerificationToken = this.generateOpaqueToken();
    const verificationHash = this.sha256(rawVerificationToken);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          authAccounts: {
            create: {
              provider: 'EMAIL',
              providerAccountId: dto.email,
            },
          },
          profile: {
            create: {
              displayName: dto.displayName,
              timezone: dto.timezone,
            },
          },
          settings: {
            create: {},
          },
          streaks: {
            create: {
              currentStreak: 0,
              longestStreak: 0,
            },
          },
          verificationTokens: {
            create: {
              type: 'EMAIL_VERIFICATION',
              tokenHash: verificationHash,
              expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
            },
          },
        },
        include: {
          profile: true,
          settings: true,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: created.id,
          action: 'USER_REGISTERED',
          entityType: 'User',
          entityId: created.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      return created;
    });

    const deviceId = await this.upsertDeviceIfProvided(user.id, dto.device);
    const issued = await this.issueSessionTokens(
      { id: user.id, email: user.email, role: user.role },
      deviceId,
      meta,
    );

    await this.emailService.send({
      to: user.email,
      subject: 'Verify your 10K SOAT account',
      text: `Your email verification token: ${rawVerificationToken}`,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        emailVerifiedAt: user.emailVerifiedAt,
        profile: user.profile,
        settings: user.settings,
      },
      deviceId,
      tokens: issued.tokens,
      // Returned in non-production for automated tests/local verification only
      ...(this.config.get('NODE_ENV', { infer: true }) !== 'production'
        ? { verificationTokenPreview: rawVerificationToken }
        : {}),
    };
  }

  async login(dto: LoginDto, meta: RequestMetadata) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { profile: true, settings: true },
    });

    const validPassword = await this.hasher.verify(dto.password, user?.passwordHash);
    if (!user || !validPassword || user.status !== 'ACTIVE' || user.deletedAt !== null) {
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const deviceId = await this.upsertDeviceIfProvided(user.id, dto.device);
    const issued = await this.issueSessionTokens(
      { id: user.id, email: user.email, role: user.role },
      deviceId,
      meta,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        emailVerifiedAt: user.emailVerifiedAt,
        profile: user.profile,
        settings: user.settings,
      },
      deviceId,
      tokens: issued.tokens,
    };
  }

  async refresh(dto: RefreshTokenDto, meta: RequestMetadata) {
    const hash = this.sha256(dto.refreshToken);
    const existing = await this.prisma.authSession.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: true },
    });

    if (!existing) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Reuse detection: if a previously rotated/revoked token is replayed, revoke the entire family
    if (existing.revokedAt !== null) {
      await this.prisma.$transaction([
        this.prisma.authSession.updateMany({
          where: { tokenFamily: existing.tokenFamily, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        this.prisma.auditLog.create({
          data: {
            userId: existing.userId,
            action: 'AUTH_REFRESH_REUSE_DETECTED',
            entityType: 'AuthSession',
            entityId: existing.id,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            metadata: { tokenFamily: existing.tokenFamily },
          },
        }),
      ]);
      throw new UnauthorizedException('Refresh token reuse detected; session family revoked');
    }

    if (
      existing.expiresAt.getTime() <= Date.now() ||
      existing.user.status !== 'ACTIVE' ||
      existing.user.deletedAt !== null
    ) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const now = new Date();
    const rawRefresh = this.generateOpaqueToken();
    const nextHash = this.sha256(rawRefresh);
    const refreshTtl = this.config.get('JWT_REFRESH_TTL_SECONDS', { infer: true });
    const accessTtl = this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });

    const nextSession = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.authSession.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now, lastUsedAt: now },
      });
      if (revoked.count === 0) {
        throw new UnauthorizedException('Refresh token already rotated');
      }
      return tx.authSession.create({
        data: {
          userId: existing.userId,
          deviceId: existing.deviceId,
          refreshTokenHash: nextHash,
          tokenFamily: existing.tokenFamily,
          userAgent: meta.userAgent?.slice(0, 512) ?? existing.userAgent,
          ipAddress: meta.ipAddress?.slice(0, 64) ?? existing.ipAddress,
          expiresAt: new Date(Date.now() + refreshTtl * 1000),
        },
      });
    });

    const accessToken = await this.jwt.signAsync(
      {
        sub: existing.user.id,
        sid: nextSession.id,
        role: existing.user.role,
        email: existing.user.email,
        type: 'access',
      },
      {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        expiresIn: accessTtl,
      },
    );

    return {
      tokens: {
        accessToken,
        refreshToken: rawRefresh,
      },
    };
  }

  async logout(userId: string, sessionId: string, dto: LogoutDto) {
    const now = new Date();
    if (dto.refreshToken) {
      const hash = this.sha256(dto.refreshToken);
      await this.prisma.authSession.updateMany({
        where: { userId, refreshTokenHash: hash, revokedAt: null },
        data: { revokedAt: now },
      });
    }
    await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return { loggedOut: true };
  }

  async logoutAll(userId: string) {
    const res = await this.prisma.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { revokedSessions: res.count };
  }

  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      include: {
        device: { select: { id: true, name: true, platform: true, lastSeenAt: true } },
      },
      orderBy: { lastUsedAt: 'desc' },
    });

    return rows.map((s) => ({
      id: s.id,
      device: s.device,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
      isCurrent: s.id === currentSessionId,
    }));
  }

  async revokeSession(userId: string, sessionId: string) {
    const res = await this.prisma.authSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count === 0) {
      throw new NotFoundException('Session not found');
    }
  }

  async requestEmailVerification(userId: string, _dto: RequestEmailVerificationDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found');

    const rawToken = this.generateOpaqueToken();
    await this.prisma.verificationToken.create({
      data: {
        userId: user.id,
        type: 'EMAIL_VERIFICATION',
        tokenHash: this.sha256(rawToken),
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });

    await this.emailService.send({
      to: user.email,
      subject: 'Verify your 10K SOAT account',
      text: `Your verification token: ${rawToken}`,
    });

    return {
      sent: true,
      ...(this.config.get('NODE_ENV', { infer: true }) !== 'production'
        ? { tokenPreview: rawToken }
        : {}),
    };
  }

  async confirmEmailVerification(dto: ConfirmEmailVerificationDto) {
    const hash = this.sha256(dto.token);
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash: hash },
    });
    if (
      !record ||
      record.type !== 'EMAIL_VERIFICATION' ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired verification token');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      }),
    ]);

    return { verified: true };
  }

  async requestPasswordReset(dto: RequestPasswordResetDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    let tokenPreview: string | undefined;

    if (user && user.status === 'ACTIVE' && user.deletedAt === null) {
      const rawToken = this.generateOpaqueToken();
      await this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          type: 'PASSWORD_RESET',
          tokenHash: this.sha256(rawToken),
          expiresAt: new Date(Date.now() + 3600 * 1000),
        },
      });
      await this.emailService.send({
        to: user.email,
        subject: 'Reset your 10K SOAT password',
        text: `Your password reset token: ${rawToken}`,
      });
      if (this.config.get('NODE_ENV', { infer: true }) !== 'production') {
        tokenPreview = rawToken;
      }
    }

    return {
      accepted: true,
      ...(tokenPreview ? { tokenPreview } : {}),
    };
  }

  async confirmPasswordReset(dto: ConfirmPasswordResetDto, meta: RequestMetadata) {
    const hash = this.sha256(dto.token);
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash: hash },
    });
    if (
      !record ||
      record.type !== 'PASSWORD_RESET' ||
      record.usedAt !== null ||
      record.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedException('Invalid or expired password reset token');
    }

    const newHash = await this.hasher.hash(dto.newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: newHash },
      }),
      this.prisma.authSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.auditLog.create({
        data: {
          userId: record.userId,
          action: 'PASSWORD_RESET_CONFIRMED',
          entityType: 'User',
          entityId: record.userId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      }),
    ]);

    return { reset: true };
  }
}
