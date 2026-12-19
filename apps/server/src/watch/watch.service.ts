import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import {
  applyControl,
  detectVideo,
  expectedPosition,
  INTRO_MS,
  REACTIONS,
  type Reaction,
  type StartWatchInput,
  type WatchControlInput,
  type WatchProvider,
  type WatchSessionDto,
  type WatchStage,
} from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { watchSessions, type WatchSession } from '../db/schema.js';
import { CouplesService } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export function toWatchDto(s: WatchSession, now = Date.now()): WatchSessionDto {
  return {
    id: s.id,
    url: s.url,
    title: s.title,
    provider: s.provider as WatchProvider,
    videoId: s.videoId,
    sync: s.sync as 'full' | 'start',
    stage: s.stage as WatchStage,
    startedBy: s.startedBy,
    ready: s.ready,
    playing: s.playing,
    position: s.position,
    anchorAt: s.anchorAt.getTime(),
    serverNow: now,
    rev: s.rev,
  };
}

/**
 * Совместный просмотр. Сервер хранит «якорь»: позицию и момент времени,
 * к которому она относится. Клиенты по нему вычисляют, где должен быть плеер,
 * и подстраиваются, если разошлись.
 */
@Injectable()
export class WatchService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

  async current(userId: string): Promise<WatchSessionDto | null> {
    const couple = await this.couples.requireActive(userId);
    const row = await this.db.query.watchSessions.findFirst({ where: eq(watchSessions.coupleId, couple.id) });
    return row && row.stage !== 'ended' ? toWatchDto(row) : null;
  }

  async start(userId: string, input: StartWatchInput): Promise<WatchSessionDto> {
    const couple = await this.couples.requireActive(userId);
    const v = detectVideo(input.url)!;
    const values = {
      coupleId: couple.id,
      id: crypto.randomUUID(),
      url: input.url.trim(),
      title: input.title || null,
      provider: v.provider,
      videoId: v.videoId,
      sync: v.sync,
      stage: 'lobby',
      startedBy: userId,
      ready: [userId],
      playing: false,
      position: 0,
      anchorAt: new Date(),
      rev: 0,
      createdAt: new Date(),
    };
    const [row] = await this.db
      .insert(watchSessions)
      .values(values)
      .onConflictDoUpdate({ target: watchSessions.coupleId, set: values })
      .returning();
    return this.broadcast(row);
  }

  async end(userId: string): Promise<void> {
    const couple = await this.couples.requireActive(userId);
    await this.db
      .update(watchSessions)
      .set({ stage: 'ended', playing: false, rev: sql`${watchSessions.rev} + 1` })
      .where(eq(watchSessions.coupleId, couple.id));
    this.rt.toCouple(couple.id, 'watch:state', null);
  }

  /** «Я готов». Когда готовы оба, начинается интро, а через INTRO_MS — фильм. */
  async setReady(userId: string, ready: boolean): Promise<WatchSessionDto> {
    const row = await this.require(userId);
    if (row.stage !== 'lobby') return toWatchDto(row);
    const set = new Set(row.ready);
    if (ready) set.add(userId);
    else set.delete(userId);
    const couple = await this.couples.requireActive(userId);
    const both = set.has(couple.userAId) && set.has(couple.userBId!);
    const [next] = await this.db
      .update(watchSessions)
      .set(
        both
          ? {
              ready: [...set],
              stage: 'playing',
              playing: true,
              position: 0,
              anchorAt: new Date(Date.now() + INTRO_MS),
              rev: sql`${watchSessions.rev} + 1`,
            }
          : { ready: [...set], rev: sql`${watchSessions.rev} + 1` },
      )
      .where(and(eq(watchSessions.coupleId, row.coupleId), eq(watchSessions.id, row.id), eq(watchSessions.stage, 'lobby')))
      .returning();
    // Пока читали, сеанс сменился или уже стартовал — отдаём то, что есть.
    if (!next) return (await this.current(userId)) ?? toWatchDto(row);
    return this.broadcast(next);
  }

  /**
   * Пауза, play или перемотка от одного из партнёров. Состояние на сервере — главное:
   * его получают оба (и нажавший тоже), версия rev растёт на 1.
   */
  async control(userId: string, input: WatchControlInput): Promise<WatchSessionDto> {
    const row = await this.require(userId);
    if (row.stage !== 'playing') return toWatchDto(row);
    const now = Date.now();
    // Пока идёт интро, управление игнорируем: якорь ещё в будущем.
    if (row.anchorAt.getTime() > now) return toWatchDto(row);
    const next = applyControl({ playing: row.playing, position: row.position, anchorAt: row.anchorAt.getTime() }, input, now);
    const [saved] = await this.db
      .update(watchSessions)
      .set({
        // Перемотка не меняет play/pause: берём текущее значение из строки, а не прочитанное выше,
        // иначе одновременные «play» и «перемотка» от двух партнёров теряют одно из нажатий.
        playing: input.action === 'seek' ? sql`${watchSessions.playing}` : next.playing,
        position: next.position,
        anchorAt: new Date(next.anchorAt),
        rev: sql`${watchSessions.rev} + 1`,
      })
      .where(and(eq(watchSessions.coupleId, row.coupleId), eq(watchSessions.id, row.id), eq(watchSessions.stage, 'playing')))
      .returning();
    if (!saved) return this.current(userId).then((d) => d ?? toWatchDto(row));
    return this.broadcast(saved);
  }

  async react(userId: string, kind: Reaction, position: number): Promise<void> {
    if (!REACTIONS.includes(kind)) return;
    const couple = await this.couples.requireActive(userId);
    this.rt.toCouple(couple.id, 'watch:reaction', { userId, kind, position });
  }

  /** Текущая позиция по серверным часам (для тестов и отладки). */
  async position(userId: string): Promise<number> {
    const dto = await this.current(userId);
    return dto ? expectedPosition(dto, Date.now()) : 0;
  }

  private async require(userId: string): Promise<WatchSession> {
    const couple = await this.couples.requireActive(userId);
    const row = await this.db.query.watchSessions.findFirst({ where: eq(watchSessions.coupleId, couple.id) });
    if (!row || row.stage === 'ended') throw new NotFoundException('Сеанс просмотра не найден');
    return row;
  }

  private broadcast(row: WatchSession): WatchSessionDto {
    const dto = toWatchDto(row);
    this.rt.toCouple(row.coupleId, 'watch:state', dto);
    return dto;
  }
}
