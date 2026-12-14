import { Body, Controller, Get, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { SendMessageSchema, type SendMessageInput } from '@vdvoem/shared';
import { CurrentUser, JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { User } from '../db/schema.js';
import { ChatService } from './chat.service.js';

@Controller('messages')
@UseGuards(JwtGuard)
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: User, @Query('before') before?: string, @Query('limit') limit?: string) {
    return this.chat.list(user.id, before, limit ? Number(limit) : undefined);
  }

  /** Запасной путь отправки, если сокет недоступен. */
  @Post()
  send(@CurrentUser() user: User, @Body(new ZodPipe(SendMessageSchema)) body: SendMessageInput) {
    return this.chat.send(user.id, body);
  }
}
