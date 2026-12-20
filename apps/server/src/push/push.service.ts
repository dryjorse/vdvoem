import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { importPKCS8, SignJWT } from 'jose';
import { config } from '../config.js';
import { DB, type Db } from '../db/db.module.js';
import { users } from '../db/schema.js';

type ServiceAccount = { project_id: string; client_email: string; private_key: string; token_uri?: string };

/**
 * Токен устройства бесполезен: приложение удалено или токен сменился (errorCode UNREGISTERED),
 * либо это вообще не токен (INVALID_ARGUMENT про registration token).
 */
export function isDeadToken(body: string): boolean {
  try {
    const error = (JSON.parse(body) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } }).error;
    if (error?.details?.some((d) => d.errorCode === 'UNREGISTERED')) return true;
    return error?.status === 'INVALID_ARGUMENT' && /registration token/i.test(error.message ?? '');
  } catch {
    return false;
  }
}

const TIMEOUT_MS = 10_000;

/**
 * Тихие push через Firebase Cloud Messaging (HTTP v1) без firebase-admin: токен доступа
 * подписывается ключом сервисного аккаунта через jose. Без FIREBASE_SERVICE_ACCOUNT ничего не шлёт.
 * Сейчас используется, чтобы виджет на телефоне партнёра обновлялся сразу, даже когда приложение закрыто.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  private readonly account: ServiceAccount | null = parseAccount(config.firebaseServiceAccount);
  private accessToken: { value: string; expiresAt: number } | null = null;
  private pendingToken: Promise<string> | null = null;

  constructor(@Inject(DB) private readonly db: Db) {
    if (config.firebaseServiceAccount && !this.account) this.log.error('FIREBASE_SERVICE_ACCOUNT не разобран: push выключены');
  }

  get enabled(): boolean {
    return this.account !== null;
  }

  /** Токен устройства теперь у этого пользователя; у прежнего владельца (другой аккаунт на том же телефоне) убираем. */
  async setToken(userId: string, token: string): Promise<void> {
    await this.db.update(users).set({ pushToken: null }).where(and(eq(users.pushToken, token), ne(users.id, userId)));
    await this.db.update(users).set({ pushToken: token }).where(eq(users.id, userId));
  }

  /** Выход из аккаунта: этот телефон больше не получает статусы партнёра. Одно устройство на пользователя. */
  async clearToken(userId: string): Promise<void> {
    await this.db.update(users).set({ pushToken: null }).where(eq(users.id, userId));
  }

  /** Тихий data-push пользователю. Не бросает: push — дополнение, основное идёт через WebSocket. */
  toUser(userId: string, data: Record<string, string>): void {
    if (!this.account) return;
    void this.send(userId, data).catch((e: unknown) => this.log.warn(`push не отправлен: ${String(e)}`));
  }

  private async send(userId: string, data: Record<string, string>, retried = false): Promise<void> {
    const user = await this.db.query.users.findFirst({ where: eq(users.id, userId), columns: { pushToken: true } });
    const token = user?.pushToken;
    if (!token || !this.account) return;
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          data,
          android: {
            // HIGH доставляет сразу, даже в режиме Doze. Уведомления не показываем, поэтому FCM может
            // со временем понизить до NORMAL — тогда push придёт, как только телефон разблокируют.
            priority: 'HIGH',
            ttl: '3600s',
            // Пока телефон офлайн, копится только последнее сообщение каждого типа.
            collapse_key: data.type ?? 'widget',
          },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return;
    const body = await res.text();
    if (res.status === 401 && !retried) {
      this.accessToken = null;
      return this.send(userId, data, true);
    }
    if (res.status === 403 && body.includes('SENDER_ID_MISMATCH')) {
      this.log.error('SENDER_ID_MISMATCH: google-services.json приложения и FIREBASE_SERVICE_ACCOUNT из разных проектов Firebase');
    }
    if (isDeadToken(body)) {
      await this.db.update(users).set({ pushToken: null }).where(and(eq(users.id, userId), eq(users.pushToken, token)));
      return;
    }
    throw new Error(`FCM ${res.status}: ${body.slice(0, 300)}`);
  }

  /** OAuth-токен Google для FCM, кэшируется почти на час; одновременные запросы ждут один. */
  private token(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt - 60_000 > Date.now()) return Promise.resolve(this.accessToken.value);
    this.pendingToken ??= this.fetchToken().finally(() => {
      this.pendingToken = null;
    });
    return this.pendingToken;
  }

  private async fetchToken(): Promise<string> {
    const now = Date.now();
    const account = this.account!;
    const tokenUri = account.token_uri || 'https://oauth2.googleapis.com/token';
    const key = await importPKCS8(account.private_key, 'RS256');
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.client_email)
      .setSubject(account.client_email)
      .setAudience(tokenUri)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);
    const res = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`OAuth ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = { value: json.access_token, expiresAt: now + json.expires_in * 1000 };
    return json.access_token;
  }
}

/** JSON ключа сервисного аккаунта как есть или в base64 (удобнее для переменных окружения). */
export function parseAccount(raw: string | null): ServiceAccount | null {
  if (!raw) return null;
  for (const text of [raw, safeBase64(raw)]) {
    if (!text) continue;
    try {
      const a = JSON.parse(text) as ServiceAccount;
      if (a.project_id && a.client_email && a.private_key) return { ...a, private_key: a.private_key.replace(/\\n/g, '\n') };
    } catch {
      // следующий вариант
    }
  }
  return null;
}

function safeBase64(raw: string): string | null {
  try {
    return Buffer.from(raw, 'base64').toString('utf8');
  } catch {
    return null;
  }
}
