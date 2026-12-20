import type { InfiniteData } from '@tanstack/react-query';
import type { AttachmentKind, MessageDto, MessagesPage } from '@vdvoem/shared';
import type { PickedFile } from './api';
import { keys, queryClient } from './queryClient';

/** Файл, который ещё отправляется с этого устройства. */
export interface PendingUpload {
  file: PickedFile;
  kind: AttachmentKind;
  meta: Record<string, string>;
  /** Уже на сервере — при повторе не грузим заново. */
  attachmentId?: string;
  /** Текст ошибки загрузки, если она не удалась. */
  error?: string;
}

export type LocalMessage = MessageDto & { pending?: boolean; failed?: boolean; upload?: PendingUpload };
type Data = InfiniteData<MessagesPage, string | undefined>;

function mapMessages(fn: (m: MessageDto) => MessageDto) {
  queryClient.setQueryData<Data>(keys.messages, (data) =>
    data && { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map(fn) })) },
  );
}

/** Вставить или заменить сообщение (по id или clientId) в первой странице кэша. */
export function upsertMessage(m: LocalMessage) {
  queryClient.setQueryData<Data>(keys.messages, (data) => {
    if (!data) return data;
    const match = (x: MessageDto) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId);
    let found = false;
    const pages = data.pages.map((p) => ({
      ...p,
      items: p.items.map((x) => {
        if (!match(x)) return x;
        found = true;
        // ✓✓ могло прийти раньше, чем ответ на отправку, — не теряем его.
        return x.readAt && !m.readAt ? { ...m, readAt: x.readAt } : m;
      }),
    }));
    if (!found && pages[0]) pages[0] = { ...pages[0], items: [m, ...pages[0].items] };
    return { ...data, pages };
  });
}

/** Сообщение изменили или удалили: заменить его и цитаты на него в ответах. */
export function applyUpdated(m: MessageDto) {
  // Только замена: изменённое старое сообщение вне загруженной истории не должно всплыть внизу.
  mapMessages((x) => (x.id === m.id ? (x.readAt && !m.readAt ? { ...m, readAt: x.readAt } : m) : x));
  mapMessages((x) =>
    x.replyTo?.id === m.id
      ? { ...x, replyTo: { ...x.replyTo, text: m.deletedAt ? '' : m.text.slice(0, 200), deleted: !!m.deletedAt } }
      : x,
  );
}

/**
 * Пришло подтверждение прочтения. readerId прочитал сообщения собеседника до upTo:
 * если это партнёр — мои сообщения получают ✓✓, если я сам (с этого или другого
 * устройства) — входящие перестают считаться непрочитанными.
 */
export function applyRead(readerId: string, upTo: string, at = new Date().toISOString()) {
  mapMessages((m) => (m.senderId !== readerId && !m.readAt && m.createdAt <= upTo ? { ...m, readAt: at } : m));
}

/** Последнее (самое новое) непрочитанное входящее сообщение в кэше. */
export function newestUnreadIncoming(myId: string): MessageDto | null {
  const data = queryClient.getQueryData<Data>(keys.messages);
  for (const p of data?.pages ?? []) for (const m of p.items) if (m.senderId !== myId) return m.readAt ? null : m;
  return null;
}

/** Есть ли сообщение (по id или clientId) в загруженной истории. */
export function hasMessage(m: MessageDto): boolean {
  const data = queryClient.getQueryData<Data>(keys.messages);
  return !!data?.pages.some((p) => p.items.some((x) => x.id === m.id || (!!m.clientId && x.clientId === m.clientId)));
}

// Счётчик непрочитанных (число с сервера, см. useUnread).
/** Чат сейчас на экране: входящие сразу прочитываются, бейдж не трогаем. */
let chatVisible = false;
export const setChatVisible = (v: boolean) => {
  chatVisible = v;
};

export function bumpUnread(delta: number) {
  if (chatVisible) return;
  // Ещё не загружено — не выдумываем число, пусть придёт с сервера целиком.
  if (!queryClient.getQueryData(keys.unread)) return void refreshUnread();
  // Запрос, начатый до этого сообщения, не должен перезаписать прибавку старым числом.
  void queryClient.cancelQueries({ queryKey: keys.unread });
  queryClient.setQueryData<{ count: number }>(keys.unread, (d) => ({ count: Math.max(0, (d?.count ?? 0) + delta) }));
}
export function clearUnread() {
  void queryClient.cancelQueries({ queryKey: keys.unread });
  queryClient.setQueryData<{ count: number }>(keys.unread, { count: 0 });
}
export function refreshUnread() {
  return queryClient.invalidateQueries({ queryKey: keys.unread });
}

/** Текущая версия сообщения в кэше. */
export function cachedMessage(id: string): MessageDto | null {
  const data = queryClient.getQueryData<Data>(keys.messages);
  for (const p of data?.pages ?? []) for (const m of p.items) if (m.id === id) return m;
  return null;
}

/** Убрать неотправленное сообщение (только локальное). */
export function dropLocalMessage(clientId: string) {
  queryClient.setQueryData<Data>(keys.messages, (data) =>
    data && { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.filter((x) => !(x.clientId === clientId && x.id.startsWith('local-'))) })) },
  );
}

/** Сообщения, которых ещё нет на сервере (отправляются или не ушли). */
export function localMessages(): LocalMessage[] {
  const data = queryClient.getQueryData<Data>(keys.messages);
  return (data?.pages ?? []).flatMap((p) => p.items as LocalMessage[]).filter((m) => m.id.startsWith('local-')).reverse();
}
