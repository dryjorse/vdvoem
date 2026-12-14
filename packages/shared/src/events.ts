import type { CoupleDto, MessageDto, StatusDto } from './types.js';
import type { SendMessageInput } from './schemas.js';
import type { Reaction, WatchControlInput, WatchSessionDto } from './watch.js';

/** События сервер → клиент. */
export interface ServerToClientEvents {
  'couple:joined': (couple: CoupleDto) => void;
  'couple:updated': (couple: CoupleDto) => void;
  'status:updated': (status: StatusDto) => void;
  'chat:message': (message: MessageDto) => void;
  'chat:typing': (payload: { userId: string; typing: boolean }) => void;
  'chat:read': (payload: { userId: string; upTo: string }) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  /** null — сеанс завершён или отменён. */
  'watch:state': (session: WatchSessionDto | null) => void;
  'watch:reaction': (payload: { userId: string; kind: Reaction; position: number }) => void;
}

/** События клиент → сервер. */
export interface ClientToServerEvents {
  'chat:send': (
    input: SendMessageInput,
    ack: (res: { ok: true; message: MessageDto } | { ok: false; error: string }) => void,
  ) => void;
  'chat:typing': (typing: boolean) => void;
  'chat:read': (upTo: string) => void;
  'watch:ready': (ready: boolean) => void;
  'watch:control': (input: WatchControlInput) => void;
  'watch:react': (payload: { kind: Reaction; position: number }) => void;
}
