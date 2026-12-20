import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { usePaired } from './queries';
import { keys } from './queryClient';

/**
 * Непрочитанные сообщения партнёра. Число считает сервер по всей истории;
 * события сокета сдвигают его сразу (messagesCache), при переподключении оно перезапрашивается.
 */
export function useUnread(): number {
  const paired = usePaired();
  const { data } = useQuery({ queryKey: keys.unread, queryFn: api.unreadCount, enabled: !!paired });
  return paired ? (data?.count ?? 0) : 0;
}
