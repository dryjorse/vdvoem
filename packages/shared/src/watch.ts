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

/** Видеофайлы, которые играет нативный плеер (и которые можно загрузить со своего телефона). */
export const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', '3gp'] as const;
/** Музыка и другие аудиофайлы. */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac'] as const;

/** Свой файл с телефона: сколько можно загрузить и сколько он хранится на сервере. */
export const MEDIA_MAX_MB = 300;
export const MEDIA_TTL_HOURS = 12;

/** Ответ сервера на загрузку своего файла. url — прямая ссылка, её и передаём в POST /watch. */
export interface UploadedMediaDto {
  url: string;
  name: string;
  size: number;
  kind: 'video' | 'audio';
  /** Когда файл удалится с сервера, мс. */
  expiresAt: number;
}

/** Расширение файла по имени, в нижнем регистре, без точки. */
export function fileExtension(name: string): string | null {
  return name.match(/\.(\w{1,5})$/)?.[1]?.toLowerCase() ?? null;
}

/** Можно ли смотреть этот файл вместе: 'video', 'audio' или null. */
export function mediaKind(name: string, mime?: string | null): 'video' | 'audio' | null {
  const ext = fileExtension(name);
  if (ext && (VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return 'video';
  if (ext && (AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return 'audio';
  if (mime?.startsWith('video/')) return 'video';
  if (mime?.startsWith('audio/')) return 'audio';
  return null;
}

/** Ссылка ведёт на файл, загруженный с телефона в «Смотреть вместе» (/media/<пара>/<имя>). */
export function isUploadedMedia(url: string): boolean {
  try {
    return /^\/media\/[\w-]+\/[\w-]{16,}\.\w+$/.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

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
  const ext = path.match(/\.(\w+)$/)?.[1]?.toLowerCase();
  if (ext && (AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return make('audio', null, 'full');
  if (ext && ((VIDEO_EXTENSIONS as readonly string[]).includes(ext) || ext === 'm3u8')) return make('file', null, 'full');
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
  /** Номер версии состояния: растёт с каждым изменением, старые состояния клиент отбрасывает. */
  rev: number;
}

export const WatchControlSchema = z.object({
  action: z.enum(['play', 'pause', 'seek']),
  position: z.number().min(0).max(60 * 60 * 24),
  /** Когда человек нажал кнопку, по серверным часам (мс). Без него — момент прихода на сервер. */
  at: z.number().optional(),
});
export type WatchControlInput = z.infer<typeof WatchControlSchema>;

export type WatchControlAck = { ok: true; session: WatchSessionDto | null } | { ok: false; error: string };

/** Насколько в прошлое сервер принимает метку «когда нажали» от клиента, мс. */
export const MAX_CONTROL_LAG_MS = 3000;

export interface WatchAnchor {
  playing: boolean;
  position: number;
  anchorAt: number;
}

/**
 * Новое состояние после нажатия play/pause/seek. Позиция берётся от нажавшего,
 * а якорь — момент нажатия (по серверным часам), чтобы задержка сети не сдвигала просмотр.
 */
export function applyControl(prev: WatchAnchor, input: WatchControlInput, serverNow: number): WatchAnchor {
  const at = input.at === undefined ? serverNow : Math.min(serverNow, Math.max(serverNow - MAX_CONTROL_LAG_MS, input.at));
  const playing = input.action === 'play' ? true : input.action === 'pause' ? false : prev.playing;
  return { playing, position: input.position, anchorAt: at };
}

/** Новое состояние новее старого? Другой сеанс (id) всегда считается новым. */
export function isNewerWatch(prev: WatchSessionDto | null | undefined, next: WatchSessionDto | null): boolean {
  if (!next || !prev || prev.id !== next.id) return true;
  return next.rev >= prev.rev;
}

/** Один замер часов: отправили в t0, получили ответ в t1 (часы устройства), сервер ответил server. */
export interface ClockSample {
  t0: number;
  t1: number;
  server: number;
}

/** Смещение серверных часов (server − device, мс) по замеру с наименьшей задержкой. */
export function estimateClockOffset(samples: ClockSample[]): number | null {
  if (!samples.length) return null;
  const best = samples.reduce((a, b) => (b.t1 - b.t0 < a.t1 - a.t0 ? b : a));
  return best.server - (best.t0 + best.t1) / 2;
}

export const REACTIONS = ['heart', 'laugh', 'wow', 'cry', 'fire'] as const;
export type Reaction = (typeof REACTIONS)[number];

/** Длительность интро со шторкой перед стартом, мс. */
export const INTRO_MS = 4500;

/** Где сейчас должен быть плеер, по состоянию сессии и смещению часов. */
export function expectedPosition(s: WatchAnchor, now: number, clockOffset = 0): number {
  const serverNow = now + clockOffset;
  if (!s.playing) return s.position;
  return s.position + Math.max(0, serverNow - s.anchorAt) / 1000;
}

/**
 * Несколько замеров часов подряд (как NTP): ping отдаёт серверное время, мс.
 * Возвращает смещение server − device или null, если сервер не ответил.
 */
export async function measureClockOffset(
  ping: () => Promise<number>,
  now: () => number = Date.now,
  count = 8,
): Promise<number | null> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < count; i++) {
    const t0 = now();
    try {
      const server = await ping();
      samples.push({ t0, t1: now(), server });
    } catch {
      // потерянный замер просто пропускаем
    }
  }
  return estimateClockOffset(samples);
}

/** Сообщение чата совместного просмотра. Живёт только пока идёт сеанс и не попадает в основной чат. */
export interface WatchChatMessage {
  id: string;
  clientId: string;
  sessionId: string;
  senderId: string;
  text: string;
  createdAt: string;
}

export const WatchChatSendSchema = z.object({
  /** Сеанс, в который пишут: если он уже сменился, сообщение не уйдёт в чужой чат. */
  sessionId: z.uuid(),
  clientId: z.string().min(1).max(64),
  text: z.string().trim().min(1).max(1000),
});
export type WatchChatSendInput = z.infer<typeof WatchChatSendSchema>;
export type WatchChatAck = { ok: true; message: WatchChatMessage } | { ok: false; error: string };
