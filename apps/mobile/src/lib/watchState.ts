import { isNewerWatch, measureClockOffset, type WatchSessionDto } from '@vdvoem/shared';
import { keys, queryClient } from './queryClient';
import { getSocket } from './realtime';
import { useClock } from './watchBus';

/**
 * Новое состояние совместного просмотра (из сокета или из GET /watch).
 * Устаревшее (меньший rev того же сеанса) не затирает более новое: ответы могут прийти не по порядку.
 */
export function applyWatchState(w: WatchSessionDto | null) {
  const prev = queryClient.getQueryData<WatchSessionDto | null>(keys.watch);
  if (!isNewerWatch(prev, w)) return;
  if (w) useClock.getState().sync(w.serverNow);
  queryClient.setQueryData(keys.watch, w);
}

/** Для GET /watch: если по сокету уже пришло более новое состояние, оставляем его. */
export function newestWatch(w: WatchSessionDto | null): WatchSessionDto | null {
  const prev = queryClient.getQueryData<WatchSessionDto | null>(keys.watch);
  return isNewerWatch(prev, w) ? w : (prev ?? null);
}

let measuring: Promise<void> | null = null;

/** Меряет разницу часов с сервером несколькими пингами по сокету (как NTP). */
export function syncClock(): Promise<void> {
  if (measuring) return measuring;
  measuring = (async () => {
    const s = getSocket();
    if (!s?.connected) return;
    const offset = await measureClockOffset(() => s.timeout(3000).emitWithAck('clock:ping'));
    if (offset !== null) useClock.getState().setMeasured(offset);
  })()
    .catch(() => undefined)
    .finally(() => {
      measuring = null;
    });
  return measuring;
}
