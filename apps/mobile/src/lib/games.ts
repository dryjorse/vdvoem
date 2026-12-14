import { useQuery } from '@tanstack/react-query';
import type { AnyGameDto, GameDto, GameKind, GamesOverview, Stroke } from '@vdvoem/shared';
import { api } from './api';
import { keys, queryClient } from './queryClient';
import { usePaired } from './queries';
import { getSocket } from './realtime';

const byNewest = (a: AnyGameDto, b: AnyGameDto) =>
  Number(a.finished) - Number(b.finished) || b.updatedAt.localeCompare(a.updatedAt);

export function upsertGame(g: AnyGameDto) {
  queryClient.setQueryData<GamesOverview>(keys.games, (prev) => {
    if (!prev) return prev;
    const old = prev.games.find((x) => x.id === g.id);
    // Ответ на свой ход и событие сокета могут прийти в любом порядке: старое не затирает новое.
    if (old && old.updatedAt > g.updatedAt) return prev;
    return { ...prev, games: [g, ...prev.games.filter((x) => x.id !== g.id)].sort(byNewest) };
  });
}

export function removeGame(id: string) {
  queryClient.setQueryData<GamesOverview>(keys.games, (prev) => prev && { ...prev, games: prev.games.filter((g) => g.id !== id) });
}

export function setHearts(hearts: number) {
  queryClient.setQueryData<GamesOverview>(keys.games, (prev) => prev && { ...prev, hearts });
}

export function useGames() {
  const paired = usePaired();
  return useQuery({ queryKey: keys.games, queryFn: api.games, enabled: !!paired });
}

/** Последняя партия нужного вида (незаконченная, если есть). */
export function useGameOf<K extends GameKind>(kind: K): GameDto<K> | null {
  const { data } = useGames();
  return (data?.games.find((g) => g.kind === kind) as GameDto<K> | undefined) ?? null;
}

/** Ход через сокет, если он подключён, иначе через REST. Ошибку можно показать человеку. */
export async function sendMove(id: string, move: unknown): Promise<AnyGameDto> {
  const s = getSocket();
  const game = s?.connected
    ? await s
        .timeout(8000)
        .emitWithAck('game:move', { id, move })
        .then((r) => {
          if (!r.ok) throw new Error(r.error);
          return r.game;
        })
    : await api.gameMove(id, move);
  upsertGame(game);
  return game;
}

export async function startGame(kind: GameKind, fresh = false) {
  const g = await api.startGame(kind, fresh);
  upsertGame(g);
  if (!queryClient.getQueryData(keys.games)) queryClient.invalidateQueries({ queryKey: keys.games });
  return g;
}

/* Живые штрихи партнёра в «Рисуй и угадывай». */
type InkListener = (p: { id: string; s: Stroke }) => void;
const inkListeners = new Set<InkListener>();
export function emitInk(p: { id: string; s: Stroke }) {
  inkListeners.forEach((l) => l(p));
}
export function onInk(l: InkListener) {
  inkListeners.add(l);
  return () => {
    inkListeners.delete(l);
  };
}
export function sendInk(id: string, s: Stroke) {
  getSocket()?.volatile.emit('game:ink', { id, s });
}
