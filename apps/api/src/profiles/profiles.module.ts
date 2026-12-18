import { updateProfileSchema, type UpdateProfileDto } from '@10k-soat/contracts';
import {
  Body,
  ConflictException,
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
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyProfile(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException('Profile not found');
    return profile;
  }

  async updateMyProfile(userId: string, dto: UpdateProfileDto) {
    if (dto.username) {
      const taken = await this.prisma.userProfile.findFirst({
        where: { username: dto.username, userId: { not: userId } },
        select: { id: true },
      });
      if (taken) {
        throw new ConflictException('Username is already taken');
      }
    }

    return this.prisma.userProfile.update({
      where: { userId },
      data: dto,
    });
  }
}

@ApiTags('Profiles')
@ApiBearerAuth()
@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getMyProfile(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update current user profile (display name, username, timezone)' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileDto,
  ) {
    return this.profiles.updateMyProfile(user.id, body);
  }
}

@Module({
  controllers: [ProfilesController],
  providers: [ProfilesService],
  exports: [ProfilesService],
})
export class ProfilesModule {}
