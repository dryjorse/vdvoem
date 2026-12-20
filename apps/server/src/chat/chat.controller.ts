import { Body, Controller, Get, HttpCode, Inject, Post, Query, UseGuards } from '@nestjs/common';
import { MarkReadSchema, SendMessageSchema, type MarkReadInput, type SendMessageInput } from '@vdvoem/shared';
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

  @Get('unread')
  async unread(@CurrentUser() user: User) {
    return { count: await this.chat.unreadCount(user.id) };
  }

  /** Отметить прочитанным, если сокет недоступен. */
  @Post('read')
  @HttpCode(200)
  async read(@CurrentUser() user: User, @Body(new ZodPipe(MarkReadSchema)) body: MarkReadInput) {
    return (await this.chat.markRead(user.id, body.upTo)) ?? { upTo: null };
  }

  /** Запасной путь отправки, если сокет недоступен. */
  @Post()
  send(@CurrentUser() user: User, @Body(new ZodPipe(SendMessageSchema)) body: SendMessageInput) {
    return this.chat.send(user.id, body);
  }
}
