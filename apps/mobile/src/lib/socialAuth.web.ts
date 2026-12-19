/** Веб-превью: входа через Google и Apple нет, кнопки не показываются. */
export const googleConfigured = false;

export class SignInCancelled extends Error {}

export interface ProviderToken {
  idToken: string;
  name?: string;
}

export async function appleAvailable(): Promise<boolean> {
  return false;
}

export async function signInWithGoogle(): Promise<ProviderToken> {
  throw new Error('Вход через Google доступен в приложении');
}

export async function signInWithApple(): Promise<ProviderToken> {
  throw new Error('Вход через Apple доступен в приложении');
}
