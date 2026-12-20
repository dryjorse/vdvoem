import { Body, Controller, Delete, Get, HttpCode, Inject, Post, Put, UseGuards } from '@nestjs/common';
import {
  LoginSchema,
  OAuthLoginSchema,
  PushTokenSchema,
  RegisterSchema,
  type LoginInput,
  type OAuthLoginInput,
  type RegisterInput,
} from '@vdvoem/shared';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { PushService } from '../push/push.service.js';
import { AuthService, toMe } from './auth.service.js';
import { CurrentUser, JwtGuard } from './jwt.guard.js';

@Controller()
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(PushService) private readonly push: PushService,
  ) {}

  @Post('auth/register')
  register(@Body(new ZodPipe(RegisterSchema)) body: RegisterInput) {
    return this.auth.register(body);
  }

  @Post('auth/login')
  @HttpCode(200)
  login(@Body(new ZodPipe(LoginSchema)) body: LoginInput) {
    return this.auth.login(body);
  }

  @Post('auth/oauth')
  @HttpCode(200)
  oauth(@Body(new ZodPipe(OAuthLoginSchema)) body: OAuthLoginInput) {
    return this.auth.oauthLogin(body);
  }

  @Get('me')
  @UseGuards(JwtGuard)
  me(@CurrentUser() user: User) {
    return toMe(user);
  }

  @Put('me/push-token')
  @UseGuards(JwtGuard)
  @HttpCode(204)
  async pushToken(@CurrentUser() user: User, @Body(new ZodPipe(PushTokenSchema)) body: { token: string }) {
    await this.push.setToken(user.id, body.token);
  }

  @Delete('me/push-token')
  @UseGuards(JwtGuard)
  @HttpCode(204)
  async clearPushToken(@CurrentUser() user: User) {
    await this.push.clearToken(user.id);
  }
}
