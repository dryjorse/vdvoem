import { BadRequestException, Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { WatchChatMessage, WatchChatSendInput } from '@vdvoem/shared';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { WatchService } from './watch.service.js';

/** Сколько последних сообщений сеанса помнит сервер (для вернувшегося в плеер). */
export const WATCH_CHAT_LIMIT = 200;

interface Room {
  sessionId: string;
  messages: WatchChatMessage[];
  touchedAt: number;
}

/** Комнату, в которую давно не писали, забываем (сеанс закончен или брошен). */
const ROOM_TTL_MS = 6 * 3600_000;

/**
 * Чат совместного просмотра. Отдельно от основного чата пары и не сохраняется в базе:
 * у каждого сеанса своя история, она исчезает, когда сеанс закончился или начался новый.
 * Хранится в памяти процесса — Render запускает один экземпляр сервера.
 */
@Injectable()
export class WatchChatService implements OnModuleInit, OnModuleDestroy {
  private readonly rooms = new Map<string, Room>();
  private timer?: ReturnType<typeof setInterval>;

  onModuleInit() {
    this.timer = setInterval(() => this.sweep(), 30 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  sweep(now = Date.now()) {
    for (const [k, r] of this.rooms) if (now - r.touchedAt > ROOM_TTL_MS) this.rooms.delete(k);
  }

  constructor(
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(WatchService) private readonly watch: WatchService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

  /** Забыть переписку пары (сеанс закончился или начался новый). */
  clear(coupleId: string) {
    this.rooms.delete(coupleId);
  }

  /** Забыть переписку пары пользователя: сеанс закончили или начали новый. */
  async clearFor(userId: string) {
    const couple = await this.couples.findActive(userId);
    if (couple) this.clear(couple.id);
  }

  /** История текущего сеанса; пусто, если сеанса нет. */
  async history(userId: string): Promise<{ sessionId: string | null; items: WatchChatMessage[] }> {
    const couple = await this.couples.requireActive(userId);
    const session = await this.watch.current(userId);
    const room = this.rooms.get(couple.id);
    if (!session) {
      this.rooms.delete(couple.id);
      return { sessionId: null, items: [] };
    }
    return { sessionId: session.id, items: room?.sessionId === session.id ? room.messages : [] };
  }

  async send(userId: string, input: WatchChatSendInput): Promise<WatchChatMessage> {
    const couple = await this.couples.requireActive(userId);
    const session = await this.watch.current(userId);
    if (!session || session.id !== input.sessionId) throw new BadRequestException('Сеанс просмотра уже закончился');
    let room = this.rooms.get(couple.id);
    if (room?.sessionId !== session.id) {
      room = { sessionId: session.id, messages: [], touchedAt: Date.now() };
      this.rooms.set(couple.id, room);
    }
    // Повтор после обрыва связи не создаёт дубликат.
    const dup = room.messages.find((m) => m.senderId === userId && m.clientId === input.clientId);
    if (dup) return dup;
    const message: WatchChatMessage = {
      id: crypto.randomUUID(),
      clientId: input.clientId,
      sessionId: session.id,
      senderId: userId,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    room.messages.push(message);
    room.touchedAt = Date.now();
    if (room.messages.length > WATCH_CHAT_LIMIT) room.messages.splice(0, room.messages.length - WATCH_CHAT_LIMIT);
    this.rt.toCouple(couple.id, 'watch:chat', message);
    return message;
  }
}
