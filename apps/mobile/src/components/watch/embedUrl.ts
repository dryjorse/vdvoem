import type { WatchSessionDto } from '@vdvoem/shared';

/**
 * Ссылка для встроенного просмотра у сервисов без полной синхронизации.
 * startAt — с какой секунды начать (если открыли плеер позже партнёра).
 */
export function embedUrl(s: WatchSessionDto, startAt = 0): string {
  const t = Math.max(0, Math.floor(startAt));
  if (s.provider === 'vimeo' && s.videoId) return `https://player.vimeo.com/video/${s.videoId}?autoplay=1${t ? `#t=${t}s` : ''}`;
  if (s.provider === 'rutube' && s.videoId) return `https://rutube.ru/play/embed/${s.videoId}${t ? `?t=${t}` : ''}`;
  return s.url;
}
