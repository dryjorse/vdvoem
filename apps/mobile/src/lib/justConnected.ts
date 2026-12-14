import { create } from 'zustand';

/** Пара только что соединилась: показать праздничный экран вместо главной. */
export const useJustConnected = create<{ value: boolean; set: (v: boolean) => void }>((set) => ({
  value: false,
  set: (value) => set({ value }),
}));
