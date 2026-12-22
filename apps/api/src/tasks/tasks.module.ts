import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  uuidParamSchema,
  type CreateTaskDto,
  type ListTasksQuery,
  type UpdateTaskDto,
} from '@10k-soat/contracts';
import type { Prisma } from '@10k-soat/database';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

function parseDateOnly(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function formatDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

const taskInclude = {
  userSkill: {
    select: {
      id: true,
      customName: true,
      colorHex: true,
      skill: { select: { id: true, name: true, slug: true } },
    },
  },
} as const;

type TaskRow = Prisma.PracticeTaskGetPayload<{ include: typeof taskInclude }>;

function serializeTask(row: TaskRow) {
  return {
    ...row,
    plannedDate: formatDateOnly(row.plannedDate),
  };
}

@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}

  async listTasks(userId: string, query: ListTasksQuery) {
    const where: Prisma.PracticeTaskWhereInput = {
      userId,
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    } else if (query.includeCompleted === false) {
      where.status = { in: ['TODO', 'IN_PROGRESS'] };
    }

    if (query.priority) where.priority = query.priority;
    if (query.userSkillId) where.userSkillId = query.userSkillId;

    if (query.plannedDate) {
      where.plannedDate = parseDateOnly(query.plannedDate);
    } else if (query.from || query.to) {
      const range: Prisma.DateTimeNullableFilter = {};
      if (query.from) range.gte = parseDateOnly(query.from);
      if (query.to) range.lte = parseDateOnly(query.to);
      where.plannedDate = range;
    }

    const rows = await this.prisma.practiceTask.findMany({
      where,
      include: taskInclude,
      orderBy: [
        { plannedDate: 'asc' },
        { sortOrder: 'asc' },
        { createdAt: 'desc' },
      ],
      take: query.limit,
    });

    return rows.map(serializeTask);
  }

  async getTask(userId: string, id: string) {
    const row = await this.prisma.practiceTask.findFirst({
      where: { id, userId, deletedAt: null },
      include: taskInclude,
    });
    if (!row) throw new NotFoundException('Task not found');
    return serializeTask(row);
  }

  async createTask(userId: string, dto: CreateTaskDto) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.practiceTask.findUnique({
        where: {
          userId_idempotencyKey: { userId, idempotencyKey: dto.idempotencyKey },
        },
        include: taskInclude,
      });
      if (existing) {
        return serializeTask(existing);
      }
    }

    if (dto.userSkillId) {
      const ownedSkill = await this.prisma.userSkill.findFirst({
        where: { id: dto.userSkillId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!ownedSkill) throw new NotFoundException('User skill not found');
    }

    const created = await this.prisma.practiceTask.create({
      data: {
        userId,
        userSkillId: dto.userSkillId ?? null,
        title: dto.title,
        description: dto.description ?? null,
        status: dto.status,
        priority: dto.priority,
        plannedDate: dto.plannedDate ? parseDateOnly(dto.plannedDate) : null,
        estimatedMinutes: dto.estimatedMinutes ?? null,
        completedAt: dto.status === 'DONE' ? new Date() : null,
        sortOrder: dto.sortOrder ?? 0,
        idempotencyKey: dto.idempotencyKey ?? null,
      },
      include: taskInclude,
    });

    return serializeTask(created);
  }

  async updateTask(userId: string, id: string, dto: UpdateTaskDto) {
    const existing = await this.prisma.practiceTask.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Task not found');

    if (dto.userSkillId) {
      const ownedSkill = await this.prisma.userSkill.findFirst({
        where: { id: dto.userSkillId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!ownedSkill) throw new NotFoundException('User skill not found');
    }

    const data: Prisma.PracticeTaskUncheckedUpdateInput = {
      version: { increment: 1 },
    };

    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.userSkillId !== undefined) data.userSkillId = dto.userSkillId;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.plannedDate !== undefined) {
      data.plannedDate = dto.plannedDate ? parseDateOnly(dto.plannedDate) : null;
    }
    if (dto.estimatedMinutes !== undefined) data.estimatedMinutes = dto.estimatedMinutes;
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;

    if (dto.status !== undefined) {
      data.status = dto.status;
      if (dto.status === 'DONE' && existing.status !== 'DONE') {
        data.completedAt = new Date();
      } else if (dto.status !== 'DONE' && existing.completedAt !== null) {
        data.completedAt = null;
      }
    }

    const updated = await this.prisma.practiceTask.update({
      where: { id },
      data,
      include: taskInclude,
    });

    return serializeTask(updated);
  }

  async deleteTask(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.practiceTask.findFirst({
      where: { id, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Task not found');

    await this.prisma.practiceTask.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
  }
}

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List planned work and practice tasks' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listTasksQuerySchema }) query: ListTasksQuery,
  ) {
    return this.tasks.listTasks(user.id, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a work or practice task' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createTaskSchema }) body: CreateTaskDto,
  ) {
    return this.tasks.createTask(user.id, body);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get task details' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.tasks.getTask(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a task or toggle completion status' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateTaskSchema }) body: UpdateTaskDto,
  ) {
    return this.tasks.updateTask(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft-delete a task' })
  delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.tasks.deleteTask(user.id, id);
  }
}

@Module({
  controllers: [TasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
