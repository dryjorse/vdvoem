import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AccessToken } from 'livekit-server-sdk';
import { RING_MS, type CallDto, type CallJoinDto, type CallStatus, type StartCallInput } from '@vdvoem/shared';
import { config } from '../config.js';
import { DB, type Db } from '../db/db.module.js';
import { calls, users, type Call, type Couple } from '../db/schema.js';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

/** Звонок дольше этого считаем зависшим (например, оба потеряли связь). */
const STALE_ACTIVE_MS = 6 * 60 * 60 * 1000;

export function toCallDto(c: Call): CallDto {
  return {
    id: c.id,
    callerId: c.callerId,
    video: c.video,
    status: c.status as CallStatus,
    createdAt: c.createdAt.toISOString(),
    answeredAt: c.answeredAt?.toISOString() ?? null,
    endedAt: c.endedAt?.toISOString() ?? null,
  };
}

export const roomOf = (coupleId: string) => `couple-${coupleId}`;

/**
 * Звонки и видеозвонки. Сигналинг (кто звонит, принят ли звонок) идёт через наш сокет,
 * а звук и видео — через комнату LiveKit, одну на пару.
 */
@Injectable()
export class CallsService implements OnModuleDestroy {
  private readonly log = new Logger(CallsService.name);
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

  onModuleDestroy() {
    this.timers.forEach(clearTimeout);
  }

  get enabled() {
    const { url, apiKey, apiSecret } = config.livekit;
    return !!(url && apiKey && apiSecret);
  }

  async current(userId: string): Promise<CallDto | null> {
    const couple = await this.couples.requireActive(userId);
    const live = await this.live(couple);
    return live ? toCallDto(live) : null;
  }

  async start(userId: string, input: StartCallInput): Promise<CallJoinDto> {
    this.requireEnabled();
    const couple = await this.couples.requireActive(userId);
    const live = await this.live(couple);
    if (live) {
      // Оба нажали «позвонить» одновременно: второй просто принимает первый звонок.
      if (live.status === 'ringing' && live.callerId !== userId) return this.accept(userId, live.id);
      throw new ConflictException('Звонок уже идёт');
    }
    const [row] = await this.db
      .insert(calls)
      .values({ coupleId: couple.id, callerId: userId, video: input.video, status: 'ringing' })
      .returning();
    this.timers.set(
      row!.id,
      setTimeout(() => this.finish(couple.id, row!.id, 'missed', ['ringing']).catch(() => undefined), RING_MS),
    );
    this.rt.toCouple(couple.id, 'call:state', toCallDto(row!));
    return { call: toCallDto(row!), ...(await this.join(couple, userId)) };
  }

  async accept(userId: string, id: string): Promise<CallJoinDto> {
    this.requireEnabled();
    const couple = await this.couples.requireActive(userId);
    const call = await this.find(couple, id);
    if (call.status === 'active') return { call: toCallDto(call), ...(await this.join(couple, userId)) };
    if (call.status !== 'ringing') throw new BadRequestException('Звонок уже завершён');
    if (call.callerId === userId) throw new BadRequestException('Нельзя принять свой звонок');
    this.clearTimer(id);
    const [row] = await this.db
      .update(calls)
      .set({ status: 'active', answeredAt: new Date() })
      .where(and(eq(calls.id, id), eq(calls.status, 'ringing')))
      .returning();
    if (!row) throw new BadRequestException('Звонок уже завершён');
    this.rt.toCouple(couple.id, 'call:state', toCallDto(row));
    return { call: toCallDto(row), ...(await this.join(couple, userId)) };
  }

  /** Отклонить входящий, отменить исходящий или положить трубку. */
  async hangup(userId: string, id: string): Promise<CallDto> {
    const couple = await this.couples.requireActive(userId);
    const call = await this.find(couple, id);
    const status: CallStatus =
      call.status === 'ringing' ? (call.callerId === userId ? 'missed' : 'declined') : 'ended';
    return (await this.finish(couple.id, id, status, ['ringing', 'active'])) ?? toCallDto(call);
  }

  private async finish(coupleId: string, id: string, status: CallStatus, from: CallStatus[]): Promise<CallDto | null> {
    this.clearTimer(id);
    const [row] = await this.db
      .update(calls)
      .set({ status, endedAt: new Date() })
      .where(and(eq(calls.id, id), inArray(calls.status, from)))
      .returning();
    if (!row) return null;
    const dto = toCallDto(row);
    this.rt.toCouple(coupleId, 'call:state', dto);
    return dto;
  }

  /** Текущий звонок пары; зависшие после перезапуска сервера закрываем здесь же. */
  private async live(couple: Couple): Promise<Call | null> {
    const row = await this.db.query.calls.findFirst({
      where: and(eq(calls.coupleId, couple.id), inArray(calls.status, ['ringing', 'active'])),
      orderBy: desc(calls.createdAt),
    });
    if (!row) return null;
    const age = Date.now() - row.createdAt.getTime();
    if (row.status === 'ringing' && age > RING_MS) {
      await this.finish(couple.id, row.id, 'missed', ['ringing']);
      return null;
    }
    if (row.status === 'active' && age > STALE_ACTIVE_MS) {
      await this.finish(couple.id, row.id, 'ended', ['active']);
      return null;
    }
    return row;
  }

  private async join(couple: Couple, userId: string): Promise<{ url: string; token: string }> {
    const me = await this.db.query.users.findFirst({ where: eq(users.id, userId) });
    const at = new AccessToken(config.livekit.apiKey!, config.livekit.apiSecret!, {
      identity: userId,
      name: me?.name,
      ttl: '6h',
    });
    at.addGrant({ room: roomOf(couple.id), roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
    return { url: config.livekit.url!, token: await at.toJwt() };
  }

  private async find(couple: Couple, id: string): Promise<Call> {
    const row = await this.db.query.calls.findFirst({ where: and(eq(calls.id, id), eq(calls.coupleId, couple.id)) });
    if (!row) throw new NotFoundException('Звонок не найден');
    return row;
  }

  private clearTimer(id: string) {
    const t = this.timers.get(id);
    if (t) clearTimeout(t);
    this.timers.delete(id);
  }

  private requireEnabled() {
    if (!this.enabled) {
      this.log.warn('Звонки выключены: не заданы LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET');
      throw new ServiceUnavailableException('Звонки пока не настроены на сервере');
    }
  }
}
