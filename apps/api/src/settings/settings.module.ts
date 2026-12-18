import { updateSettingsSchema, type UpdateSettingsDto } from '@10k-soat/contracts';
import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(userId: string) {
    const settings = await this.prisma.userSettings.findUnique({ where: { userId } });
    if (!settings) throw new NotFoundException('Settings not found');
    return settings;
  }

  async updateSettings(userId: string, dto: UpdateSettingsDto) {
    return this.prisma.userSettings.update({
      where: { userId },
      data: {
        ...dto,
        version: { increment: 1 },
      },
    });
  }
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get user preferences and timer defaults' })
  getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.settings.getSettings(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update user preferences and timer defaults' })
  updateSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateSettingsSchema }) body: UpdateSettingsDto,
  ) {
    return this.settings.updateSettings(user.id, body);
  }
}

@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
