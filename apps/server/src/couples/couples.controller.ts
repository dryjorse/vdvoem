import { Body, Controller, Get, HttpCode, Inject, Patch, Post, UseGuards } from '@nestjs/common';
import {
  JoinCoupleSchema,
  UpdateCoupleSchema,
  type JoinCoupleInput,
  type UpdateCoupleInput,
} from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { CouplesService } from './couples.service.js';

@Controller('couple')
@UseGuards(JwtGuard)
export class CouplesController {
  constructor(@Inject(CouplesService) private readonly couples: CouplesService) {}

  @Get()
  get(@CurrentUser() user: User) {
    return this.couples.getForUser(user.id);
  }

  @Post('invite')
  @HttpCode(200)
  invite(@CurrentUser() user: User) {
    return this.couples.getOrCreateInvite(user.id);
  }

  @Post('join')
  @HttpCode(200)
  join(@CurrentUser() user: User, @Body(new ZodPipe(JoinCoupleSchema)) body: JoinCoupleInput) {
    return this.couples.join(user.id, body.code);
  }

  @Patch()
  update(@CurrentUser() user: User, @Body(new ZodPipe(UpdateCoupleSchema)) body: UpdateCoupleInput) {
    return this.couples.setStartedOn(user.id, body.startedOn);
  }
}
