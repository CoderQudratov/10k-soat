import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { PasswordHasherService } from './password-hasher.service.js';

@Module({
  imports: [JwtModule.register({}), IntegrationsModule],
  controllers: [AuthController],
  providers: [
    PasswordHasherService,
    AuthService,
    JwtAuthGuard,
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
  ],
  exports: [PasswordHasherService, AuthService, JwtAuthGuard],
})
export class AuthModule {}
