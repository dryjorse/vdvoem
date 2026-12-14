import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@vdvoem/shared';

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents>;

export const userRoom = (userId: string) => `user:${userId}`;
export const coupleRoom = (coupleId: string) => `couple:${coupleId}`;

/**
 * Тонкая обёртка над Socket.IO-сервером, чтобы сервисы могли
 * отправлять события, не зависая от шлюза напрямую.
 */
@Injectable()
export class RealtimeService {
  private io: IoServer | null = null;

  attach(io: IoServer) {
    this.io = io;
  }

  toUser<E extends keyof ServerToClientEvents>(
    userId: string,
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ) {
    this.io?.to(userRoom(userId)).emit(event, ...args);
  }

  toCouple<E extends keyof ServerToClientEvents>(
    coupleId: string,
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ) {
    this.io?.to(coupleRoom(coupleId)).emit(event, ...args);
  }

  /** Сообщить каждому из пары, в сети ли второй (например, сразу после связки). */
  async syncPresence(a: string, b: string) {
    if (!this.io) return;
    const [aOn, bOn] = await Promise.all(
      [a, b].map(async (id) => (await this.io!.in(userRoom(id)).fetchSockets()).length > 0),
    );
    this.toUser(a, 'presence:update', { userId: b, online: bOn });
    this.toUser(b, 'presence:update', { userId: a, online: aOn });
  }

  /** Добавить все сокеты пользователя в комнату пары (после связки). */
  joinCouple(userId: string, coupleId: string) {
    this.io?.in(userRoom(userId)).socketsJoin(coupleRoom(coupleId));
  }
}
