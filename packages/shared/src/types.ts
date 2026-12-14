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
}

export interface MessagesPage {
  items: MessageDto[];
  /** Курсор для следующей (более старой) страницы. */
  nextBefore: string | null;
}
