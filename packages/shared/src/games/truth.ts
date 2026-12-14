import { z } from 'zod';
import { DARES, TRUTHS } from './content.js';
import { GameError, otherOf, parse, pickIndex, type Engine, type Pair } from './core.js';

/** «Правда или действие»: ходят по очереди, карточки не повторяются, пока колода не кончится. */

export type CardType = 'truth' | 'dare';

export interface TruthState {
  players: Pair;
  turn: string;
  card: { type: CardType; idx: number } | null;
  used: { truth: number[]; dare: number[] };
  done: Record<string, number>;
}

export interface TruthView {
  myTurn: boolean;
  card: { type: CardType; text: string } | null;
  doneByMe: number;
  doneByPartner: number;
}

const Move = z.discriminatedUnion('t', [
  z.object({ t: z.literal('pick'), type: z.enum(['truth', 'dare']) }),
  z.object({ t: z.literal('done') }),
  z.object({ t: z.literal('skip') }),
]);

const deck = (type: CardType) => (type === 'truth' ? TRUTHS : DARES);

export const truthEngine: Engine<TruthState, TruthView> = {
  init(players, by) {
    return {
      players,
      turn: otherOf(players, by),
      card: null,
      used: { truth: [], dare: [] },
      done: Object.fromEntries(players.map((p) => [p, 0])),
    };
  },

  move(s, by, raw, rnd) {
    const m = parse(Move, raw);
    if (s.turn !== by) throw new GameError('Сейчас очередь партнёра');
    if (m.t === 'pick') {
      if (s.card) throw new GameError('Сначала выполните текущую карточку');
      const size = deck(m.type).length;
      const used = s.used[m.type].length >= size ? [] : s.used[m.type];
      const idx = pickIndex(size, rnd, used);
      return {
        state: { ...s, card: { type: m.type, idx }, used: { ...s.used, [m.type]: [...used, idx] } },
      };
    }
    if (!s.card) throw new GameError('Сначала выберите правду или действие');
    const next = { ...s, card: null, turn: otherOf(s.players, by) };
    if (m.t === 'skip') return { state: next };
    return { state: { ...next, done: { ...s.done, [by]: (s.done[by] ?? 0) + 1 } }, hearts: 2 };
  },

  view(s, viewer) {
    const partner = otherOf(s.players, viewer);
    return {
      myTurn: s.turn === viewer,
      card: s.card && { type: s.card.type, text: deck(s.card.type)[s.card.idx]! },
      doneByMe: s.done[viewer] ?? 0,
      doneByPartner: s.done[partner] ?? 0,
    };
  },

  turn: (s) => s.turn,
  finished: () => false,
};
