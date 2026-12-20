import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { alias } from 'drizzle-orm/pg-core';
import { and, count, desc, eq, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import type { EditMessageInput, MessageDto, MessageQuote, MessagesPage, SendMessageInput } from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { messages, type Message } from '../db/schema.js';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

type Quoted = Pick<Message, 'id' | 'senderId' | 'text' | 'deletedAt'>;

const quote = (q: Quoted | null | undefined): MessageQuote | null =>
  q ? { id: q.id, senderId: q.senderId, text: q.deletedAt ? '' : q.text.slice(0, 200), deleted: !!q.deletedAt } : null;

export const toMessageDto = (m: Message, replyTo?: Quoted | null): MessageDto => ({
  id: m.id,
  clientId: m.clientId,
  coupleId: m.coupleId,
  senderId: m.senderId,
  text: m.deletedAt ? '' : m.text,
  createdAt: m.createdAt.toISOString(),
  readAt: m.readAt?.toISOString() ?? null,
  editedAt: m.editedAt?.toISOString() ?? null,
  deletedAt: m.deletedAt?.toISOString() ?? null,
  replyTo: quote(replyTo),
});

const replied = alias(messages, 'replied');
const quoteCols = { id: replied.id, senderId: replied.senderId, text: replied.text, deletedAt: replied.deletedAt };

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
      .select({ m: messages, q: quoteCols })
      .from(messages)
      .leftJoin(replied, eq(replied.id, messages.replyToId))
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
    const items = rows.slice(0, take).map((r) => toMessageDto(r.m, r.q?.id ? r.q : null));
    const last = items[items.length - 1];
    return { items, nextBefore: rows.length > take ? `${last.createdAt}|${last.id}` : null };
  }

  async send(userId: string, input: SendMessageInput): Promise<MessageDto> {
    const couple = await this.couples.requireActive(userId);
    // Повторная отправка после обрыва связи не создаёт дубликат.
    const dup = await this.db.query.messages.findFirst({
      where: and(eq(messages.senderId, userId), eq(messages.clientId, input.clientId)),
    });
    if (dup) return this.withQuote(dup);
    let replyTo: Message | undefined;
    if (input.replyToId) {
      replyTo = await this.db.query.messages.findFirst({
        where: and(eq(messages.id, input.replyToId), eq(messages.coupleId, couple.id)),
      });
      if (!replyTo || replyTo.deletedAt) throw new BadRequestException('Сообщение для ответа не найдено');
    }
    const [row] = await this.db
      .insert(messages)
      .values({ coupleId: couple.id, senderId: userId, clientId: input.clientId, text: input.text, replyToId: replyTo?.id })
      .returning();
    const dto = toMessageDto(row, replyTo);
    this.rt.toCouple(couple.id, 'chat:message', dto);
    // TODO: push-уведомление партнёру, если он не в сети.
    return dto;
  }

  /** Изменить текст своего сообщения. */
  async edit(userId: string, id: string, input: EditMessageInput): Promise<MessageDto> {
    const own = await this.requireOwn(userId, id);
    if (own.deletedAt) throw new BadRequestException('Сообщение удалено');
    if (own.text === input.text) return this.withQuote(own);
    const [row] = await this.db
      .update(messages)
      .set({ text: input.text, editedAt: new Date() })
      // Удаление могло случиться между проверкой и записью — тогда текст не возвращаем.
      .where(and(eq(messages.id, own.id), isNull(messages.deletedAt)))
      .returning();
    if (!row) throw new BadRequestException('Сообщение удалено');
    return this.changed(row);
  }

  /** Удалить своё сообщение у обоих. Ответы на него показывают «Сообщение удалено». */
  async remove(userId: string, id: string): Promise<MessageDto> {
    const own = await this.requireOwn(userId, id);
    if (own.deletedAt) return this.withQuote(own);
    const [row] = await this.db
      .update(messages)
      .set({ text: '', deletedAt: new Date() })
      .where(and(eq(messages.id, own.id), isNull(messages.deletedAt)))
      .returning();
    if (!row) return this.withQuote((await this.db.query.messages.findFirst({ where: eq(messages.id, own.id) }))!);
    return this.changed(row);
  }

  private async requireOwn(userId: string, id: string): Promise<Message> {
    const couple = await this.couples.requireActive(userId);
    if (!UUID.test(id)) throw new NotFoundException('Сообщение не найдено');
    const m = await this.db.query.messages.findFirst({ where: and(eq(messages.id, id), eq(messages.coupleId, couple.id)) });
    if (!m) throw new NotFoundException('Сообщение не найдено');
    if (m.senderId !== userId) throw new ForbiddenException('Можно менять только свои сообщения');
    return m;
  }

  private async withQuote(m: Message): Promise<MessageDto> {
    const q = m.replyToId ? await this.db.query.messages.findFirst({ where: eq(messages.id, m.replyToId) }) : null;
    return toMessageDto(m, q);
  }

  private async changed(row: Message): Promise<MessageDto> {
    const dto = await this.withQuote(row);
    this.rt.toCouple(row.coupleId, 'chat:updated', dto);
    return dto;
  }

  /** Сколько сообщений партнёра я ещё не прочитал (по всей истории, а не только загруженной). */
  async unreadCount(userId: string): Promise<number> {
    const couple = await this.couples.findActive(userId);
    if (!couple) return 0;
    const [row] = await this.db
      .select({ n: count() })
      .from(messages)
      .where(
        and(eq(messages.coupleId, couple.id), ne(messages.senderId, userId), isNull(messages.readAt), isNull(messages.deletedAt)),
      );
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
