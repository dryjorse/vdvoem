import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { and, eq, isNotNull, isNull, or } from 'drizzle-orm';
import {
  INVITE_ALPHABET,
  INVITE_CODE_LENGTH,
  type CoupleDto,
  type PublicUser,
} from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { couples, users, type Couple } from '../db/schema.js';
import { PushService } from '../push/push.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export function generateInviteCode(): string {
  let s = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) s += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
  return s;
}

export function partnerIdOf(c: Couple, userId: string): string | null {
  return c.userAId === userId ? c.userBId : c.userAId;
}

@Injectable()
export class CouplesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
    @Inject(PushService) private readonly push: PushService,
  ) {}

  /** Полная пара пользователя (оба участника на месте) или undefined. */
  async findActive(userId: string): Promise<Couple | undefined> {
    return this.db.query.couples.findFirst({
      where: and(
        or(eq(couples.userAId, userId), eq(couples.userBId, userId)),
        isNotNull(couples.userBId),
      ),
    });
  }

  async requireActive(userId: string): Promise<Couple> {
    const c = await this.findActive(userId);
    if (!c) throw new NotFoundException('Сначала соединитесь с партнёром');
    return c;
  }

  /** Текущая пара: полная, если есть, иначе ожидающая с кодом приглашения. */
  async getForUser(userId: string): Promise<CoupleDto | null> {
    const active = await this.findActive(userId);
    if (active) return this.toDto(active, userId);
    const pending = await this.findPending(userId);
    return pending ? this.toDto(pending, userId) : null;
  }

  /** Вернуть код приглашения, создав ожидающую пару при необходимости. */
  async getOrCreateInvite(userId: string): Promise<CoupleDto> {
    const existing = (await this.findActive(userId)) ?? (await this.findPending(userId));
    if (existing) return this.toDto(existing, userId);
    for (let attempt = 0; attempt < 5; attempt++) {
      const [created] = await this.db
        .insert(couples)
        .values({ inviteCode: generateInviteCode(), userAId: userId })
        .onConflictDoNothing({ target: couples.inviteCode })
        .returning();
      if (created) return this.toDto(created, userId);
    }
    throw new ConflictException('Не удалось создать код, попробуйте ещё раз');
  }

  async join(userId: string, rawCode: string): Promise<CoupleDto> {
    const code = rawCode.toUpperCase();
    if (await this.findActive(userId)) throw new ConflictException('Вы уже в паре');
    const target = await this.db.query.couples.findFirst({ where: eq(couples.inviteCode, code) });
    if (!target) throw new NotFoundException('Код не найден. Проверьте, нет ли опечатки');
    if (target.userAId === userId) throw new BadRequestException('Это ваш собственный код');
    if (target.userBId) throw new ConflictException('Этот код уже использован');

    const joined = await this.db.transaction(async (tx) => {
      // Своя ожидающая пара больше не нужна.
      await tx.delete(couples).where(and(eq(couples.userAId, userId), isNull(couples.userBId)));
      const [row] = await tx
        .update(couples)
        .set({ userBId: userId, connectedAt: new Date() })
        .where(and(eq(couples.id, target.id), isNull(couples.userBId)))
        .returning();
      return row;
    });
    if (!joined) throw new ConflictException('Этот код уже использован');

    this.rt.joinCouple(joined.userAId, joined.id);
    this.rt.joinCouple(userId, joined.id);
    this.rt.toUser(joined.userAId, 'couple:joined', await this.toDto(joined, joined.userAId));
    // Виджет пригласившего: «Пригласите партнёра» сменится на статус партнёра без открытия приложения.
    this.push.toUser(joined.userAId, { type: 'refresh' });
    void this.rt.syncPresence(joined.userAId, userId);
    return this.toDto(joined, userId);
  }

  async setStartedOn(userId: string, startedOn: string): Promise<CoupleDto> {
    const c = await this.requireActive(userId);
    const [row] = await this.db
      .update(couples)
      .set({ startedOn })
      .where(eq(couples.id, c.id))
      .returning();
    const partnerId = partnerIdOf(row, userId);
    if (partnerId) {
      this.rt.toUser(partnerId, 'couple:updated', await this.toDto(row, partnerId));
      this.push.toUser(partnerId, { type: 'refresh' });
    }
    return this.toDto(row, userId);
  }

  async toDto(c: Couple, forUserId: string): Promise<CoupleDto> {
    const partnerId = partnerIdOf(c, forUserId);
    let partner: PublicUser | null = null;
    if (partnerId) {
      const u = await this.db.query.users.findFirst({ where: eq(users.id, partnerId) });
      if (u) partner = { id: u.id, name: u.name };
    }
    return {
      id: c.id,
      inviteCode: c.inviteCode,
      partner,
      startedOn: c.startedOn,
      connectedAt: c.connectedAt?.toISOString() ?? null,
    };
  }

  private findPending(userId: string) {
    return this.db.query.couples.findFirst({
      where: and(eq(couples.userAId, userId), isNull(couples.userBId)),
    });
  }
}
