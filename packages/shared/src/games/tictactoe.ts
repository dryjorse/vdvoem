import { z } from 'zod';
import { GameError, otherOf, parse, type Engine, type Pair } from './core.js';

export type Mark = 'x' | 'o';

export interface TttState {
  players: Pair;
  /** Кто играет крестиками и ходит первым. */
  x: string;
  board: (Mark | null)[];
  turn: string;
  winner: string | 'draw' | null;
  line: number[] | null;
}

export interface TttView {
  board: (Mark | null)[];
  myMark: Mark;
  myTurn: boolean;
  winner: 'me' | 'partner' | 'draw' | null;
  line: number[] | null;
}

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

const Move = z.object({ cell: z.number().int().min(0).max(8) });

export const tttEngine: Engine<TttState, TttView> = {
  // Первым ходит тот, кого пригласили: так приглашённому сразу есть чем заняться.
  init(players, by) {
    const x = otherOf(players, by);
    return { players, x, board: Array(9).fill(null), turn: x, winner: null, line: null };
  },

  move(s, by, raw) {
    if (s.winner) throw new GameError('Партия окончена');
    if (s.turn !== by) throw new GameError('Сейчас ход партнёра');
    const { cell } = parse(Move, raw);
    if (s.board[cell]) throw new GameError('Клетка занята');
    const mark: Mark = by === s.x ? 'x' : 'o';
    const board = s.board.map((c, i) => (i === cell ? mark : c));
    const line = LINES.find((l) => l.every((i) => board[i] === mark)) ?? null;
    const full = board.every(Boolean);
    const winner = line ? by : full ? 'draw' : null;
    return {
      state: { ...s, board, line, winner, turn: winner ? s.turn : otherOf(s.players, by) },
      hearts: winner ? 5 : 0,
    };
  },

  view(s, viewer) {
    return {
      board: s.board,
      myMark: viewer === s.x ? 'x' : 'o',
      myTurn: !s.winner && s.turn === viewer,
      winner: s.winner === null ? null : s.winner === 'draw' ? 'draw' : s.winner === viewer ? 'me' : 'partner',
      line: s.line,
    };
  },

  turn: (s) => (s.winner ? null : s.turn),
  finished: (s) => s.winner !== null,
};
