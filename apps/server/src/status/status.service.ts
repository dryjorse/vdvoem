import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import type { Mood, SetStatusInput, StatusDto } from '@vdvoem/shared';
import { DB, type Db } from '../db/db.module.js';
import { statuses, type Status } from '../db/schema.js';
import { CouplesService, partnerIdOf } from '../couples/couples.service.js';
import { PushService } from '../push/push.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

const toDto = (s: Status): StatusDto => ({
  userId: s.userId,
  mood: s.mood as Mood,
  text: s.text,
  updatedAt: s.updatedAt.toISOString(),
});

@Injectable()
export class StatusService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CouplesService) private readonly couples: CouplesService,
    @Inject(RealtimeService) private readonly rt: RealtimeService,
    @Inject(PushService) private readonly push: PushService,
  ) {}

  async set(userId: string, input: SetStatusInput): Promise<StatusDto> {
    const values = { userId, mood: input.mood, text: input.text || null, updatedAt: new Date() };
    const [row] = await this.db
      .insert(statuses)
      .values(values)
      .onConflictDoUpdate({ target: statuses.userId, set: values })
      .returning();
    const dto = toDto(row);
    const couple = await this.couples.findActive(userId);
    // Оба участника (и все их устройства) получают обновление.
    if (couple) this.rt.toCouple(couple.id, 'status:updated', dto);
    else this.rt.toUser(userId, 'status:updated', dto);
    // Тихий push партнёру: виджет на его рабочем столе обновится сразу, даже если приложение закрыто.
    const partnerId = couple ? partnerIdOf(couple, userId) : null;
    if (partnerId) this.push.toUser(partnerId, { type: 'status', status: JSON.stringify(dto) });
    return dto;
  }

  /** Статусы обоих участников пары. */
  async list(userId: string): Promise<StatusDto[]> {
    const couple = await this.couples.findActive(userId);
    const ids = couple ? [couple.userAId, couple.userBId!] : [userId];
    const rows = await this.db.select().from(statuses).where(inArray(statuses.userId, ids));
    return rows.map(toDto);
  }
}
