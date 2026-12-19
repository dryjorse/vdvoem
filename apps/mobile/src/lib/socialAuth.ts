import { Platform } from 'react-native';

/**
 * Получение id-токена Google и Apple на телефоне. Сервер проверяет токен сам
 * (POST /auth/oauth), приложение только достаёт его у системы.
 *
 * Ключи задаются при сборке (см. app.config.ts и README):
 *  - EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID — Web client ID, для него Google выпускает токен;
 *  - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID — iOS client ID, нужен только на iPhone.
 * Без них кнопка Google не показывается. Apple работает только на iOS.
 */
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';

export const googleConfigured =
  !!GOOGLE_WEB_CLIENT_ID && (Platform.OS === 'android' || (Platform.OS === 'ios' && !!GOOGLE_IOS_CLIENT_ID));

/** Человек закрыл окно входа: ошибку не показываем. */
export class SignInCancelled extends Error {}

export interface ProviderToken {
  idToken: string;
  name?: string;
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let google: GoogleModule | null = null;

/** Модуль грузится лениво: если нативной части нет (Expo Go), падает только кнопка, а не экран. */
function googleModule(): GoogleModule {
  if (!google) {
    google = require('@react-native-google-signin/google-signin') as GoogleModule;
    google.GoogleSignin.configure({
      webClientId: GOOGLE_WEB_CLIENT_ID,
      iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
    });
  }
  return google;
}

export async function signInWithGoogle(): Promise<ProviderToken> {
  if (!googleConfigured) throw new Error('Вход через Google в этой сборке не настроен');
  let g: GoogleModule;
  try {
    g = googleModule();
  } catch {
    throw new Error('Вход через Google недоступен в этой версии приложения');
  }
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = g;
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) throw new SignInCancelled();
    const idToken = res.data.idToken;
    if (!idToken) throw new Error('Google не вернул данные для входа');
    // Сессия у нас своя, а выход из Google даёт в следующий раз выбрать другой аккаунт.
    GoogleSignin.signOut().catch(() => {});
    return { idToken, name: res.data.user.name ?? undefined };
  } catch (e) {
    if (e instanceof SignInCancelled) throw e;
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) throw new SignInCancelled();
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Для входа через Google нужны сервисы Google Play');
      }
      // Чаще всего DEVELOPER_ERROR: отпечаток SHA-1 сборки не добавлен в Google Cloud Console.
      console.warn('Google Sign-In:', e.code, e.message);
      throw new Error('Вход через Google сейчас недоступен. Войдите по email');
    }
    throw e;
  }
}

type AppleModule = typeof import('expo-apple-authentication');

function appleModule(): AppleModule | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return require('expo-apple-authentication') as AppleModule;
  } catch {
    return null;
  }
}

export async function appleAvailable(): Promise<boolean> {
  const apple = appleModule();
  if (!apple) return false;
  return apple.isAvailableAsync().catch(() => false);
}

export async function signInWithApple(): Promise<ProviderToken> {
  const apple = appleModule();
  if (!apple) throw new Error('Вход через Apple есть только на iPhone');
  try {
    const cred = await apple.signInAsync({
      requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
    });
    if (!cred.identityToken) throw new Error('Apple не вернул данные для входа');
    // Имя Apple отдаёт только при первом входе, поэтому передаём его серверу сразу.
    const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ') || undefined;
    return { idToken: cred.identityToken, name };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
}
