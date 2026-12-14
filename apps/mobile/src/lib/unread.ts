import { useMessages } from './queries';
import { useSession } from './session';

/** Непрочитанные сообщения от партнёра в загруженной истории. */
export function useUnread(): number {
  const me = useSession((s) => s.me?.id);
  const { data } = useMessages();
  let n = 0;
  for (const p of data?.pages ?? []) for (const m of p.items) if (m.senderId !== me && !m.readAt) n++;
  return n;
}
