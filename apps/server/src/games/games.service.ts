import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  ENGINES,
  GameError,
  type AnyGameDto,
  type GameKind,
  type GamesOverview,
  type Pair,
  type Rnd,
  type StartGameInput,
  type Stroke,
} from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { couples, games, type Couple, type Game } from '../db/schema.js';
import { CouplesService, partnerIdOf } from '../couples/couples.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

/** Криптостойкий источник случайности: соперник не должен угадать расстановку или слово. */
export const secureRnd: Rnd = () => randomInt(0, 2 ** 32) / 2 ** 32;

export function toGameDto(g: Game, viewer: string): AnyGameDto {
  const engine = ENGINES[g.kind as GameKind];
  return {
    id: g.id,
    kind: g.kind as GameKind,
    finished: g.finished,
    turn: g.turn === null ? null : g.turn === viewer ? 'me' : 'partner',
    view: engine.view(g.state, viewer),
    createdBy: g.createdBy,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
  } as AnyGameDto;
}

const RECENT_FINISHED = 10;

/**
 * Игры для двоих. Сервер хранит полное состояние партии и отдаёт каждому
 * только его вид (без расстановки соперника, загаданного слова и т. п.).
 */
@Injectable()
export class GamesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
  ) {}

  async overview(userId: string): Promise<GamesOverview> {
    const couple = await this.couples.requireActive(userId);
    const rows = await this.db.query.games.findMany({
      where: eq(games.coupleId, couple.id),
      orderBy: desc(games.updatedAt),
      limit: 40,
    });
    const active = rows.filter((g) => !g.finished);
    const done = rows.filter((g) => g.finished).slice(0, RECENT_FINISHED);
    return { hearts: couple.hearts, games: [...active, ...done].map((g) => toGameDto(g, userId)) };
  }

  async get(userId: string, id: string): Promise<AnyGameDto> {
    const couple = await this.couples.requireActive(userId);
    return toGameDto(await this.find(couple, id), userId);
  }

  /** Новая партия. Если есть незаконченная того же вида, возвращает её (кроме fresh). */
  async start(userId: string, input: StartGameInput): Promise<AnyGameDto> {
    const couple = await this.couples.requireActive(userId);
    if (!input.fresh) {
      const existing = await this.db.query.games.findFirst({
        where: and(eq(games.coupleId, couple.id), eq(games.kind, input.kind), eq(games.finished, false)),
        orderBy: desc(games.updatedAt),
      });
      if (existing) return toGameDto(existing, userId);
    } else {
      // Новая партия заменяет незаконченную того же вида.
      const stale = await this.db
        .delete(games)
        .where(and(eq(games.coupleId, couple.id), eq(games.kind, input.kind), eq(games.finished, false)))
        .returning({ id: games.id });
      stale.forEach(({ id }) => this.rt.toCouple(couple.id, 'game:removed', { id }));
    }
    const engine = ENGINES[input.kind];
    const players: Pair = [couple.userAId, couple.userBId!];
    const state = engine.init(players, userId, secureRnd);
    const [row] = await this.db
      .insert(games)
      .values({
        coupleId: couple.id,
        kind: input.kind,
        state,
        finished: engine.finished(state),
        turn: engine.turn(state),
        createdBy: userId,
      })
      .returning();
    this.broadcast(couple, row);
    return toGameDto(row, userId);
  }

  async move(userId: string, id: string, move: unknown): Promise<AnyGameDto> {
    const couple = await this.couples.requireActive(userId);
    const { row, hearts } = await this.db.transaction(async (tx) => {
      // Блокируем строку: два быстрых хода подряд не должны затереть друг друга.
      const [current] = await tx
        .select()
        .from(games)
        .where(and(eq(games.id, id), eq(games.coupleId, couple.id)))
        .for('update');
      if (!current) throw new NotFoundException('Игра не найдена');
      if (current.finished) throw new BadRequestException('Игра уже закончилась');
      const engine = ENGINES[current.kind as GameKind];
      let result;
      try {
        result = engine.move(current.state, userId, move, secureRnd);
      } catch (e) {
        if (e instanceof GameError) throw new BadRequestException(e.message);
        throw e;
      }
      const [next] = await tx
        .update(games)
        .set({
          state: result.state,
          finished: engine.finished(result.state),
          turn: engine.turn(result.state),
          updatedAt: new Date(),
        })
        .where(eq(games.id, id))
        .returning();
      let total: number | null = null;
      if (result.hearts) {
        const [c] = await tx
          .update(couples)
          .set({ hearts: sql`${couples.hearts} + ${result.hearts}` })
          .where(eq(couples.id, couple.id))
          .returning({ hearts: couples.hearts });
        total = c?.hearts ?? null;
      }
      return { row: next!, hearts: total };
    });
    this.broadcast(couple, row);
    if (hearts !== null) this.rt.toCouple(couple.id, 'game:hearts', hearts);
    return toGameDto(row, userId);
  }

  /** Закончить или удалить партию (например, «Сдаться» или «Закончить вечер»). */
  async remove(userId: string, id: string): Promise<void> {
    const couple = await this.couples.requireActive(userId);
    await this.db.delete(games).where(and(eq(games.id, id), eq(games.coupleId, couple.id)));
    this.rt.toCouple(couple.id, 'game:removed', { id });
  }

  /** Живой штрих в «Рисуй и угадывай»: только пересылаем партнёру. */
  async ink(userId: string, id: string, s: Stroke): Promise<void> {
    const couple = await this.couples.findActive(userId);
    const partnerId = couple && partnerIdOf(couple, userId);
    if (partnerId) this.rt.toUser(partnerId, 'game:ink', { id, s });
  }

  private async find(couple: Couple, id: string): Promise<Game> {
    const row = await this.db.query.games.findFirst({ where: and(eq(games.id, id), eq(games.coupleId, couple.id)) });
    if (!row) throw new NotFoundException('Игра не найдена');
    return row;
  }

  private broadcast(couple: Couple, row: Game) {
    for (const uid of [couple.userAId, couple.userBId]) if (uid) this.rt.toUser(uid, 'game:state', toGameDto(row, uid));
  }
}
