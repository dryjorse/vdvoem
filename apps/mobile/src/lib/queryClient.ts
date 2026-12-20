import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

export const keys = {
  couple: ['couple'] as const,
  statuses: ['statuses'] as const,
  messages: ['messages'] as const,
  unread: ['unread'] as const,
  watch: ['watch'] as const,
  games: ['games'] as const,
};
