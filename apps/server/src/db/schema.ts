import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  /** Нет у тех, кто зарегистрировался через Google или Apple и не задавал пароль. */
  passwordHash: text('password_hash'),
  name: varchar('name', { length: 40 }).notNull(),
  pushToken: text('push_token'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Вход через внешних провайдеров: связь «провайдер + его id пользователя» с нашим пользователем.
 * Один пользователь может войти и по паролю, и через Google, и через Apple.
 */
export const authIdentities = pgTable(
  'auth_identities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: varchar('provider', { length: 16 }).notNull(),
    /** Неизменный id пользователя у провайдера (claim sub). */
    subject: varchar('subject', { length: 255 }).notNull(),
    email: varchar('email', { length: 254 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('auth_identities_provider_subject_idx').on(t.provider, t.subject), index('auth_identities_user_idx').on(t.userId)],
);

/**
 * Пара. Создаётся, когда первый человек открывает экран приглашения (userA),
 * и становится полной, когда второй вводит код (userB).
 */
export const couples = pgTable(
  'couples',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    inviteCode: varchar('invite_code', { length: 6 }).notNull().unique(),
    userAId: uuid('user_a_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userBId: uuid('user_b_id').references(() => users.id, { onDelete: 'cascade' }),
    startedOn: date('started_on'),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
    /** Сердечки, заработанные парой в играх. */
    hearts: integer('hearts').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('couples_user_a_idx').on(t.userAId), index('couples_user_b_idx').on(t.userBId)],
);

export const statuses = pgTable('statuses', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  mood: varchar('mood', { length: 16 }).notNull(),
  text: varchar('text', { length: 60 }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Файлы чата: фото, видео, голосовые, музыка, документы. Сам файл — в хранилище по storageKey. */
export const chatFiles = pgTable(
  'chat_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coupleId: uuid('couple_id')
      .notNull()
      .references(() => couples.id, { onDelete: 'cascade' }),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** «<пара>/<случайные байты>.<расширение>» — ссылку не угадать. */
    storageKey: varchar('storage_key', { length: 160 }).notNull().unique(),
    kind: varchar('kind', { length: 8 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    mime: varchar('mime', { length: 120 }).notNull(),
    size: integer('size').notNull(),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    waveform: jsonb('waveform').$type<number[]>(),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [index('chat_files_couple_idx').on(t.coupleId)],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: varchar('client_id', { length: 64 }),
    coupleId: uuid('couple_id')
      .notNull()
      .references(() => couples.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    // Миллисекунды, как в JS: иначе время из ответа не совпадает с базой и сравнения «до такого-то» промахиваются.
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().default(sql`now()`),
    readAt: timestamp('read_at', { withTimezone: true, precision: 3 }),
    editedAt: timestamp('edited_at', { withTimezone: true, precision: 3 }),
    /** Удалено у обоих: текст и вложение стираются, остаётся «Сообщение удалено». */
    deletedAt: timestamp('deleted_at', { withTimezone: true, precision: 3 }),
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => messages.id, { onDelete: 'set null' }),
    attachmentId: uuid('attachment_id').references(() => chatFiles.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('messages_couple_created_idx').on(t.coupleId, t.createdAt),
    // Быстрый подсчёт непрочитанных.
    // Для ON DELETE SET NULL у ответов и поиска ответов.
    index('messages_reply_to_idx').on(t.replyToId),
    uniqueIndex('messages_attachment_idx').on(t.attachmentId),
    index('messages_unread_idx').on(t.coupleId).where(sql`${t.readAt} is null`),
  ],
);

export type User = typeof users.$inferSelect;
export type AuthIdentity = typeof authIdentities.$inferSelect;
export type Couple = typeof couples.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Status = typeof statuses.$inferSelect;

/** Текущий сеанс совместного просмотра. Одна строка на пару: новый сеанс заменяет старый. */
export const watchSessions = pgTable('watch_sessions', {
  coupleId: uuid('couple_id')
    .primaryKey()
    .references(() => couples.id, { onDelete: 'cascade' }),
  id: uuid('id').notNull().defaultRandom(),
  url: text('url').notNull(),
  title: varchar('title', { length: 120 }),
  provider: varchar('provider', { length: 16 }).notNull(),
  videoId: varchar('video_id', { length: 64 }),
  sync: varchar('sync', { length: 8 }).notNull(),
  stage: varchar('stage', { length: 8 }).notNull().default('lobby'),
  startedBy: uuid('started_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  ready: jsonb('ready').$type<string[]>().notNull().default([]),
  playing: boolean('playing').notNull().default(false),
  position: doublePrecision('position').notNull().default(0),
  anchorAt: timestamp('anchor_at', { withTimezone: true }).notNull().defaultNow(),
  /** Версия состояния: +1 при каждом изменении. Клиенты отбрасывают устаревшие. */
  rev: integer('rev').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type WatchSession = typeof watchSessions.$inferSelect;

/** Партия в одной из игр. Состояние целиком в state (jsonb), его меняют движки из @vdvoem/shared. */
export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coupleId: uuid('couple_id')
      .notNull()
      .references(() => couples.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 16 }).notNull(),
    state: jsonb('state').notNull(),
    finished: boolean('finished').notNull().default(false),
    turn: uuid('turn'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('games_couple_updated_idx').on(t.coupleId, t.updatedAt)],
);

export type Game = typeof games.$inferSelect;

/** Звонки пары: и текущий (ringing/active), и история. */
export const calls = pgTable(
  'calls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    coupleId: uuid('couple_id')
      .notNull()
      .references(() => couples.id, { onDelete: 'cascade' }),
    callerId: uuid('caller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    video: boolean('video').notNull(),
    status: varchar('status', { length: 10 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('calls_couple_created_idx').on(t.coupleId, t.createdAt)],
);

export type Call = typeof calls.$inferSelect;

export type ChatFile = typeof chatFiles.$inferSelect;
