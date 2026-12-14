/** Общие типы движка игр. Движки чистые: состояние → ход → новое состояние. */

/** Источник случайности [0, 1). На сервере — криптостойкий, в тестах — детерминированный. */
export type Rnd = () => number;

export type Pair = readonly [string, string];

/** Ошибка хода, которую можно показать человеку. */
export class GameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameError';
  }
}

export interface MoveResult<S> {
  state: S;
  /** Сколько сердечек заработала пара этим ходом. */
  hearts?: number;
}

export interface Engine<S, V> {
  init(players: Pair, by: string, rnd: Rnd): S;
  move(s: S, by: string, move: unknown, rnd: Rnd): MoveResult<S>;
  /** Что видит конкретный игрок (без чужих секретов). */
  view(s: S, viewer: string): V;
  /** Чей ход; null — ходят оба или очередь не важна. */
  turn(s: S): string | null;
  finished(s: S): boolean;
}

export const otherOf = (players: Pair, id: string) => (players[0] === id ? players[1] : players[0]);

export function pickIndex(n: number, rnd: Rnd, exclude: readonly number[] = []): number {
  const free: number[] = [];
  for (let i = 0; i < n; i++) if (!exclude.includes(i)) free.push(i);
  const pool = free.length ? free : Array.from({ length: n }, (_, i) => i);
  return pool[Math.floor(rnd() * pool.length)]!;
}

export function shuffle<T>(arr: readonly T[], rnd: Rnd): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) throw new GameError('Некорректный ход');
  return r.data;
}
