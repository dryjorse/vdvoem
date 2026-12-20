import { Body, Controller, Delete, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { StartWatchSchema, type StartWatchInput } from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { WatchChatService } from './watch-chat.service.js';
import { WatchService } from './watch.service.js';

@Controller('watch')
@UseGuards(JwtGuard)
export class WatchController {
  constructor(
    @Inject(WatchService) private readonly watch: WatchService,
    @Inject(WatchChatService) private readonly chat: WatchChatService,
  ) {}

  /** Переписка текущего сеанса (не основной чат). */
  @Get('chat')
  chatHistory(@CurrentUser() user: User) {
    return this.chat.history(user.id);
  }

  @Get()
  current(@CurrentUser() user: User) {
    return this.watch.current(user.id);
  }

  @Post()
  async start(@CurrentUser() user: User, @Body(new ZodPipe(StartWatchSchema)) body: StartWatchInput) {
    const session = await this.watch.start(user.id, body);
    // У нового просмотра свой чат — переписку прошлого стираем сразу.
    await this.chat.clearFor(user.id);
    return session;
  }

  @Delete()
  @HttpCode(204)
  async end(@CurrentUser() user: User) {
    await this.watch.end(user.id);
    await this.chat.clearFor(user.id);
  }
}
