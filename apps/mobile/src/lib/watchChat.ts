import { useEffect } from 'react';
import { create } from 'zustand';
import type { WatchChatMessage } from '@vdvoem/shared';
import { api } from './api';
import { getSocket } from './realtime';
import { useSession } from './session';

/** Сообщение чата просмотра на этом устройстве: ещё отправляется или не ушло. */
export type LocalWatchMessage = WatchChatMessage & { pending?: boolean; failed?: boolean };

interface WatchChatState {
  sessionId: string | null;
  /** Старые сверху вниз: [самое старое, …, самое новое]. */
  items: LocalWatchMessage[];
}

/**
 * Переписка текущего совместного просмотра. Живёт отдельно от основного чата
 * и пропадает вместе с сеансом: новый просмотр начинается с пустого чата.
 */
export const useWatchChatStore = create<WatchChatState>(() => ({ sessionId: null, items: [] }));

function upsert(m: LocalWatchMessage) {
  useWatchChatStore.setState((st) => {
    // Сообщение другого сеанса (старое или из нового) — начинаем историю заново.
    const base = st.sessionId === m.sessionId ? st.items : [];
    const i = base.findIndex((x) => x.id === m.id || (x.senderId === m.senderId && x.clientId === m.clientId));
    const items = i >= 0 ? base.map((x, j) => (j === i ? m : x)) : [...base, m];
    return { sessionId: m.sessionId, items };
  });
}

/** Событие сокета: пришло сообщение просмотра (своё с другого устройства или партнёра). */
export const receiveWatchChat = (m: WatchChatMessage) => upsert(m);

/** Сеанс сменился или закончился. */
export function resetWatchChat(sessionId: string | null) {
  if (useWatchChatStore.getState().sessionId !== sessionId) useWatchChatStore.setState({ sessionId, items: [] });
}

async function load(sessionId: string) {
  try {
    const h = await api.watchChat();
    if (h.sessionId !== sessionId) return;
    useWatchChatStore.setState((st) => {
      const local = st.sessionId === sessionId ? st.items.filter((x) => x.pending || x.failed) : [];
      const server = h.items.filter((x) => !local.some((l) => l.clientId === x.clientId && l.senderId === x.senderId));
      return { sessionId, items: [...server, ...local] };
    });
  } catch {
    // Нет сети — останется то, что пришло по сокету.
  }
}

const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Чат текущего сеанса: история (подтягивается при входе в плеер) и отправка. */
export function useWatchChat(sessionId: string | null | undefined) {
  const myId = useSession((s) => s.me?.id);
  const items = useWatchChatStore((s) => (s.sessionId === sessionId ? s.items : EMPTY));

  useEffect(() => {
    resetWatchChat(sessionId ?? null);
    if (sessionId) void load(sessionId);
  }, [sessionId]);

  async function send(text: string, retryOf?: LocalWatchMessage) {
    const t = text.trim();
    if (!t || !sessionId || !myId) return;
    const clientId = retryOf?.clientId ?? newClientId();
    const draft: LocalWatchMessage = {
      id: retryOf?.id ?? `local-${clientId}`,
      clientId,
      sessionId,
      senderId: myId,
      text: t,
      createdAt: retryOf?.createdAt ?? new Date().toISOString(),
      pending: true,
    };
    upsert(draft);
    try {
      const s = getSocket();
      if (!s?.connected) throw new Error('offline');
      const res = await s.timeout(8000).emitWithAck('watch:chat', { clientId, text: t });
      if (!res.ok) throw new Error(res.error);
      upsert(res.message);
    } catch {
      upsert({ ...draft, pending: false, failed: true });
    }
  }

  return { items, send, myId };
}

const EMPTY: LocalWatchMessage[] = [];
