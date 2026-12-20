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

export const SendMessageSchema = z.object({
  /** Клиентский id для оптимистичного UI и дедупликации. */
  clientId: z.string().min(1).max(64),
  text: z.string().trim().min(1).max(4000),
  /** Ответ на сообщение. */
  replyToId: z.uuid().optional(),
});
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

export const EditMessageSchema = z.object({ text: z.string().trim().min(1).max(4000) });
export type EditMessageInput = z.infer<typeof EditMessageSchema>;

/** До какого сообщения прочитано: id сообщения или ISO-время. */
export const MarkReadSchema = z.object({ upTo: z.string().min(1).max(64) });
export type MarkReadInput = z.infer<typeof MarkReadSchema>;

export const PushTokenSchema = z.object({ token: z.string().min(1).max(256) });
