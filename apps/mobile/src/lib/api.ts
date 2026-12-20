import type {
  AnyGameDto,
  CallDto,
  CallJoinDto,
  AuthResponse,
  ChatAttachment,
  GameKind,
  GamesOverview,
  CoupleDto,
  LoginInput,
  OAuthLoginInput,
  MessageDto,
  WatchChatMessage,
  MessagesPage,
  RegisterInput,
  SendMessageInput,
  SetStatusInput,
  StatusDto,
  UploadedMediaDto,
  WatchSessionDto,
} from '@vdvoem/shared';
import { Platform } from 'react-native';
import { API_URL } from './config';
import { createUploadProgress } from './uploadProgress';
import { useSession } from './session';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = useSession.getState().token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером');
  }
  if (res.status === 401 && token) await useSession.getState().signOut();
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message;
    throw new ApiError(res.status, msg || 'Что-то пошло не так');
  }
  return data as T;
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
  /** В браузере (веб-версия) выбранный файл приходит как File. */
  file?: Blob;
}

/**
 * Загрузка своего видео или трека на сервер для совместного просмотра.
 */
export function uploadMedia(
  file: PickedFile,
  onProgress: (part: number) => void,
): { promise: Promise<UploadedMediaDto>; cancel: () => void } {
  return xhrUpload<UploadedMediaDto>('/media', file, {}, onProgress);
}

/** Вложение для чата: фото, видео, голосовое, музыка или файл. */
export function uploadChatFile(
  file: PickedFile,
  meta: Record<string, string>,
  onProgress: (part: number) => void,
): { promise: Promise<ChatAttachment>; cancel: () => void } {
  return xhrUpload<ChatAttachment>('/chat/files', file, meta, onProgress);
}

/**
 * multipart-загрузка одного файла (поле file) с дополнительными полями.
 * XMLHttpRequest, а не fetch: только он сообщает, сколько уже отправлено.
 */
function xhrUpload<T>(
  path: string,
  file: PickedFile,
  fields: Record<string, string>,
  onProgress: (part: number) => void,
): { promise: Promise<T>; cancel: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    const form = new FormData();
    // Поля до файла: сервер читает их раньше, чем начинает принимать сам файл.
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    // React Native читает файл с диска сам, по uri: в память он целиком не грузится.
    if (file.file) form.append('file', file.file, file.name);
    else form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    xhr.open('POST', `${API_URL}${path}`);
    const token = useSession.getState().token;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    const progress = createUploadProgress(Platform.OS === 'android');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(progress(e.loaded, e.total));
    };
    xhr.onload = () => {
      let data: { message?: string | string[] } | null = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data as unknown as T);
      const msg = Array.isArray(data?.message) ? data.message[0] : data?.message;
      if (xhr.status === 413) return reject(new ApiError(413, msg && !/too large/i.test(msg) ? msg : 'Файл слишком большой для загрузки'));
      if (xhr.status === 401) void useSession.getState().signOut();
      reject(new ApiError(xhr.status, msg || 'Не получилось загрузить файл'));
    };
    xhr.onerror = () => reject(new ApiError(0, 'Связь прервалась. Попробуйте ещё раз'));
    xhr.onabort = () => reject(new ApiError(-1, 'Загрузка отменена'));
    xhr.send(form);
  });
  return { promise, cancel: () => xhr.abort() };
}

/** Полная ссылка на файл чата (сервер отдаёт путь от своего адреса). */
export const fileUrl = (u: string) => (/^https?:|^file:|^blob:|^data:|^content:/.test(u) ? u : `${API_URL}${u}`);

export const api = {
  register: (b: RegisterInput) => request<AuthResponse>('POST', '/auth/register', b),
  login: (b: LoginInput) => request<AuthResponse>('POST', '/auth/login', b),
  oauth: (b: OAuthLoginInput) => request<AuthResponse>('POST', '/auth/oauth', b),
  couple: () => request<CoupleDto | null>('GET', '/couple'),
  invite: () => request<CoupleDto>('POST', '/couple/invite'),
  join: (code: string) => request<CoupleDto>('POST', '/couple/join', { code }),
  setStartedOn: (startedOn: string) => request<CoupleDto>('PATCH', '/couple', { startedOn }),
  statuses: () => request<StatusDto[]>('GET', '/status'),
  /** Токен FCM этого телефона: по нему сервер шлёт тихие push для виджета. */
  setPushToken: (token: string) => request<void>('PUT', '/me/push-token', { token }),
  setStatus: (b: SetStatusInput) => request<StatusDto>('PUT', '/status', b),
  messages: (before?: string) =>
    request<MessagesPage>('GET', `/messages${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  sendMessage: (b: SendMessageInput) => request<MessageDto>('POST', '/messages', b),
  editMessage: (id: string, text: string) => request<MessageDto>('PATCH', `/messages/${id}`, { text }),
  deleteMessage: (id: string) => request<MessageDto>('DELETE', `/messages/${id}`),
  unreadCount: () => request<{ count: number }>('GET', '/messages/unread'),
  markRead: (upTo: string) => request<{ upTo: string | null }>('POST', '/messages/read', { upTo }),
  watch: () => request<WatchSessionDto | null>('GET', '/watch'),
  startWatch: (url: string, title?: string) => request<WatchSessionDto>('POST', '/watch', { url, title }),
  endWatch: () => request<void>('DELETE', '/watch'),
  watchChat: () => request<{ sessionId: string | null; items: WatchChatMessage[] }>('GET', '/watch/chat'),
  currentCall: () => request<{ enabled: boolean; call: CallDto | null }>('GET', '/calls/current'),
  startCall: (video: boolean) => request<CallJoinDto>('POST', '/calls', { video }),
  acceptCall: (id: string) => request<CallJoinDto>('POST', `/calls/${id}/accept`),
  hangupCall: (id: string) => request<CallDto>('POST', `/calls/${id}/hangup`),
  games: () => request<GamesOverview>('GET', '/games'),
  startGame: (kind: GameKind, fresh?: boolean) => request<AnyGameDto>('POST', '/games', { kind, fresh }),
  gameMove: (id: string, move: unknown) => request<AnyGameDto>('POST', `/games/${id}/moves`, { move }),
  removeGame: (id: string) => request<void>('DELETE', `/games/${id}`),
};
