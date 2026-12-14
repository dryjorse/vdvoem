import type { CoupleDto, MessageDto, StatusDto } from './types.js';
import type { SendMessageInput } from './schemas.js';

/** События сервер → клиент. */
export interface ServerToClientEvents {
  'couple:joined': (couple: CoupleDto) => void;
  'couple:updated': (couple: CoupleDto) => void;
  'status:updated': (status: StatusDto) => void;
  'chat:message': (message: MessageDto) => void;
  'chat:typing': (payload: { userId: string; typing: boolean }) => void;
  'chat:read': (payload: { userId: string; upTo: string }) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
}

/** События клиент → сервер. */
export interface ClientToServerEvents {
  'chat:send': (
    input: SendMessageInput,
    ack: (res: { ok: true; message: MessageDto } | { ok: false; error: string }) => void,
  ) => void;
  'chat:typing': (typing: boolean) => void;
  'chat:read': (upTo: string) => void;
}
