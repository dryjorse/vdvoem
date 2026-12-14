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
  publicAppUrl: process.env.PUBLIC_APP_URL ?? 'https://vdvoem.app',
} as const;
