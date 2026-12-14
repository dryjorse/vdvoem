import { z } from 'zod';
import { DRAW_WORDS } from './content.js';
import { GameError, otherOf, parse, pickIndex, type Engine, type Pair } from './core.js';

/**
 * «Рисуй и угадывай». Ведущие чередуются, всего DRAW_ROUNDS раундов.
 * Координаты штрихов нормированы в 0…1000, чтобы рисунок одинаково выглядел на любых экранах.
 */

export const DRAW_ROUNDS = 6;
export const INK_COLORS = ['#3A1D3F', '#D63A62', '#FF7A59', '#FFB547', '#3BB273', '#4C7BF4', '#8E5BE8', '#FFFFFF'] as const;

export const StrokeSchema = z.object({
  c: z.enum(INK_COLORS),
  w: z.number().min(2).max(60),
  /** Плоский список x0,y0,x1,y1,… */
  p: z.array(z.number().int().min(0).max(1000)).min(2).max(2000),
});
export type Stroke = z.infer<typeof StrokeSchema>;

const MAX_STROKES = 600;

export interface DrawState {
  players: Pair;
  round: number;
  drawer: string;
  word: number;
  used: number[];
  strokes: Stroke[];
  guesses: { by: string; text: string; ok: boolean }[];
  phase: 'drawing' | 'revealed' | 'over';
  solved: number;
  /** Счётчик правок рисунка: клиент по нему понимает, что рисунок сменился целиком. */
  rev: number;
}

export interface DrawView {
  round: number;
  rounds: number;
  amDrawer: boolean;
  /** Слово видно ведущему всегда, отгадывающему — после раунда. */
  word: string | null;
  letters: number;
  strokes: Stroke[];
  guesses: { mine: boolean; text: string; ok: boolean }[];
  phase: DrawState['phase'];
  solved: number;
  rev: number;
}

export const normalizeGuess = (t: string) =>
  t.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');

const Move = z.discriminatedUnion('t', [
  z.object({ t: z.literal('stroke'), s: StrokeSchema }),
  z.object({ t: z.literal('undo') }),
  z.object({ t: z.literal('clear') }),
  z.object({ t: z.literal('skip') }),
  z.object({ t: z.literal('guess'), text: z.string().trim().min(1).max(40) }),
  z.object({ t: z.literal('giveup') }),
  z.object({ t: z.literal('next') }),
]);

export const drawEngine: Engine<DrawState, DrawView> = {
  init(players, by, rnd) {
    const word = pickIndex(DRAW_WORDS.length, rnd);
    return {
      players,
      round: 0,
      drawer: by,
      word,
      used: [word],
      strokes: [],
      guesses: [],
      phase: 'drawing',
      solved: 0,
      rev: 0,
    };
  },

  move(s, by, raw, rnd) {
    const m = parse(Move, raw);
    if (s.phase === 'over') throw new GameError('Игра окончена');
    const drawerOnly = () => {
      if (by !== s.drawer) throw new GameError('Сейчас рисует партнёр');
      if (s.phase !== 'drawing') throw new GameError('Раунд уже закончился');
    };
    switch (m.t) {
      case 'stroke':
        drawerOnly();
        if (s.strokes.length >= MAX_STROKES) throw new GameError('Холст переполнен, очистите его');
        return { state: { ...s, strokes: [...s.strokes, m.s] } };
      case 'undo':
        drawerOnly();
        return { state: { ...s, strokes: s.strokes.slice(0, -1), rev: s.rev + 1 } };
      case 'clear':
        drawerOnly();
        return { state: { ...s, strokes: [], rev: s.rev + 1 } };
      case 'skip': {
        drawerOnly();
        const word = pickIndex(DRAW_WORDS.length, rnd, s.used);
        return { state: { ...s, word, used: [...s.used, word], strokes: [], guesses: [], rev: s.rev + 1 } };
      }
      case 'guess': {
        if (by === s.drawer) throw new GameError('Ведущий не угадывает');
        if (s.phase !== 'drawing') throw new GameError('Раунд уже закончился');
        const ok = normalizeGuess(m.text) === normalizeGuess(DRAW_WORDS[s.word]!);
        const guesses = [...s.guesses, { by, text: m.text, ok }].slice(-30);
        return ok
          ? { state: { ...s, guesses, phase: 'revealed', solved: s.solved + 1 }, hearts: 10 }
          : { state: { ...s, guesses } };
      }
      case 'giveup':
        if (s.phase !== 'drawing') throw new GameError('Раунд уже закончился');
        return { state: { ...s, phase: 'revealed' } };
      case 'next': {
        if (s.phase !== 'revealed') throw new GameError('Раунд ещё идёт');
        const round = s.round + 1;
        if (round >= DRAW_ROUNDS) return { state: { ...s, phase: 'over' } };
        const word = pickIndex(DRAW_WORDS.length, rnd, s.used);
        return {
          state: {
            ...s,
            round,
            drawer: otherOf(s.players, s.drawer),
            word,
            used: [...s.used, word],
            strokes: [],
            guesses: [],
            phase: 'drawing',
            rev: s.rev + 1,
          },
        };
      }
    }
  },

  view(s, viewer) {
    const amDrawer = viewer === s.drawer;
    const word = DRAW_WORDS[s.word]!;
    return {
      round: s.round,
      rounds: DRAW_ROUNDS,
      amDrawer,
      word: amDrawer || s.phase !== 'drawing' ? word : null,
      letters: word.length,
      strokes: s.strokes,
      guesses: s.guesses.map((g) => ({ mine: g.by === viewer, text: g.text, ok: g.ok })),
      phase: s.phase,
      solved: s.solved,
      rev: s.rev,
    };
  },

  turn: () => null,
  finished: (s) => s.phase === 'over',
};
