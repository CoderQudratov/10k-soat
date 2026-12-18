import type { DeviceInput, UpdateUserDto } from '@10k-soat/contracts';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        emailVerifiedAt: true,
        lastLoginAt: true,
        createdAt: true,
        profile: true,
        settings: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateMe(userId: string, dto: UpdateUserDto) {
    if (dto.defaultTimezone) {
      await this.prisma.userProfile.update({
        where: { userId },
        data: { timezone: dto.defaultTimezone },
      });
    }
    return this.getMe(userId);
  }

  async deleteMe(userId: string) {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: 'DELETED', deletedAt: now },
      }),
      this.prisma.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.auditLog.create({
        data: {
          userId,
          action: 'USER_SOFT_DELETED',
          entityType: 'User',
          entityId: userId,
        },
      }),
    ]);
  }

  listDevices(userId: string) {
    return this.prisma.device.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  upsertDevice(userId: string, dto: DeviceInput) {
    return this.prisma.device.upsert({
      where: {
        userId_deviceIdentifier: {
          userId,
          deviceIdentifier: dto.deviceIdentifier,
        },
      },
      update: {
        platform: dto.platform,
        name: dto.name,
        appVersion: dto.appVersion,
        pushToken: dto.pushToken,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        deviceIdentifier: dto.deviceIdentifier,
        platform: dto.platform,
        name: dto.name,
        appVersion: dto.appVersion,
        pushToken: dto.pushToken,
      },
    });
  }

  async removeDevice(userId: string, deviceId: string) {
    const res = await this.prisma.device.deleteMany({
      where: { id: deviceId, userId },
    });
    if (res.count === 0) throw new NotFoundException('Device not found');
  }
}
