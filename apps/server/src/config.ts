import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHAT_FILE_MAX_MB, MEDIA_MAX_MB, MEDIA_TTL_HOURS } from '@vdvoem/shared';

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Не задана переменная окружения ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL', 'postgres://vdvoem:vdvoem@localhost:5432/vdvoem'),
  redisUrl: process.env.REDIS_URL || null,
  // В проде секрет обязателен, в разработке есть значение по умолчанию.
  jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-secret-do-not-use-in-prod'),
  jwtExpiresIn: '30d',
  /** LiveKit для звонков. Без этих переменных звонки отключены, остальное работает. */
  livekit: {
    url: process.env.LIVEKIT_URL || null,
    apiKey: process.env.LIVEKIT_API_KEY || null,
    apiSecret: process.env.LIVEKIT_API_SECRET || null,
  },
  /**
   * Вход через Google и Apple. Сервер принимает id-токен провайдера и сверяет
   * его поле aud с этими значениями.
   */
  oauth: {
    /**
     * OAuth client ID из Google Cloud Console через запятую (Web, Android, iOS).
     * Приложение просит токен для Web client ID, поэтому достаточно его. Пусто = Google выключен.
     */
    googleClientIds: list(process.env.GOOGLE_CLIENT_IDS, ''),
    /** Bundle ID приложения (и Services ID, если будет вход на сайте). Ключи Apple серверу не нужны. */
    appleClientIds: list(process.env.APPLE_CLIENT_IDS, process.env.IOS_BUNDLE_ID || 'app.vdvoem'),
  },
  /**
   * Свои видео и музыка для «Смотреть вместе». Файлы лежат на диске сервера временно:
   * на Render free диск стирается при каждом перезапуске и засыпании.
   */
  media: {
    dir: process.env.MEDIA_DIR || join(tmpdir(), 'vdvoem-media'),
    maxBytes: Number(process.env.MEDIA_MAX_MB || MEDIA_MAX_MB) * 1024 * 1024,
    /** Сколько всего файлов всех пар держать на диске; старые удаляются первыми. */
    totalBytes: Number(process.env.MEDIA_TOTAL_MB || 2048) * 1024 * 1024,
    ttlMs: Number(process.env.MEDIA_TTL_HOURS || MEDIA_TTL_HOURS) * 3600_000,
    /** Адрес сервера для ссылок на файлы. Пусто = берётся из запроса. */
    publicUrl: process.env.PUBLIC_API_URL || null,
  },
  /**
   * Фото, голосовые и файлы из чата. По умолчанию на диске сервера (на Render free диск
   * стирается при перезапуске — файлы пропадут). Для постоянного хранения задайте S3_*:
   * подойдёт любое S3-совместимое хранилище (Cloudflare R2, Backblaze B2, Yandex Object Storage).
   */
  chatFiles: {
    dir: process.env.CHAT_FILES_DIR || join(tmpdir(), 'vdvoem-chat'),
    maxBytes: Number(process.env.CHAT_FILE_MAX_MB || CHAT_FILE_MAX_MB) * 1024 * 1024,
    /** Сколько всего может занимать одна пара. */
    coupleQuotaBytes: Number(process.env.CHAT_QUOTA_MB || 1024) * 1024 * 1024,
    s3: process.env.S3_BUCKET
      ? {
          bucket: process.env.S3_BUCKET,
          endpoint: process.env.S3_ENDPOINT || undefined,
          region: process.env.S3_REGION || 'auto',
          accessKeyId: required('S3_ACCESS_KEY_ID'),
          secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
          /** Для MinIO и некоторых других хранилищ. */
          forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
        }
      : null,
  },
  /**
   * Ключ сервисного аккаунта Firebase (JSON целиком или в base64): тихие push, чтобы виджет
   * партнёра обновлялся сразу. Firebase Console → Project settings → Service accounts →
   * Generate new private key. Пусто = push выключены, виджет обновляется раз в 15 минут.
   */
  firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT || null,
  publicAppUrl: process.env.PUBLIC_APP_URL ?? 'https://vdvoem.app',
  /**
   * Ссылки-приглашения /j/<код>: страница для тех, у кого нет приложения,
   * и файлы проверки App Links (Android) и Universal Links (iOS).
   */
  links: {
    androidPackage: process.env.ANDROID_PACKAGE || 'app.vdvoem',
    /**
     * SHA-256 сертификатов, которыми подписан APK, через запятую.
     * По умолчанию стоит отпечаток debug.keystore из шаблона Expo: им сейчас
     * подписывает сборки GitHub Actions. Сменится вместе с ключом подписи.
     */
    androidCertSha256: list(
      process.env.ANDROID_CERT_SHA256,
      'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C',
    ),
    /** Team ID из Apple Developer, без него iOS-файл не отдаётся. */
    appleTeamId: process.env.APPLE_TEAM_ID || null,
    iosBundleId: process.env.IOS_BUNDLE_ID || 'app.vdvoem',
    /** Прямая ссылка на установку (магазин или APK). Важнее GitHub-релизов. */
    appDownloadUrl: process.env.APP_DOWNLOAD_URL || null,
    /** Если задан токен, /download отдаёт APK из последнего релиза репозитория. */
    githubRepo: process.env.GITHUB_REPO || 'dryjorse/vdvoem',
    githubToken: process.env.GITHUB_TOKEN || null,
  },
} as const;

function list(value: string | undefined, fallback: string): string[] {
  return (value || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
