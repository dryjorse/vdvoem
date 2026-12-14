import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { StartCallSchema, type StartCallInput } from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { CallsService } from './calls.service.js';

@Controller('calls')
@UseGuards(JwtGuard)
export class CallsController {
  constructor(@Inject(CallsService) private readonly calls: CallsService) {}

  @Get('current')
  async current(@CurrentUser() user: User) {
    return { enabled: this.calls.enabled, call: await this.calls.current(user.id) };
  }

  @Post()
  start(@CurrentUser() user: User, @Body(new ZodPipe(StartCallSchema)) body: StartCallInput) {
    return this.calls.start(user.id, body);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.calls.accept(user.id, id);
  }

  @Post(':id/hangup')
  @HttpCode(200)
  hangup(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    return this.calls.hangup(user.id, id);
  }
}
