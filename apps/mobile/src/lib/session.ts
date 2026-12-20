import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { Me } from '@vdvoem/shared';
import { API_URL } from './config';

const KEY = 'vdvoem.session';

interface SessionState {
  ready: boolean;
  token: string | null;
  me: Me | null;
  load: () => Promise<void>;
  signIn: (token: string, me: Me) => Promise<void>;
  signOut: () => Promise<void>;
}

// На вебе SecureStore недоступен — для превью используем localStorage.
const storage = {
  get: (): Promise<string | null> =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(KEY) ?? null) : SecureStore.getItemAsync(KEY),
  set: (v: string) =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(KEY, v)) : SecureStore.setItemAsync(KEY, v),
  del: () =>
    Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(KEY)) : SecureStore.deleteItemAsync(KEY),
};

export const useSession = create<SessionState>((set, get) => ({
  ready: false,
  token: null,
  me: null,
  load: async () => {
    try {
      const raw = await storage.get();
      if (raw) {
        const { token, me } = JSON.parse(raw) as { token: string; me: Me };
        set({ token, me });
      }
    } finally {
      set({ ready: true });
    }
  },
  signIn: async (token, me) => {
    await storage.set(JSON.stringify({ token, me }));
    set({ token, me });
  },
  signOut: async () => {
    // Этот телефон больше не должен получать статусы партнёра тихими push (виджет).
    const token = get().token;
    if (token && Platform.OS === 'android') {
      void fetch(`${API_URL}/me/push-token`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    await storage.del();
    set({ token: null, me: null });
  },
}));
