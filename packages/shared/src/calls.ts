import { z } from 'zod';

export type CallStatus = 'ringing' | 'active' | 'ended' | 'missed' | 'declined';

export interface CallDto {
  id: string;
  callerId: string;
  video: boolean;
  status: CallStatus;
  createdAt: string;
  answeredAt: string | null;
  endedAt: string | null;
}

/** Доступ в комнату LiveKit: адрес сервера и токен участника. */
export interface CallJoinDto {
  call: CallDto;
  url: string;
  token: string;
}

export const StartCallSchema = z.object({ video: z.boolean() });
export type StartCallInput = z.infer<typeof StartCallSchema>;

/** Сколько звонок звонит, прежде чем стать пропущенным, мс. */
export const RING_MS = 45_000;

export const isLiveCall = (c: CallDto | null | undefined): boolean =>
  !!c && (c.status === 'ringing' || c.status === 'active');
