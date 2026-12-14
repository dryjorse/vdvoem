import { z } from 'zod';

export type WatchProvider = 'youtube' | 'vimeo' | 'rutube' | 'vk' | 'twitch' | 'file' | 'audio' | 'other';

export interface DetectedVideo {
  provider: WatchProvider;
  /** Идентификатор ролика у провайдера (для YouTube, Vimeo, Rutube). */
  videoId: string | null;
  /** full: пауза и перемотка синхронны у обоих; start: только одновременный старт. */
  sync: 'full' | 'start';
  label: string;
}

const LABELS: Record<WatchProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  rutube: 'Rutube',
  vk: 'VK Видео',
  twitch: 'Twitch',
  file: 'Видеофайл',
  audio: 'Музыка',
  other: 'Сайт',
};

/** Распознаёт сервис по ссылке. Возвращает null для некорректной ссылки. */
export function detectVideo(raw: string): DetectedVideo | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  const path = url.pathname;
  const make = (provider: WatchProvider, videoId: string | null, sync: 'full' | 'start'): DetectedVideo => ({
    provider,
    videoId,
    sync,
    label: LABELS[provider],
  });

  if (host === 'youtu.be') return make('youtube', path.slice(1).split('/')[0] || null, 'full');
  if (host.endsWith('youtube.com')) {
    const id =
      url.searchParams.get('v') ?? path.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ?? null;
    return id ? make('youtube', id, 'full') : null;
  }
  if (/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(path)) return make('audio', null, 'full');
  if (/\.(mp4|m3u8|webm|mov)$/i.test(path)) return make('file', null, 'full');
  if (host.endsWith('vimeo.com')) return make('vimeo', path.match(/\/(\d+)/)?.[1] ?? null, 'start');
  if (host.endsWith('rutube.ru')) return make('rutube', path.match(/\/video\/(?:embed\/)?([\w]+)/)?.[1] ?? null, 'start');
  if (host.endsWith('vk.com') || host.endsWith('vkvideo.ru')) return make('vk', null, 'start');
  if (host.endsWith('twitch.tv')) return make('twitch', null, 'start');
  return make('other', null, 'start');
}

export const StartWatchSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((u) => detectVideo(u) !== null, 'Не похоже на ссылку на видео'),
  title: z.string().trim().max(120).optional(),
});
export type StartWatchInput = z.infer<typeof StartWatchSchema>;

export type WatchStage = 'lobby' | 'playing' | 'ended';

export interface WatchSessionDto {
  id: string;
  url: string;
  title: string | null;
  provider: WatchProvider;
  videoId: string | null;
  sync: 'full' | 'start';
  stage: WatchStage;
  startedBy: string;
  /** Кто нажал «Я готов» в лобби. */
  ready: string[];
  playing: boolean;
  /** Позиция в секундах на момент anchorAt. */
  position: number;
  /** Серверное время (мс), к которому относится position. Может быть в будущем: старт после интро. */
  anchorAt: number;
  /** Серверное время отправки, для поправки на разницу часов. */
  serverNow: number;
}

export const WatchControlSchema = z.object({
  action: z.enum(['play', 'pause', 'seek']),
  position: z.number().min(0).max(60 * 60 * 24),
});
export type WatchControlInput = z.infer<typeof WatchControlSchema>;

export const REACTIONS = ['heart', 'laugh', 'wow', 'cry', 'fire'] as const;
export type Reaction = (typeof REACTIONS)[number];

/** Длительность интро со шторкой перед стартом, мс. */
export const INTRO_MS = 4500;

/** Где сейчас должен быть плеер, по состоянию сессии и смещению часов. */
export function expectedPosition(s: WatchSessionDto, now: number, clockOffset = 0): number {
  const serverNow = now + clockOffset;
  if (!s.playing) return s.position;
  return s.position + Math.max(0, serverNow - s.anchorAt) / 1000;
}
