import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import type { CoupleDto, SetStatusInput, StatusDto } from '@vdvoem/shared';
import { api } from './api';
import { applyRead, clearUnread, refreshUnread, upsertMessage, type LocalMessage } from './messagesCache';
import { keys, queryClient } from './queryClient';
import { getSocket } from './realtime';
import { useClock } from './watchBus';
import { newestWatch } from './watchState';
import { useSession } from './session';

export function useCouple() {
  const token = useSession((s) => s.token);
  return useQuery({ queryKey: keys.couple, queryFn: api.couple, enabled: !!token });
}

export function usePaired(): CoupleDto | null {
  const { data } = useCouple();
  return data?.partner ? data : null;
}

export function useStatuses() {
  const paired = usePaired();
  const me = useSession((s) => s.me);
  const q = useQuery({ queryKey: keys.statuses, queryFn: api.statuses, enabled: !!me });
  const find = (id?: string) => q.data?.find((s) => s.userId === id) ?? null;
  return { ...q, mine: find(me?.id), partner: find(paired?.partner?.id) };
}

export function useSetStatus() {
  return useMutation({
    mutationFn: (input: SetStatusInput) => api.setStatus(input),
    onSuccess: (s: StatusDto) =>
      queryClient.setQueryData<StatusDto[]>(keys.statuses, (prev = []) => [
        ...prev.filter((x) => x.userId !== s.userId),
        s,
      ]),
  });
}

export function useMessages() {
  const paired = usePaired();
  return useInfiniteQuery({
    queryKey: keys.messages,
    queryFn: ({ pageParam }) => api.messages(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled: !!paired,
  });
}

const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Оптимистичная отправка: сразу показываем, подтверждаем через сокет (или REST). */
export function useSendMessage() {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  return async (text: string, retryOf?: LocalMessage) => {
    if (!me || !couple) return;
    const clientId = retryOf?.clientId ?? newClientId();
    const draft: LocalMessage = {
      id: retryOf?.id ?? `local-${clientId}`,
      clientId,
      coupleId: couple.id,
      senderId: me.id,
      text,
      createdAt: retryOf?.createdAt ?? new Date().toISOString(),
      readAt: null,
      pending: true,
    };
    upsertMessage(draft);
    try {
      const s = getSocket();
      const saved = s?.connected
        ? await s.timeout(8000).emitWithAck('chat:send', { clientId, text }).then((r) => {
            if (!r.ok) throw new Error(r.error);
            return r.message;
          })
        : await api.sendMessage({ clientId, text });
      upsertMessage(saved);
    } catch {
      upsertMessage({ ...draft, pending: false, failed: true });
    }
  };
}

/**
 * Отметить прочитанным всё до сообщения партнёра m включительно.
 * Счётчик гаснет сразу; сервер подтвердит событием chat:read (и пересчитает остаток).
 */
export function markReadUpTo(myId: string, m: { id: string; createdAt: string }) {
  applyRead(myId, m.createdAt);
  clearUnread();
  const s = getSocket();
  if (s?.connected) s.emit('chat:read', m.id);
  else api.markRead(m.id).then(() => refreshUnread(), () => refreshUnread());
}

export function useWatch() {
  const paired = usePaired();
  return useQuery({
    queryKey: keys.watch,
    queryFn: async () => {
      const w = await api.watch();
      if (w) useClock.getState().sync(w.serverNow);
      return newestWatch(w);
    },
    enabled: !!paired,
  });
}
