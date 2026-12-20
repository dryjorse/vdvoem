import { estimateClockOffset, isNewerWatch, type ClockSample, type WatchSessionDto } from '@vdvoem/shared';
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
/** Лучший замер часов: задержка туда-обратно и когда сделан. Хуже него новый замер не принимаем. */
let best: { rtt: number; at: number } | null = null;
const PINGS = 8;
/** Через столько старый замер можно заменить любым новым (часы телефона понемногу уходят), мс. */
const BEST_TTL_MS = 10 * 60_000;

/**
 * Меряет разницу часов с сервером несколькими пингами по сокету (как NTP).
 * Оценку обновляем после каждого ответа (первый же пинг точнее грубой оценки по serverNow,
 * которая на плохой сети ошибается на секунды), и не заменяем точный замер более шумным.
 */
export function syncClock(): Promise<void> {
  if (measuring) return measuring;
  measuring = (async () => {
    const s = getSocket();
    if (!s?.connected) return;
    const samples: ClockSample[] = [];
    for (let i = 0; i < PINGS; i++) {
      const t0 = Date.now();
      try {
        const server: number = await s.timeout(3000).emitWithAck('clock:ping');
        samples.push({ t0, t1: Date.now(), server });
      } catch {
        continue; // потерянный замер просто пропускаем
      }
      const rtt = Math.min(...samples.map((x) => x.t1 - x.t0));
      const stale = !best || Date.now() - best.at > BEST_TTL_MS;
      // Старый замер устарел — новый принимаем не по первому пингу, а после трёх (из них берётся лучший).
      if (!best || (stale && samples.length >= 3) || rtt <= best.rtt * 1.5 + 30) {
        useClock.getState().setMeasured(estimateClockOffset(samples)!);
        if (!best || stale || rtt < best.rtt) best = { rtt, at: Date.now() };
      }
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      measuring = null;
    });
  return measuring;
}
