import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Адрес ссылок-приглашений. Ссылка вида https://<хост>/j/<код> открывает приложение
 * (Android App Links, iOS Universal Links), а без приложения ведёт на страницу
 * сервера с установкой. Пока своего домена нет, это сервер на Render; при смене
 * домена поменяйте EXPO_PUBLIC_INVITE_URL (или API_URL) в сборке и переменные
 * ссылок на сервере. Запасной путь без проверки домена: vdvoem://j/<код>.
 */
const DEFAULT_API_URL = 'https://vdvoem-api.onrender.com';
const inviteUrl = new URL(process.env.EXPO_PUBLIC_INVITE_URL || process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL);

export default ({ config }: ConfigContext): ExpoConfig => {
  const linkable = inviteUrl.protocol === 'https:';
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      associatedDomains: linkable ? [`applinks:${inviteUrl.host}`] : [],
    },
    android: {
      ...config.android,
      intentFilters: linkable
        ? [
            {
              action: 'VIEW',
              autoVerify: true,
              data: [{ scheme: 'https', host: inviteUrl.host, pathPrefix: '/j/' }],
              category: ['BROWSABLE', 'DEFAULT'],
            },
          ]
        : [],
    },
    extra: { ...config.extra, inviteUrl: `${inviteUrl.origin}/j` },
  };
};
