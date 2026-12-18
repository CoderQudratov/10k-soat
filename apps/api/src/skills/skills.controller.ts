import {
  createUserSkillSchema,
  skillCatalogQuerySchema,
  updateUserSkillSchema,
  uuidParamSchema,
  type CreateUserSkillDto,
  type SkillCatalogQuery,
  type UpdateUserSkillDto,
} from '@10k-soat/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, type AuthenticatedUser } from '../common/auth.decorators.js';
import { SkillsService } from './skills.service.js';

@ApiTags('Skills')
@Controller('skills')
export class SkillsController {
  constructor(private readonly skills: SkillsService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'List curated skill categories and subcategories' })
  listCategories() {
    return this.skills.listCategories();
  }

  @Get('catalog')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Search canonical and user-created catalog skills' })
  listCatalog(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: skillCatalogQuerySchema }) query: SkillCatalogQuery,
  ) {
    return this.skills.listCatalog(user.id, query);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List user tracked skills with computed mastery progress' })
  listUserSkills(@CurrentUser() user: AuthenticatedUser) {
    return this.skills.listUserSkills(user.id);
  }

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start tracking a skill with customizable target hours' })
  createUserSkill(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createUserSkillSchema }) body: CreateUserSkillDto,
  ) {
    return this.skills.createUserSkill(user.id, body);
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get details and mastery breakdown for a tracked skill' })
  getUserSkill(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.skills.getUserSkill(user.id, id);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update tracked skill name, target hours, color, or status' })
  updateUserSkill(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateUserSkillSchema }) body: UpdateUserSkillDto,
  ) {
    return this.skills.updateUserSkill(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Soft-delete a tracked skill while preserving historical sessions' })
  deleteUserSkill(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.skills.deleteUserSkill(user.id, id);
  }
}
