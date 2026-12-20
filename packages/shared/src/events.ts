import type { CoupleDto, MessageDto, StatusDto } from './types.js';
import type { SendMessageInput } from './schemas.js';
import type { CallDto } from './calls.js';
import type {
  Reaction,
  WatchChatAck,
  WatchChatMessage,
  WatchChatSendInput,
  WatchControlAck,
  WatchControlInput,
  WatchSessionDto,
} from './watch.js';
import type { AnyGameDto, Stroke } from './games/index.js';

export type ChatAck = { ok: true; message: MessageDto } | { ok: false; error: string };
export type GameAck = { ok: true; game: AnyGameDto } | { ok: false; error: string };

/** События сервер → клиент. */
export interface ServerToClientEvents {
  'couple:joined': (couple: CoupleDto) => void;
  'couple:updated': (couple: CoupleDto) => void;
  'status:updated': (status: StatusDto) => void;
  'chat:message': (message: MessageDto) => void;
  /** Сообщение изменено или удалено. */
  'chat:updated': (message: MessageDto) => void;
  'chat:typing': (payload: { userId: string; typing: boolean }) => void;
  'chat:read': (payload: { userId: string; upTo: string }) => void;
  'presence:update': (payload: { userId: string; online: boolean }) => void;
  /** null — сеанс завершён или отменён. */
  'watch:state': (session: WatchSessionDto | null) => void;
  'watch:reaction': (payload: { userId: string; kind: Reaction; position: number }) => void;
  /** Сообщение в чате текущего просмотра (не основной чат). */
  'watch:chat': (message: WatchChatMessage) => void;
  /** Состояние партии с точки зрения получателя. */
  'game:state': (game: AnyGameDto) => void;
  'game:removed': (payload: { id: string }) => void;
  'game:hearts': (hearts: number) => void;
  /** Штрих, который партнёр рисует прямо сейчас (не сохраняется). */
  'game:ink': (payload: { id: string; s: Stroke }) => void;
  /** Состояние звонка пары: входящий, идёт, завершён. */
  'call:state': (call: CallDto) => void;
}

/** События клиент → сервер. */
export interface ClientToServerEvents {
  'chat:send': (
    input: SendMessageInput,
    ack: (res: ChatAck) => void,
  ) => void;
  'chat:edit': (input: { id: string; text: string }, ack: (res: ChatAck) => void) => void;
  'chat:delete': (input: { id: string }, ack: (res: ChatAck) => void) => void;
  'chat:typing': (typing: boolean) => void;
  /** id последнего прочитанного сообщения партнёра (или ISO-время). */
  'chat:read': (upTo: string) => void;
  'watch:ready': (ready: boolean) => void;
  'watch:control': (input: WatchControlInput, ack?: (res: WatchControlAck) => void) => void;
  /** Замер часов: сервер отвечает своим временем, мс. */
  'clock:ping': (ack: (serverNow: number) => void) => void;
  'watch:react': (payload: { kind: Reaction; position: number }) => void;
  'watch:chat': (input: WatchChatSendInput, ack: (res: WatchChatAck) => void) => void;
  'game:move': (payload: { id: string; move: unknown }, ack: (res: GameAck) => void) => void;
  'game:ink': (payload: { id: string; s: Stroke }) => void;
}
