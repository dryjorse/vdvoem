import type { WatchSessionDto } from '@vdvoem/shared';

/** Ссылка для встроенного просмотра у сервисов без полной синхронизации. */
export function embedUrl(s: WatchSessionDto): string {
  if (s.provider === 'vimeo' && s.videoId) return `https://player.vimeo.com/video/${s.videoId}?autoplay=1`;
  if (s.provider === 'rutube' && s.videoId) return `https://rutube.ru/play/embed/${s.videoId}`;
  return s.url;
}
