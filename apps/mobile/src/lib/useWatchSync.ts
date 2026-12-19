import { useCallback, useEffect, useMemo, type RefObject } from 'react';
import { create } from 'zustand';
import { WatchSync, type PlayerSample, type WatchControlAck, type WatchControlInput, type WatchSessionDto } from '@vdvoem/shared';
import type { VideoHandle } from '../components/watch/types';
import { getSocket } from './realtime';
import { useClock } from './watchBus';
import { applyWatchState, syncClock } from './watchState';

/** Позиция для полосы прогресса и кнопок. Отдельный стор, чтобы экран не перерисовывался целиком. */
export const useWatchProgress = create<{ time: number; duration: number | null; playing: boolean }>(() => ({
  time: 0,
  duration: null,
  playing: false,
}));

const TICK_MS = 300;
const CLOCK_RESYNC_MS = 60_000;

/**
 * Связывает плеер с общим состоянием сеанса через WatchSync (см. packages/shared/src/watchSync.ts).
 * Возвращает onSample для плеера и control для кнопок.
 */
export function useWatchSync(session: WatchSessionDto | null | undefined, handle: RefObject<VideoHandle | null>) {
  const provider = session?.provider;
  const ownControls = provider === 'file' || provider === 'audio';

  const send = useCallback((input: WatchControlInput, engine: WatchSync) => {
    const s = getSocket();
    if (!s?.connected) return; // без сети нажатие откатится к общему состоянию по таймауту
    s.timeout(5000)
      .emitWithAck('watch:control', input)
      .then((ack: WatchControlAck) => {
        if (!ack?.ok) return;
        engine.confirm(ack.session);
        applyWatchState(ack.session);
      })
      .catch(() => undefined);
  }, []);

  const engine = useMemo(() => {
    const e: WatchSync = new WatchSync(
      {
        play: () => handle.current?.play(),
        pause: () => handle.current?.pause(),
        seek: (t) => handle.current?.seek(t),
        // YouTube меняет скорость только шагами 0.25 — для него подгонка только перемоткой.
        setRate: ownControls ? (r) => handle.current?.setRate?.(r) : undefined,
      },
      {
        // Пауза с экрана блокировки/наушников есть только у файлов и музыки: там её отправляем партнёру.
        // Без смены скорости (YouTube) остаётся только перемотка — порог ниже, чтобы не жить с отставанием в секунду.
        config: { detectExternal: ownControls, hardDrift: ownControls ? 1.5 : 1.0 },
        onExternal: (input) => send(input, e),
      },
    );
    e.setClockOffset(useClock.getState().offset);
    return e;
    // Новый синхронизатор на каждый новый сеанс.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, ownControls]);

  useEffect(() => {
    if (session) engine.setSession(session);
  }, [engine, session]);

  useEffect(() => useClock.subscribe((c) => engine.setClockOffset(c.offset)), [engine]);

  useEffect(() => {
    syncClock();
    const resync = setInterval(syncClock, CLOCK_RESYNC_MS);
    const id = setInterval(() => {
      engine.tick();
      const next = { time: engine.localTime(), duration: useWatchProgress.getState().duration, playing: engine.wantPlaying() };
      const prev = useWatchProgress.getState();
      if (Math.abs(prev.time - next.time) >= 0.25 || prev.playing !== next.playing) useWatchProgress.setState(next);
    }, TICK_MS);
    return () => {
      clearInterval(id);
      clearInterval(resync);
    };
  }, [engine]);

  const onSample = useCallback(
    (s: PlayerSample) => {
      engine.report(s);
      if (s.duration !== useWatchProgress.getState().duration) useWatchProgress.setState({ duration: s.duration });
    },
    [engine],
  );

  const control = useCallback(
    (action: WatchControlInput['action'], position?: number) => {
      const input = engine.intent(action, position);
      if (!input) return;
      useWatchProgress.setState({ time: input.position, playing: engine.wantPlaying() });
      send(input, engine);
    },
    [engine, send],
  );

  return { engine, onSample, control };
}
