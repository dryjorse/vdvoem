import { create } from 'zustand';

/** Код из ссылки-приглашения, открытой до входа в аккаунт. */
export const usePendingInvite = create<{ code: string | null; set: (c: string | null) => void }>((set) => ({
  code: null,
  set: (code) => set({ code }),
}));
