import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, lt, lte, ne } from 'drizzle-orm';
import type { MessageDto, MessagesPage, SendMessageInput } from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { messages, type Message } from '../db/schema.js';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export const toMessageDto = (m: Message): MessageDto => ({
  id: m.id,
  clientId: m.clientId,
  coupleId: m.coupleId,
  senderId: m.senderId,
  text: m.text,
  createdAt: m.createdAt.toISOString(),
  readAt: m.readAt?.toISOString() ?? null,
});

@Injectable()
export class ChatService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

  /** Страница истории, новые сверху. `before` — ISO-время самого старого загруженного. */
  async list(userId: string, before?: string, limit = 40): Promise<MessagesPage> {
    const couple = await this.couples.requireActive(userId);
    const take = Math.min(Math.max(limit, 1), 100);
    const rows = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.coupleId, couple.id),
          before ? lt(messages.createdAt, new Date(before)) : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(take + 1);
    const items = rows.slice(0, take).map(toMessageDto);
    return { items, nextBefore: rows.length > take ? items[items.length - 1].createdAt : null };
  }

  async send(userId: string, input: SendMessageInput): Promise<MessageDto> {
    const couple = await this.couples.requireActive(userId);
    // Повторная отправка после обрыва связи не создаёт дубликат.
    const dup = await this.db.query.messages.findFirst({
      where: and(eq(messages.senderId, userId), eq(messages.clientId, input.clientId)),
    });
    if (dup) return toMessageDto(dup);
    const [row] = await this.db
      .insert(messages)
      .values({ coupleId: couple.id, senderId: userId, clientId: input.clientId, text: input.text })
      .returning();
    const dto = toMessageDto(row);
    this.rt.toCouple(couple.id, 'chat:message', dto);
    // TODO: push-уведомление партнёру, если он не в сети.
    return dto;
  }

  /** Отметить сообщения партнёра прочитанными до времени upTo включительно. */
  async markRead(userId: string, upTo: string): Promise<void> {
    const couple = await this.couples.requireActive(userId);
    await this.db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.coupleId, couple.id),
          ne(messages.senderId, userId),
          isNull(messages.readAt),
          lte(messages.createdAt, new Date(upTo)),
        ),
      );
    this.rt.toCouple(couple.id, 'chat:read', { userId, upTo });
  }
}
