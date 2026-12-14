import { Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common';
import { SetStatusSchema, type SetStatusInput } from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { StatusService } from './status.service.js';

@Controller('status')
@UseGuards(JwtGuard)
export class StatusController {
  constructor(@Inject(StatusService) private readonly status: StatusService) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.status.list(user.id);
  }

  @Put()
  set(@CurrentUser() user: User, @Body(new ZodPipe(SetStatusSchema)) body: SetStatusInput) {
    return this.status.set(user.id, body);
  }
}
