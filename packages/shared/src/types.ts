import type { Mood } from './moods.js';

export interface PublicUser {
  id: string;
  name: string;
}

export interface Me extends PublicUser {
  email: string;
}

export interface AuthResponse {
  token: string;
  user: Me;
}

export interface StatusDto {
  userId: string;
  mood: Mood;
  text: string | null;
  updatedAt: string;
}

export interface CoupleDto {
  id: string;
  inviteCode: string;
  /** null, пока партнёр не присоединился. */
  partner: PublicUser | null;
  startedOn: string | null;
  connectedAt: string | null;
}

export interface MessageDto {
  id: string;
  clientId: string | null;
  coupleId: string;
  senderId: string;
  text: string;
  createdAt: string;
  readAt: string | null;
  /** Когда текст последний раз меняли. */
  editedAt: string | null;
  /** Удалено отправителем: текст пустой, показываем «Сообщение удалено». */
  deletedAt: string | null;
  /** На какое сообщение это ответ. */
  replyTo: MessageQuote | null;
  /** Фото, видео, голосовое, музыка или файл. Нет у удалённых. */
  attachment: ChatAttachment | null;
}

export type AttachmentKind = 'image' | 'video' | 'voice' | 'audio' | 'file';

/** Вложение сообщения. Файл лежит на сервере (или в S3), ссылку не угадать. */
export interface ChatAttachment {
  id: string;
  kind: AttachmentKind;
  url: string;
  name: string;
  size: number;
  mime: string;
  /** Для фото и видео — чтобы сразу занять нужное место в ленте. */
  width?: number;
  height?: number;
  /** Для голосовых, музыки и видео. */
  durationMs?: number;
  /** Голосовое: громкость по отрезкам, 0–1. */
  waveform?: number[];
}

/** Подпись вложения в цитате и уведомлении: «Фото», «Голосовое сообщение», имя файла. */
export function attachmentLabel(a: Pick<ChatAttachment, 'kind' | 'name'>): string {
  switch (a.kind) {
    case 'image':
      return 'Фото';
    case 'video':
      return 'Видео';
    case 'voice':
      return 'Голосовое сообщение';
    case 'audio':
      return `Музыка: ${a.name}`;
    default:
      return `Файл: ${a.name}`;
  }
}

/** Короткая цитата сообщения, на которое отвечают. */
export interface MessageQuote {
  id: string;
  senderId: string;
  /** Обрезано до 200 символов; пусто, если сообщение удалено. */
  text: string;
  deleted: boolean;
  /** Вид вложения цитируемого сообщения (для значка). */
  kind?: AttachmentKind;
}

export interface MessagesPage {
  items: MessageDto[];
  /** Курсор для следующей (более старой) страницы. */
  nextBefore: string | null;
}
