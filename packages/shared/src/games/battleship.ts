import { z } from 'zod';
import { GameError, otherOf, parse, type Engine, type Pair, type Rnd } from './core.js';

/** Морской бой по классическим правилам: поле 10×10, корабли не касаются, попал — стреляешь ещё. */

export const SEA = 10;
export const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1] as const;

export interface Shot {
  cell: number;
  hit: boolean;
}

export interface SeaState {
  players: Pair;
  phase: 'setup' | 'play' | 'over';
  ready: string[];
  /** Корабли каждого игрока: список клеток каждого корабля. */
  ships: Record<string, number[][]>;
  /** Выстрелы игрока по полю соперника. */
  shots: Record<string, number[]>;
  turn: string;
  winner: string | null;
  last: { by: string; cell: number; hit: boolean; sunk: boolean } | null;
}

export interface SeaView {
  phase: SeaState['phase'];
  myReady: boolean;
  partnerReady: boolean;
  myTurn: boolean;
  winner: 'me' | 'partner' | null;
  /** Моё поле: мои корабли и выстрелы соперника. */
  mine: { ships: number[][]; incoming: Shot[] };
  /** Поле соперника: только то, что я знаю. */
  enemy: { shots: Shot[]; sunk: number[][]; around: number[] };
  myLeft: number;
  enemyLeft: number;
  last: { byMe: boolean; cell: number; hit: boolean; sunk: boolean } | null;
}

const neighbours = (cell: number): number[] => {
  const r = Math.floor(cell / SEA);
  const c = cell % SEA;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr;
      const cc = c + dc;
      if ((dr || dc) && rr >= 0 && rr < SEA && cc >= 0 && cc < SEA) out.push(rr * SEA + cc);
    }
  return out;
};

/** Случайная расстановка флота без касаний. */
export function placeFleet(rnd: Rnd): number[][] {
  for (;;) {
    const taken = new Set<number>();
    const ships: number[][] = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let attempt = 0; attempt < 200 && !placed; attempt++) {
        const horizontal = rnd() < 0.5;
        const r = Math.floor(rnd() * (horizontal ? SEA : SEA - len + 1));
        const c = Math.floor(rnd() * (horizontal ? SEA - len + 1 : SEA));
        const cells = Array.from({ length: len }, (_, i) => (horizontal ? r * SEA + c + i : (r + i) * SEA + c));
        if (cells.some((x) => taken.has(x) || neighbours(x).some((n) => taken.has(n)))) continue;
        cells.forEach((x) => taken.add(x));
        ships.push(cells);
        placed = true;
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok) return ships;
  }
}

const isSunk = (ship: number[], shots: number[]) => ship.every((c) => shots.includes(c));
const sunkShips = (ships: number[][], shots: number[]) => ships.filter((s) => isSunk(s, shots));
const aroundSunk = (sunk: number[][]) => {
  const all = new Set(sunk.flat());
  const out = new Set<number>();
  sunk.flat().forEach((c) => neighbours(c).forEach((n) => !all.has(n) && out.add(n)));
  return [...out];
};

const Move = z.discriminatedUnion('t', [
  z.object({ t: z.literal('shuffle') }),
  z.object({ t: z.literal('ready') }),
  z.object({ t: z.literal('fire'), cell: z.number().int().min(0).max(SEA * SEA - 1) }),
]);

export const seaEngine: Engine<SeaState, SeaView> = {
  init(players, by, rnd) {
    return {
      players,
      phase: 'setup',
      ready: [],
      ships: Object.fromEntries(players.map((p) => [p, placeFleet(rnd)])),
      shots: Object.fromEntries(players.map((p) => [p, []])),
      turn: otherOf(players, by),
      winner: null,
      last: null,
    };
  },

  move(s, by, raw, rnd) {
    const m = parse(Move, raw);
    const foe = otherOf(s.players, by);
    if (m.t === 'shuffle') {
      if (s.phase !== 'setup' || s.ready.includes(by)) throw new GameError('Корабли уже расставлены');
      return { state: { ...s, ships: { ...s.ships, [by]: placeFleet(rnd) } } };
    }
    if (m.t === 'ready') {
      if (s.phase !== 'setup') throw new GameError('Бой уже идёт');
      const ready = s.ready.includes(by) ? s.ready : [...s.ready, by];
      return { state: { ...s, ready, phase: ready.length === 2 ? 'play' : 'setup' } };
    }
    if (s.phase !== 'play') throw new GameError(s.phase === 'setup' ? 'Ждём, пока оба расставят корабли' : 'Бой окончен');
    if (s.turn !== by) throw new GameError('Сейчас стреляет партнёр');
    const mine = s.shots[by]!;
    if (mine.includes(m.cell)) throw new GameError('Сюда уже стреляли');
    if (aroundSunk(sunkShips(s.ships[foe]!, mine)).includes(m.cell)) throw new GameError('Рядом с потопленным кораблём пусто');
    const shots = [...mine, m.cell];
    const ship = s.ships[foe]!.find((sh) => sh.includes(m.cell));
    const hit = !!ship;
    const sunk = !!ship && isSunk(ship, shots);
    const won = s.ships[foe]!.every((sh) => isSunk(sh, shots));
    return {
      state: {
        ...s,
        shots: { ...s.shots, [by]: shots },
        turn: hit ? by : foe,
        phase: won ? 'over' : 'play',
        winner: won ? by : null,
        last: { by, cell: m.cell, hit, sunk },
      },
      hearts: won ? 10 : 0,
    };
  },

  view(s, viewer) {
    const foe = otherOf(s.players, viewer);
    const myShots = s.shots[viewer]!;
    const theirShots = s.shots[foe]!;
    const myShips = s.ships[viewer]!;
    const foeShips = s.ships[foe]!;
    const asShots = (shots: number[], ships: number[][]): Shot[] =>
      shots.map((cell) => ({ cell, hit: ships.some((sh) => sh.includes(cell)) }));
    const sunk = sunkShips(foeShips, myShots);
    return {
      phase: s.phase,
      myReady: s.ready.includes(viewer),
      partnerReady: s.ready.includes(foe),
      myTurn: s.phase === 'play' && s.turn === viewer,
      winner: s.winner === null ? null : s.winner === viewer ? 'me' : 'partner',
      mine: { ships: myShips, incoming: asShots(theirShots, myShips) },
      enemy: {
        shots: asShots(myShots, foeShips),
        // После окончания показываем и непотопленные корабли соперника.
        sunk: s.phase === 'over' ? foeShips : sunk,
        around: aroundSunk(sunk),
      },
      myLeft: myShips.length - sunkShips(myShips, theirShots).length,
      enemyLeft: foeShips.length - sunk.length,
      last: s.last && { byMe: s.last.by === viewer, cell: s.last.cell, hit: s.last.hit, sunk: s.last.sunk },
    };
  },

  turn: (s) => (s.phase === 'play' ? s.turn : null),
  finished: (s) => s.phase === 'over',
};
