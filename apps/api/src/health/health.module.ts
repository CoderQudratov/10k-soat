import { Controller, Get, Module, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, HealthIndicatorService } from '@nestjs/terminus';
import { TerminusModule } from '@nestjs/terminus';
import { Public } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('Health')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness probe' })
  live() {
    return { status: 'ok', service: '10k-soat-api', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness probe verifying PostgreSQL connectivity' })
  ready() {
    return this.health.check([
      async () => {
        const db = this.indicator.check('postgres');
        try {
          await this.prisma.$queryRaw`SELECT 1`;
          return db.up();
        } catch (err) {
          return db.down({ message: err instanceof Error ? err.message : 'Database unreachable' });
        }
      },
    ]);
  }
}

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
})
export class HealthModule {}
