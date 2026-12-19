import { create } from 'zustand';
import type { Reaction } from '@vdvoem/shared';

interface ClockState {
  /** Смещение серверных часов относительно часов устройства (server − device), мс. */
  offset: number;
  /** Смещение измерено замером туда-обратно (точно), а не по времени в ответе сервера. */
  measured: boolean;
  /** Грубая оценка по serverNow из ответа: пока нет точного замера. */
  sync: (serverNow: number) => void;
  setMeasured: (offset: number) => void;
}

export const useClock = create<ClockState>((set, get) => ({
  offset: 0,
  measured: false,
  sync: (serverNow) => {
    if (!get().measured) set({ offset: serverNow - Date.now() });
  },
  setMeasured: (offset) => set({ offset, measured: true }),
}));

export type ReactionEvent = { userId: string; kind: Reaction; position: number };
const listeners = new Set<(r: ReactionEvent) => void>();

export function emitReaction(r: ReactionEvent) {
  listeners.forEach((l) => l(r));
}
export function onReaction(l: (r: ReactionEvent) => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
