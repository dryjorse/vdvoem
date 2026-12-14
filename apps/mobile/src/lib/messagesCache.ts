import type { InfiniteData } from '@tanstack/react-query';
import type { MessageDto, MessagesPage } from '@vdvoem/shared';
import { keys, queryClient } from './queryClient';

export type LocalMessage = MessageDto & { pending?: boolean; failed?: boolean };
type Data = InfiniteData<MessagesPage, string | undefined>;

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
        return m;
      }),
    }));
    if (!found && pages[0]) pages[0] = { ...pages[0], items: [m, ...pages[0].items] };
    return { ...data, pages };
  });
}
