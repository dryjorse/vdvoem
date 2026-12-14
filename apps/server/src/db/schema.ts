import { sql } from 'drizzle-orm';
import { date, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: varchar('name', { length: 40 }).notNull(),
  pushToken: text('push_token'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().default(sql`now()`),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [index('messages_couple_created_idx').on(t.coupleId, t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Couple = typeof couples.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Status = typeof statuses.$inferSelect;
