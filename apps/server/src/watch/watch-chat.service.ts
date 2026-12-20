import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { WatchChatMessage, WatchChatSendInput } from '@vdvoem/shared';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { WatchService } from './watch.service.js';

/** Сколько последних сообщений сеанса помнит сервер (для вернувшегося в плеер). */
export const WATCH_CHAT_LIMIT = 200;

interface Room {
  sessionId: string;
  messages: WatchChatMessage[];
}

/**
 * Чат совместного просмотра. Отдельно от основного чата пары и не сохраняется в базе:
 * у каждого сеанса своя история, она исчезает, когда сеанс закончился или начался новый.
 * Хранится в памяти процесса — Render запускает один экземпляр сервера.
 */
@Injectable()
export class WatchChatService {
  private readonly rooms = new Map<string, Room>();

  constructor(
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(WatchService) private readonly watch: WatchService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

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
    if (!session) throw new BadRequestException('Сеанс просмотра уже закончился');
    let room = this.rooms.get(couple.id);
    if (room?.sessionId !== session.id) {
      room = { sessionId: session.id, messages: [] };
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
    if (room.messages.length > WATCH_CHAT_LIMIT) room.messages.splice(0, room.messages.length - WATCH_CHAT_LIMIT);
    this.rt.toCouple(couple.id, 'watch:chat', message);
    return message;
  }
}
