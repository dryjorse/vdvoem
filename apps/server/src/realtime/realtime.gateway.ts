import { Inject, Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import {
  REACTIONS,
  EditMessageSchema,
  SendMessageSchema,
  StrokeSchema,
  WatchChatSendSchema,
  WatchControlSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@vdvoem/shared';
import { AuthService } from '../auth/auth.service.js';
import { ChatService } from '../chat/chat.service.js';
import { CouplesService, partnerIdOf } from '../couples/couples.service.js';
import { WatchService } from '../watch/watch.service.js';
import { WatchChatService } from '../watch/watch-chat.service.js';
import { GamesService } from '../games/games.service.js';
import { coupleRoom, RealtimeService, userRoom, type IoServer } from './realtime.service.js';

interface SocketData {
  userId: string;
}
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/**
 * Единый сокет на клиента. Аутентификация — JWT в handshake.auth.token.
 * Комнаты: user:<id> (все устройства человека) и couple:<id> (оба партнёра).
 */
@WebSocketGateway({ cors: { origin: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly log = new Logger(RealtimeGateway.name);

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
    @Inject(WatchService) private readonly watch: WatchService,
    @Inject(WatchChatService) private readonly watchChat: WatchChatService,
    @Inject(GamesService) private readonly games: GamesService,
  ) {}

  afterInit(io: IoServer) {
    this.rt.attach(io);
  }

  async handleConnection(socket: AppSocket) {
    try {
      const token = String(socket.handshake.auth?.token ?? '');
      const { sub } = this.auth.verify(token);
      socket.data.userId = sub;
      // Обработчики вешаем сразу: клиент может прислать событие, пока мы ищем пару.
      this.bindHandlers(socket);
      await socket.join(userRoom(sub));
      const couple = await this.couples.findActive(sub);
      if (couple) {
        await socket.join(coupleRoom(couple.id));
        const partnerId = partnerIdOf(couple, sub);
        if (partnerId) {
          this.rt.toUser(partnerId, 'presence:update', { userId: sub, online: true });
          // И сразу сообщаем подключившемуся, в сети ли партнёр.
          const partnerSockets = await socket.nsp.in(userRoom(partnerId)).fetchSockets();
          socket.emit('presence:update', { userId: partnerId, online: partnerSockets.length > 0 });
        }
      }
    } catch {
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: AppSocket) {
    const userId = socket.data.userId;
    if (!userId) return;
    const stillOnline = (await socket.nsp.in(userRoom(userId)).fetchSockets()).length > 0;
    if (stillOnline) return;
    const couple = await this.couples.findActive(userId);
    const partnerId = couple && partnerIdOf(couple, userId);
    if (partnerId) this.rt.toUser(partnerId, 'presence:update', { userId, online: false });
  }

  private bindHandlers(socket: AppSocket) {
    const userId = socket.data.userId;

    socket.on('chat:send', async (raw, ack) => {
      const parsed = SendMessageSchema.safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, error: 'Некорректное сообщение' });
      try {
        const message = await this.chat.send(userId, parsed.data);
        ack?.({ ok: true, message });
      } catch (e) {
        this.log.warn(`chat:send failed: ${(e as Error).message}`);
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    socket.on('chat:edit', async (raw, ack) => {
      const parsed = EditMessageSchema.safeParse(raw);
      if (!parsed.success || typeof raw?.id !== 'string') return ack?.({ ok: false, error: 'Некорректное сообщение' });
      try {
        ack?.({ ok: true, message: await this.chat.edit(userId, raw.id, parsed.data) });
      } catch (e) {
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    socket.on('chat:delete', async (raw, ack) => {
      if (typeof raw?.id !== 'string') return ack?.({ ok: false, error: 'Некорректное сообщение' });
      try {
        ack?.({ ok: true, message: await this.chat.remove(userId, raw.id) });
      } catch (e) {
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    socket.on('chat:typing', async (typing) => {
      const couple = await this.couples.findActive(userId);
      const partnerId = couple && partnerIdOf(couple, userId);
      if (partnerId) this.rt.toUser(partnerId, 'chat:typing', { userId, typing: !!typing });
    });

    socket.on('watch:ready', (ready) => {
      this.watch.setReady(userId, !!ready).catch(() => undefined);
    });

    socket.on('watch:control', async (raw, ack) => {
      const parsed = WatchControlSchema.safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, error: 'Некорректная команда' });
      try {
        // Не внутри ack?.(): без ack аргументы optional call не вычисляются и команда бы потерялась.
        const session = await this.watch.control(userId, parsed.data);
        ack?.({ ok: true, session });
      } catch (e) {
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    // Клиент меряет разницу часов с сервером, чтобы оба видели одну и ту же позицию.
    socket.on('clock:ping', (ack) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('watch:react', (p) => {
      if (!p || !REACTIONS.includes(p.kind) || typeof p.position !== 'number') return;
      this.watch.react(userId, p.kind, p.position).catch(() => undefined);
    });

    socket.on('watch:chat', async (raw, ack) => {
      const parsed = WatchChatSendSchema.safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, error: 'Некорректное сообщение' });
      try {
        const message = await this.watchChat.send(userId, parsed.data);
        ack?.({ ok: true, message });
      } catch (e) {
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    socket.on('game:move', async (p, ack) => {
      if (!p || typeof p.id !== 'string') return ack?.({ ok: false, error: 'Некорректный ход' });
      try {
        const game = await this.games.move(userId, p.id, p.move);
        ack?.({ ok: true, game });
      } catch (e) {
        ack?.({ ok: false, error: (e as Error).message });
      }
    });

    socket.on('game:ink', (p) => {
      if (!p || typeof p.id !== 'string' || !StrokeSchema.safeParse(p.s).success) return;
      this.games.ink(userId, p.id, p.s).catch(() => undefined);
    });

    socket.on('chat:read', async (upTo) => {
      if (typeof upTo !== 'string' || upTo.length > 64) return;
      await this.chat.markRead(userId, upTo).catch(() => undefined);
    });
  }
}
