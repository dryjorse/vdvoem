import { z } from 'zod';
import { MOODS } from './moods.js';

export const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'Минимум 8 символов').max(128),
  name: z.string().trim().min(1).max(40),
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const OAUTH_PROVIDERS = ['google', 'apple'] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

/** Вход через Google или Apple: приложение присылает id-токен провайдера, сервер его проверяет. */
export const OAuthLoginSchema = z.object({
  provider: z.enum(OAUTH_PROVIDERS),
  idToken: z.string().min(20).max(8192),
  /** Apple отдаёт имя только приложению и только при первом входе, поэтому оно приходит отдельно. */
  name: z.string().trim().max(40).optional(),
});
export type OAuthLoginInput = z.infer<typeof OAuthLoginSchema>;

export const INVITE_CODE_LENGTH = 6;
/** Без похожих символов (0/O, 1/I/L). */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const JoinCoupleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .length(INVITE_CODE_LENGTH),
});
export type JoinCoupleInput = z.infer<typeof JoinCoupleSchema>;

export const UpdateCoupleSchema = z.object({
  /** Дата начала отношений, YYYY-MM-DD. */
  startedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type UpdateCoupleInput = z.infer<typeof UpdateCoupleSchema>;

export const SetStatusSchema = z.object({
  mood: z.enum(MOODS),
  text: z.string().trim().max(60).optional(),
});
export type SetStatusInput = z.infer<typeof SetStatusSchema>;

export const SendMessageSchema = z
  .object({
    /** Клиентский id для оптимистичного UI и дедупликации. */
    clientId: z.string().min(1).max(64),
    /** Подпись к вложению может быть пустой. */
    text: z.string().trim().max(4000).default(''),
    /** Ответ на сообщение. */
    replyToId: z.uuid().optional(),
    /** id загруженного файла (POST /chat/files). */
    attachmentId: z.uuid().optional(),
  })
  .refine((m) => m.text.length > 0 || !!m.attachmentId, { message: 'Пустое сообщение', path: ['text'] });
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

export const EditMessageSchema = z.object({ text: z.string().trim().min(1).max(4000) });
export type EditMessageInput = z.infer<typeof EditMessageSchema>;

/** Что приложение знает о файле, когда загружает его (сервер не разбирает медиа сам). */
export const ChatFileMetaSchema = z.object({
  kind: z.enum(['image', 'video', 'voice', 'audio', 'file']),
  width: z.coerce.number().int().positive().max(20000).optional(),
  height: z.coerce.number().int().positive().max(20000).optional(),
  durationMs: z.coerce.number().int().nonnegative().max(24 * 3600_000).optional(),
  /** JSON-массив чисел 0–1, до 64 значений. */
  waveform: z
    .string()
    .max(2000)
    .optional()
    .transform((s, ctx) => {
      if (!s) return undefined;
      try {
        const a = JSON.parse(s);
        if (Array.isArray(a) && a.length <= 64 && a.every((x) => typeof x === 'number' && x >= 0 && x <= 1)) return a as number[];
      } catch {
        /* ниже */
      }
      ctx.addIssue({ code: 'custom', message: 'Некорректная волна' });
      return z.NEVER;
    }),
});
export type ChatFileMeta = z.infer<typeof ChatFileMetaSchema>;

/** Сколько можно загрузить в чат за раз, МБ (сервер может уменьшить переменной CHAT_FILE_MAX_MB). */
export const CHAT_FILE_MAX_MB = 50;

/** До какого сообщения прочитано: id сообщения или ISO-время. */
export const MarkReadSchema = z.object({ upTo: z.string().min(1).max(64) });
export type MarkReadInput = z.infer<typeof MarkReadSchema>;

export const PushTokenSchema = z.object({ token: z.string().min(1).max(256) });
