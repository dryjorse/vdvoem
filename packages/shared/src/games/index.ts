import { z } from 'zod';
import { seaEngine, type SeaView } from './battleship.js';
import type { Engine } from './core.js';
import { drawEngine, type DrawView } from './draw.js';
import { compatEngine, whoEngine, type QuizView } from './quiz.js';
import { rouletteEngine, type RouletteView } from './roulette.js';
import { tttEngine, type TttView } from './tictactoe.js';
import { truthEngine, type TruthView } from './truth.js';

export * from './core.js';
export * from './content.js';
export * from './quiz.js';
export * from './tictactoe.js';
export * from './battleship.js';
export * from './draw.js';
export * from './truth.js';
export * from './roulette.js';

export const GAME_KINDS = ['who', 'draw', 'truth', 'compat', 'sea', 'ttt', 'roulette'] as const;
export type GameKind = (typeof GAME_KINDS)[number];

export interface GameViews {
  who: QuizView;
  compat: QuizView;
  ttt: TttView;
  sea: SeaView;
  draw: DrawView;
  truth: TruthView;
  roulette: RouletteView;
}

export const GAME_META: Record<GameKind, { title: string; meta: string; lead: string }> = {
  who: { title: 'Кто из нас?', meta: '5 вопросов', lead: 'Отвечайте по отдельности и узнайте, насколько совпадаете' },
  draw: { title: 'Рисуй и угадывай', meta: 'по очереди', lead: 'Один рисует слово, второй угадывает. 6 раундов' },
  truth: { title: 'Правда или действие', meta: 'для вечера', lead: 'Ходите по очереди: честный ответ или маленькое задание' },
  compat: { title: 'Совместимость', meta: 'тест · 12 вопросов', lead: 'Одинаковые вопросы о вкусах и планах. Сколько совпадёт?' },
  sea: { title: 'Морской бой', meta: 'онлайн', lead: 'Классика: поле 10×10, попал — стреляешь ещё' },
  ttt: { title: 'Крестики-нолики', meta: 'быстрая партия', lead: 'Три в ряд. Приглашённый ходит первым' },
  roulette: { title: 'Свидание-рулетка', meta: 'идеи на вечер', lead: 'Крутите колесо и выбирайте, чем заняться вместе' },
};

/** Движки по видам. Тип состояния у каждого свой, поэтому здесь он стёрт. */
export const ENGINES: Record<GameKind, Engine<any, unknown>> = {
  who: whoEngine,
  compat: compatEngine,
  ttt: tttEngine,
  sea: seaEngine,
  draw: drawEngine,
  truth: truthEngine,
  roulette: rouletteEngine,
};

export interface GameDto<K extends GameKind = GameKind> {
  id: string;
  kind: K;
  finished: boolean;
  /** Чей ход: 'me', 'partner' или null (ходят оба). */
  turn: 'me' | 'partner' | null;
  view: GameViews[K];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type AnyGameDto = { [K in GameKind]: GameDto<K> }[GameKind];

export interface GamesOverview {
  /** Сердечки пары за все игры. */
  hearts: number;
  /** Незаконченные партии и последние законченные, новые сверху. */
  games: AnyGameDto[];
}

export const StartGameSchema = z.object({
  kind: z.enum(GAME_KINDS),
  /** true — начать заново, даже если есть незаконченная партия этого вида. */
  fresh: z.boolean().optional(),
});
export type StartGameInput = z.infer<typeof StartGameSchema>;
