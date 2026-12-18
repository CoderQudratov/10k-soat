import {
  deviceInputSchema,
  updateUserSchema,
  uuidParamSchema,
  type DeviceInput,
  type UpdateUserDto,
} from '@10k-soat/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/auth.decorators.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user account overview' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.users.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user account preferences' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateUserSchema }) body: UpdateUserDto,
  ) {
    return this.users.updateMe(user.id, body);
  }

  @Delete('me')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft-delete current user account and revoke all sessions' })
  deleteMe(@CurrentUser() user: AuthenticatedUser) {
    return this.users.deleteMe(user.id);
  }

  @Get('me/devices')
  @ApiOperation({ summary: 'List registered devices for current user' })
  listDevices(@CurrentUser() user: AuthenticatedUser) {
    return this.users.listDevices(user.id);
  }

  @Post('me/devices')
  @ApiOperation({ summary: 'Register or update a client device' })
  upsertDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: deviceInputSchema }) body: DeviceInput,
  ) {
    return this.users.upsertDevice(user.id, body);
  }

  @Delete('me/devices/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unregister a device' })
  removeDevice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.users.removeDevice(user.id, id);
  }
}
