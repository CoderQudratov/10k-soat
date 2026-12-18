import type {
  CreateUserSkillDto,
  SkillCatalogQuery,
  UpdateUserSkillDto,
} from '@10k-soat/contracts';
import { calculateMasteryProgress, getSkillLevel } from '@10k-soat/domain';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class SkillsService {
  constructor(private readonly prisma: PrismaService) {}

  listCategories() {
    return this.prisma.skillCategory.findMany({
      include: { subcategories: { orderBy: { name: 'asc' } } },
      orderBy: { displayOrder: 'asc' },
    });
  }

  listCatalog(userId: string, query: SkillCatalogQuery) {
    return this.prisma.skill.findMany({
      where: {
        OR: [{ isSystem: true }, { createdById: userId }],
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.q
          ? {
              name: { contains: query.q, mode: 'insensitive' },
            }
          : {}),
      },
      include: {
        category: { select: { id: true, slug: true, name: true } },
        subcategory: { select: { id: true, slug: true, name: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      take: 100,
    });
  }

  private async getRolling30DaySecondsBySkill(userId: string): Promise<Map<string, number>> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const grouped = await this.prisma.dailySkillActivity.groupBy({
      by: ['userSkillId'],
      where: {
        userId,
        activityDate: { gte: since },
      },
      _sum: { totalFocusedSeconds: true },
    });

    const map = new Map<string, number>();
    for (const row of grouped) {
      map.set(row.userSkillId, row._sum.totalFocusedSeconds ?? 0);
    }
    return map;
  }

  async listUserSkills(userId: string) {
    const [rows, rollingMap] = await Promise.all([
      this.prisma.userSkill.findMany({
        where: { userId, deletedAt: null },
        include: {
          skill: {
            include: { category: { select: { id: true, slug: true, name: true } } },
          },
        },
        orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      }),
      this.getRolling30DaySecondsBySkill(userId),
    ]);

    return rows.map((row) => ({
      ...row,
      displayName: row.customName ?? row.skill.name,
      mastery: calculateMasteryProgress(
        row.totalFocusedSeconds,
        row.targetHours,
        rollingMap.get(row.id) ?? 0,
      ),
    }));
  }

  async getUserSkill(userId: string, id: string) {
    const row = await this.prisma.userSkill.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        skill: {
          include: { category: { select: { id: true, slug: true, name: true } } },
        },
      },
    });
    if (!row) throw new NotFoundException('User skill not found');

    const rollingMap = await this.getRolling30DaySecondsBySkill(userId);
    return {
      ...row,
      displayName: row.customName ?? row.skill.name,
      mastery: calculateMasteryProgress(
        row.totalFocusedSeconds,
        row.targetHours,
        rollingMap.get(row.id) ?? 0,
      ),
    };
  }

  async createUserSkill(userId: string, dto: CreateUserSkillDto) {
    let resolvedSkillId = dto.skillId;

    if (resolvedSkillId) {
      const catalogSkill = await this.prisma.skill.findFirst({
        where: {
          id: resolvedSkillId,
          OR: [{ isSystem: true }, { createdById: userId }],
        },
      });
      if (!catalogSkill) {
        throw new BadRequestException('Referenced catalog skill not found');
      }
    } else if (dto.customName) {
      const slugBase = dto.customName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60);
      const slug = `${slugBase || 'skill'}-${randomBytes(4).toString('hex')}`;
      const createdCatalogSkill = await this.prisma.skill.create({
        data: {
          slug,
          name: dto.customName,
          description: dto.description,
          isSystem: false,
          createdById: userId,
        },
      });
      resolvedSkillId = createdCatalogSkill.id;
    } else {
      throw new BadRequestException('Either skillId or customName is required');
    }

    const levelInfo = getSkillLevel(0, dto.targetHours);

    const created = await this.prisma.$transaction(async (tx) => {
      const userSkill = await tx.userSkill.create({
        data: {
          userId,
          skillId: resolvedSkillId!,
          customName: dto.customName,
          description: dto.description,
          targetHours: dto.targetHours,
          colorHex: dto.colorHex,
          currentLevel: levelInfo.level,
        },
        include: {
          skill: {
            include: { category: { select: { id: true, slug: true, name: true } } },
          },
        },
      });

      await tx.streak.create({
        data: {
          userId,
          userSkillId: userSkill.id,
          currentStreak: 0,
          longestStreak: 0,
        },
      });

      return userSkill;
    });

    return {
      ...created,
      displayName: created.customName ?? created.skill.name,
      mastery: calculateMasteryProgress(0, created.targetHours, 0),
    };
  }

  async updateUserSkill(userId: string, id: string, dto: UpdateUserSkillDto) {
    const existing = await this.prisma.userSkill.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('User skill not found');

    const nextTarget = dto.targetHours ?? existing.targetHours;
    const nextLevel = getSkillLevel(existing.totalFocusedSeconds, nextTarget).level;

    const updated = await this.prisma.userSkill.update({
      where: { id: existing.id },
      data: {
        ...(dto.customName !== undefined ? { customName: dto.customName } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.targetHours !== undefined ? { targetHours: dto.targetHours } : {}),
        ...(dto.colorHex !== undefined ? { colorHex: dto.colorHex } : {}),
        ...(dto.status !== undefined
          ? {
              status: dto.status,
              archivedAt: dto.status === 'ARCHIVED' ? new Date() : null,
            }
          : {}),
        currentLevel: nextLevel,
        version: { increment: 1 },
      },
      include: {
        skill: {
          include: { category: { select: { id: true, slug: true, name: true } } },
        },
      },
    });

    return {
      ...updated,
      displayName: updated.customName ?? updated.skill.name,
      mastery: calculateMasteryProgress(updated.totalFocusedSeconds, updated.targetHours, 0),
    };
  }

  async deleteUserSkill(userId: string, id: string) {
    const existing = await this.prisma.userSkill.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('User skill not found');

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.userSkill.update({
        where: { id: existing.id },
        data: { deletedAt: now, archivedAt: now, status: 'ARCHIVED', version: { increment: 1 } },
      }),
      this.prisma.auditLog.create({
        data: {
          userId,
          action: 'USER_SKILL_SOFT_DELETED',
          entityType: 'UserSkill',
          entityId: existing.id,
        },
      }),
    ]);
  }
}
