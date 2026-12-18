import {
  confirmEmailVerificationSchema,
  confirmPasswordResetSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  requestEmailVerificationSchema,
  requestPasswordResetSchema,
  uuidParamSchema,
  type ConfirmEmailVerificationDto,
  type ConfirmPasswordResetDto,
  type LoginDto,
  type LogoutDto,
  type RefreshTokenDto,
  type RegisterDto,
  type RequestEmailVerificationDto,
  type RequestPasswordResetDto,
} from '@10k-soat/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Public, type AuthenticatedUser } from '../common/auth.decorators.js';
import { AuthService } from './auth.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private extractMeta(req: Request) {
    return {
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    };
  }

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new user account' })
  register(@Body({ schema: registerSchema }) body: RegisterDto, @Req() req: Request) {
    return this.auth.register(body, this.extractMeta(req));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  login(@Body({ schema: loginSchema }) body: LoginDto, @Req() req: Request) {
    return this.auth.login(body, this.extractMeta(req));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate refresh token and issue new access token' })
  refresh(@Body({ schema: refreshTokenSchema }) body: RefreshTokenDto, @Req() req: Request) {
    return this.auth.refresh(body, this.extractMeta(req));
  }

  @Post('logout')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current authentication session' })
  logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: logoutSchema }) body: LogoutDto,
  ) {
    return this.auth.logout(user.id, user.sessionId, body);
  }

  @Post('logout-all')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke all active authentication sessions for current user' })
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.logoutAll(user.id);
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active authentication sessions' })
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.listSessions(user.id, user.sessionId);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific authentication session' })
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.auth.revokeSession(user.id, id);
  }

  @Post('verify-email/request')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Request a fresh email verification token' })
  requestEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: requestEmailVerificationSchema }) body: RequestEmailVerificationDto,
  ) {
    return this.auth.requestEmailVerification(user.id, body);
  }

  @Public()
  @Post('verify-email/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm email address using verification token' })
  confirmEmailVerification(
    @Body({ schema: confirmEmailVerificationSchema }) body: ConfirmEmailVerificationDto,
  ) {
    return this.auth.confirmEmailVerification(body);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password reset token' })
  requestPasswordReset(
    @Body({ schema: requestPasswordResetSchema }) body: RequestPasswordResetDto,
  ) {
    return this.auth.requestPasswordReset(body);
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reset password using a valid reset token' })
  confirmPasswordReset(
    @Body({ schema: confirmPasswordResetSchema }) body: ConfirmPasswordResetDto,
    @Req() req: Request,
  ) {
    return this.auth.confirmPasswordReset(body, this.extractMeta(req));
  }
}
