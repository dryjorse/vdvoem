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

/**
 * Вход через Google: OAuth client ID из Google Cloud Console. Без Web client ID
 * кнопка Google скрыта. iOS client ID нужен только для iPhone: из него
 * получается URL-схема, через которую Google возвращает в приложение.
 */
const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || '';
/**
 * Firebase для тихих push (мгновенное обновление виджета). Файл google-services.json из
 * Firebase Console кладётся в apps/mobile (в git не коммитится, в CI берётся из секрета
 * GOOGLE_SERVICES_JSON). Без файла сборка идёт без Firebase, виджет обновляется раз в 15 минут.
 */
const GOOGLE_SERVICES = 'google-services.json';
// В tsconfig приложения нет типов Node, а конфиг выполняется в Node.
declare const require: (id: 'fs') => { existsSync(path: string): boolean };
const googleIosUrlScheme = googleIosClientId
  ? `com.googleusercontent.apps.${googleIosClientId.replace(/\.apps\.googleusercontent\.com$/, '')}`
  : null;

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const googleServicesFile = require('fs').existsSync(`${projectRoot}/${GOOGLE_SERVICES}`) ? `./${GOOGLE_SERVICES}` : undefined;
  const linkable = inviteUrl.protocol === 'https:';
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      // Sign in with Apple: обязателен в App Store, если есть другие соцвходы.
      usesAppleSignIn: true,
      associatedDomains: linkable ? [`applinks:${inviteUrl.host}`] : [],
    },
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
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
    plugins: [
      ...(config.plugins ?? []),
      'expo-apple-authentication',
      // Плагин нужен только для iOS (URL-схема); на Android модуль подключается сам.
      // Без опций плагин ждёт файлы Firebase, поэтому без iOS client ID его не подключаем.
      ...(googleIosUrlScheme
        ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosUrlScheme }] as [string, object]]
        : []),
    ],
    extra: { ...config.extra, inviteUrl: `${inviteUrl.origin}/j` },
  };
};
