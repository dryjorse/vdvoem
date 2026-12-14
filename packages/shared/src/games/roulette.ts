import { z } from 'zod';
import { DATE_IDEAS, type IdeaCat } from './content.js';
import { GameError, parse, pickIndex, type Engine, type Pair } from './core.js';

/** «Свидание-рулетка»: крутите колесо, оба видят одну и ту же идею, понравившиеся сохраняются. */

export interface RouletteState {
  players: Pair;
  spins: number;
  current: { idx: number; by: string } | null;
  recent: number[];
  favorites: number[];
}

export interface IdeaView {
  idx: number;
  text: string;
  cat: IdeaCat;
  budget: 0 | 1 | 2;
}

export interface RouletteView {
  spins: number;
  current: (IdeaView & { byMe: boolean }) | null;
  favorites: IdeaView[];
}

const Move = z.discriminatedUnion('t', [
  z.object({ t: z.literal('spin'), cat: z.enum(['home', 'out', 'any']).default('any') }),
  z.object({ t: z.literal('fav'), idx: z.number().int().min(0) }),
]);

const idea = (idx: number): IdeaView => ({ idx, ...DATE_IDEAS[idx]! });

export const rouletteEngine: Engine<RouletteState, RouletteView> = {
  init(players) {
    return { players, spins: 0, current: null, recent: [], favorites: [] };
  },

  move(s, by, raw, rnd) {
    const m = parse(Move, raw);
    if (m.t === 'fav') {
      if (!DATE_IDEAS[m.idx]) throw new GameError('Нет такой идеи');
      const favorites = s.favorites.includes(m.idx) ? s.favorites.filter((i) => i !== m.idx) : [m.idx, ...s.favorites];
      return { state: { ...s, favorites } };
    }
    const otherCat = (i: number) => m.cat !== 'any' && DATE_IDEAS[i]!.cat !== m.cat;
    const skip = DATE_IDEAS.flatMap((_, i) => (otherCat(i) || s.recent.includes(i) ? [i] : []));
    // Если недавние исчерпали категорию, разрешаем повторы внутри неё.
    const skipOrCat = skip.length < DATE_IDEAS.length ? skip : DATE_IDEAS.flatMap((_, i) => (otherCat(i) ? [i] : []));
    const idx = pickIndex(DATE_IDEAS.length, rnd, skipOrCat);
    return {
      state: { ...s, spins: s.spins + 1, current: { idx, by }, recent: [idx, ...s.recent].slice(0, 12) },
    };
  },

  view(s, viewer) {
    return {
      spins: s.spins,
      current: s.current && { ...idea(s.current.idx), byMe: s.current.by === viewer },
      favorites: s.favorites.map(idea),
    };
  },

  turn: () => null,
  finished: () => false,
};
