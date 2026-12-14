import { create } from 'zustand';
import type { Reaction } from '@vdvoem/shared';

/** Смещение серверных часов относительно часов устройства, мс. */
export const useClock = create<{ offset: number; sync: (serverNow: number) => void }>((set) => ({
  offset: 0,
  sync: (serverNow) => set({ offset: serverNow - Date.now() }),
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
