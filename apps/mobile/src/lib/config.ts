import Constants from 'expo-constants';

/**
 * Адрес бэкенда. В разработке по умолчанию берётся IP машины, на которой
 * запущен Metro, чтобы телефон в той же сети видел сервер.
 */
function devHost(): string {
  const hostUri = Constants.expoConfig?.hostUri ?? '';
  const host = hostUri.split(':')[0];
  return host ? `http://${host}:3000` : 'http://localhost:3000';
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? devHost();
export const INVITE_URL_BASE = process.env.EXPO_PUBLIC_INVITE_URL ?? 'https://vdvoem.app/j';
