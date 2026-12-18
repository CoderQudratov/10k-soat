import { z } from 'zod';
import { DevicePlatformSchema } from './enums.js';
import { ianaTimezoneSchema } from './common.js';

export const deviceInputSchema = z.object({
  deviceIdentifier: z.string().trim().min(2).max(128),
  platform: DevicePlatformSchema,
  name: z.string().trim().min(1).max(120),
  appVersion: z.string().trim().max(40).optional(),
  pushToken: z.string().trim().max(255).optional(),
});
export type DeviceInput = z.infer<typeof deviceInputSchema>;

export const registerSchema = z.object({
  email: z.email().trim().toLowerCase().max(255),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(120),
  timezone: ianaTimezoneSchema.default('UTC'),
  device: deviceInputSchema.optional(),
});
export type RegisterDto = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase().max(255),
  password: z.string().min(1).max(128),
  device: deviceInputSchema.optional(),
});
export type LoginDto = z.infer<typeof loginSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(10).max(512),
});
export type RefreshTokenDto = z.infer<typeof refreshTokenSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(10).max(512).optional(),
});
export type LogoutDto = z.infer<typeof logoutSchema>;

export const requestEmailVerificationSchema = z.object({
  email: z.email().trim().toLowerCase().max(255).optional(),
});
export type RequestEmailVerificationDto = z.infer<typeof requestEmailVerificationSchema>;

export const confirmEmailVerificationSchema = z.object({
  token: z.string().trim().min(10).max(256),
});
export type ConfirmEmailVerificationDto = z.infer<typeof confirmEmailVerificationSchema>;

export const requestPasswordResetSchema = z.object({
  email: z.email().trim().toLowerCase().max(255),
});
export type RequestPasswordResetDto = z.infer<typeof requestPasswordResetSchema>;

export const confirmPasswordResetSchema = z.object({
  token: z.string().trim().min(10).max(256),
  newPassword: z.string().min(8).max(128),
});
export type ConfirmPasswordResetDto = z.infer<typeof confirmPasswordResetSchema>;
