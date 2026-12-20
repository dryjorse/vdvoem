import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { AttachmentKind, CoupleDto, MessageDto, MessageQuote, SetStatusInput, StatusDto } from '@vdvoem/shared';
import { create } from 'zustand';
import { api, ApiError, uploadChatFile, type PickedFile } from './api';
import { applyRead, applyUpdated, cachedMessage, clearUnread, dropLocalMessage, localMessages, type PendingUpload, refreshUnread, upsertMessage, type LocalMessage } from './messagesCache';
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

/** Что прикрепить к сообщению. */
export interface Attach {
  file: PickedFile;
  kind: AttachmentKind;
  size?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
}

/** Доля загрузки вложений по clientId (0…1). */
export const useUploads = create<Record<string, number>>(() => ({}));
const cancels = new Map<string, () => void>();
/** Отменённые отправки: если файл успел догрузиться, сообщение всё равно не отправляем. */
const cancelled = new Set<string>();

const dropProgress = (clientId: string) =>
  useUploads.setState((st) => {
    const { [clientId]: _, ...rest } = st;
    return rest;
  }, true);

/** Остановить загрузку и убрать сообщение. */
export function cancelUpload(m: LocalMessage) {
  if (!m.clientId) return;
  cancelled.add(m.clientId);
  cancels.get(m.clientId)?.();
  cancels.delete(m.clientId);
  dropLocalMessage(m.clientId);
}

function attachMeta(a: Attach): Record<string, string> {
  const meta: Record<string, string> = { kind: a.kind };
  if (a.width) meta.width = String(Math.round(a.width));
  if (a.height) meta.height = String(Math.round(a.height));
  if (a.durationMs != null) meta.durationMs = String(Math.round(a.durationMs));
  if (a.waveform?.length) meta.waveform = JSON.stringify(a.waveform.map((x) => Math.round(x * 100) / 100));
  return meta;
}

/**
 * Оптимистичная отправка: сразу показываем, подтверждаем через сокет (или REST).
 * С вложением: сначала файл (с прогрессом в пузыре), потом само сообщение со ссылкой на него.
 */
export function useSendMessage() {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  return useCallback(
    async (text: string, opts: { replyTo?: MessageQuote | null; retryOf?: LocalMessage; attach?: Attach } = {}) => {
      if (!me || !couple) return;
      const { retryOf } = opts;
      // Цитируемое сообщение успели удалить — отправляем без ответа, иначе сервер не примет.
      const wanted = opts.replyTo ?? retryOf?.replyTo ?? null;
      const replyTo = wanted && !wanted.deleted && !cachedMessage(wanted.id)?.deletedAt ? wanted : null;
      const clientId = retryOf?.clientId ?? newClientId();
      const upload: PendingUpload | undefined = opts.attach
        ? { file: opts.attach.file, kind: opts.attach.kind, meta: attachMeta(opts.attach) }
        : retryOf?.upload && { ...retryOf.upload, error: undefined };
      const draft: LocalMessage = {
        id: retryOf?.id ?? `local-${clientId}`,
        clientId,
        coupleId: couple.id,
        senderId: me.id,
        text,
        createdAt: retryOf?.createdAt ?? new Date().toISOString(),
        readAt: null,
        editedAt: null,
        deletedAt: null,
        replyTo,
        // Пока файл грузится, показываем его с телефона.
        attachment: upload
          ? {
              id: upload.attachmentId ?? 'local',
              kind: upload.kind,
              url: upload.file.uri,
              name: upload.file.name,
              size: opts.attach?.size ?? retryOf?.attachment?.size ?? 0,
              mime: upload.file.mimeType,
              ...(opts.attach ? { width: opts.attach.width, height: opts.attach.height, durationMs: opts.attach.durationMs, waveform: opts.attach.waveform } : null),
              ...(!opts.attach && retryOf?.attachment ? { width: retryOf.attachment.width, height: retryOf.attachment.height, durationMs: retryOf.attachment.durationMs, waveform: retryOf.attachment.waveform } : null),
            }
          : (retryOf?.attachment ?? null),
        upload,
        pending: true,
      };
      cancelled.delete(clientId);
      upsertMessage(draft);
      try {
        let attachmentId = upload?.attachmentId;
        if (upload && !attachmentId) {
          useUploads.setState({ [clientId]: 0 });
          const job = uploadChatFile(upload.file, upload.meta, (p) => useUploads.setState({ [clientId]: p }));
          cancels.set(clientId, job.cancel);
          try {
            attachmentId = (await job.promise).id;
          } catch (e) {
            // Отменили сами — сообщение уже убрано.
            if (e instanceof ApiError && e.status === -1) return;
            upload.error = e instanceof Error ? e.message : 'Не получилось загрузить файл';
            throw e;
          } finally {
            cancels.delete(clientId);
          }
          upload.attachmentId = attachmentId;
          // Файл на сервере, дальше отправка сообщения: отменить её уже нельзя, в пузыре просто кружок.
          dropProgress(clientId);
          if (cancelled.has(clientId)) return;
        }
        const input = { clientId, text, ...(replyTo ? { replyToId: replyTo.id } : null), ...(attachmentId ? { attachmentId } : null) };
        const s = getSocket();
        const saved = s?.connected
          ? await s.timeout(8000).emitWithAck('chat:send', input).then((r) => {
              if (!r.ok) throw new Error(r.error);
              return r.message;
            })
          : await api.sendMessage(input);
        upsertMessage(saved);
      } catch (e) {
        // Неотправленный файл сервер стирает через час: при повторе его надо загрузить заново.
        if (upload?.attachmentId && e instanceof Error && /Файл не найден/.test(e.message)) upload.attachmentId = undefined;
        if (cachedMessage(draft.id) || localMessages().some((x) => x.clientId === clientId)) {
          upsertMessage({ ...draft, upload, pending: false, failed: true });
        }
      } finally {
        dropProgress(clientId);
      }
    },
    [me, couple],
  );
}

/** Перезагрузить историю, не теряя неотправленные сообщения этого устройства. */
async function refreshKeepingLocal() {
  const local = localMessages();
  await queryClient.invalidateQueries({ queryKey: keys.messages });
  local.forEach(upsertMessage);
}

/** Изменить свой текст. Показываем сразу; при ошибке возвращаем как было. */
export async function editMessage(m: MessageDto, text: string): Promise<boolean> {
  const t = text.trim();
  if (!t || t === m.text) return true;
  applyUpdated({ ...m, text: t, editedAt: new Date().toISOString() });
  try {
    const s = getSocket();
    const saved = s?.connected
      ? await s.timeout(8000).emitWithAck('chat:edit', { id: m.id, text: t }).then((r) => {
          if (!r.ok) throw new Error(r.error);
          return r.message;
        })
      : await api.editMessage(m.id, t);
    applyUpdated(saved);
    return true;
  } catch {
    // Не возвращаем снимок: сообщение могли удалить с другого устройства. Берём правду с сервера.
    void refreshKeepingLocal();
    return false;
  }
}

/** Удалить своё сообщение у обоих. */
export async function deleteMessage(m: MessageDto): Promise<boolean> {
  applyUpdated({ ...m, text: '', deletedAt: new Date().toISOString() });
  try {
    const s = getSocket();
    const saved = s?.connected
      ? await s.timeout(8000).emitWithAck('chat:delete', { id: m.id }).then((r) => {
          if (!r.ok) throw new Error(r.error);
          return r.message;
        })
      : await api.deleteMessage(m.id);
    applyUpdated(saved);
    return true;
  } catch {
    void refreshKeepingLocal();
    return false;
  }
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
