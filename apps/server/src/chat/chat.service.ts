import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, isNull, lt, lte, ne, sql } from 'drizzle-orm';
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

  /**
   * Страница истории, новые сверху. Курсор `before` — «время|id» самого старого загруженного
   * (у сообщений одной миллисекунды время совпадает, поэтому нужен id). Старый курсор — просто ISO-время.
   */
  async list(userId: string, before?: string, limit = 40): Promise<MessagesPage> {
    const couple = await this.couples.requireActive(userId);
    const take = Math.min(Math.max(limit, 1), 100);
    const [at, id] = (before ?? '').split('|');
    const cursorAt = at ? new Date(at) : null;
    if (cursorAt && Number.isNaN(cursorAt.getTime())) throw new BadRequestException('Некорректный курсор');
    const rows = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.coupleId, couple.id),
          cursorAt
            ? id && UUID.test(id)
              ? sql`(${messages.createdAt}, ${messages.id}) < (${cursorAt.toISOString()}::timestamptz, ${id}::uuid)`
              : lt(messages.createdAt, cursorAt)
            : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(take + 1);
    const items = rows.slice(0, take).map(toMessageDto);
    const last = items[items.length - 1];
    return { items, nextBefore: rows.length > take ? `${last.createdAt}|${last.id}` : null };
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

  /** Сколько сообщений партнёра я ещё не прочитал (по всей истории, а не только загруженной). */
  async unreadCount(userId: string): Promise<number> {
    const couple = await this.couples.findActive(userId);
    if (!couple) return 0;
    const [row] = await this.db
      .select({ n: count() })
      .from(messages)
      .where(and(eq(messages.coupleId, couple.id), ne(messages.senderId, userId), isNull(messages.readAt)));
    return Number(row?.n ?? 0);
  }

  /**
   * Отметить прочитанными сообщения партнёра до указанного включительно.
   * `upTo` — id сообщения (предпочтительно) или ISO-время. Событие получают оба:
   * партнёр видит ✓✓, а мои другие устройства и экраны гасят счётчик.
   */
  async markRead(userId: string, upTo: string): Promise<{ upTo: string } | null> {
    const couple = await this.couples.requireActive(userId);
    let until: Date;
    if (UUID.test(upTo)) {
      const ref = await this.db.query.messages.findFirst({
        where: and(eq(messages.id, upTo), eq(messages.coupleId, couple.id)),
      });
      if (!ref) return null;
      until = ref.createdAt;
    } else {
      until = new Date(upTo);
      if (Number.isNaN(until.getTime())) return null;
    }
    const changed = await this.db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.coupleId, couple.id),
          ne(messages.senderId, userId),
          isNull(messages.readAt),
          lte(messages.createdAt, until),
        ),
      )
      .returning({ id: messages.id });
    const payload = { userId, upTo: until.toISOString() };
    // Ничего не изменилось (уже прочитано) — не будим оба клиента зря.
    if (changed.length) this.rt.toCouple(couple.id, 'chat:read', payload);
    return payload;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
