import { generateKeyPairSync } from 'node:crypto';
import { decodeJwt, importSPKI, jwtVerify } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  project_id: 'vdvoem-test',
  client_email: 'push@vdvoem-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  token_uri: 'https://oauth2.googleapis.com/token',
};

/** Поддельная БД: у пользователя u1 есть токен устройства, update запоминается. */
function fakeDb(pushToken: string | null) {
  const updates: unknown[] = [];
  return {
    updates,
    query: { users: { findFirst: async () => ({ pushToken }) } },
    update: () => ({ set: (v: unknown) => ({ where: async () => updates.push(v) }) }),
  };
}

async function load(raw: string | undefined) {
  vi.resetModules();
  if (raw === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT;
  else process.env.FIREBASE_SERVICE_ACCOUNT = raw;
  return import('./push/push.service.js');
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
});

describe('PushService', () => {
  it('стирает токен только при UNREGISTERED или неверном токене', async () => {
    const { isDeadToken } = await load(undefined);
    expect(isDeadToken('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}')).toBe(true);
    expect(isDeadToken('{"error":{"status":"INVALID_ARGUMENT","message":"The registration token is not a valid FCM registration token"}}')).toBe(true);
    expect(isDeadToken('{"error":{"status":"NOT_FOUND","message":"Requested entity was not found."}}')).toBe(false);
    expect(isDeadToken('{"error":{"status":"INVALID_ARGUMENT","message":"Invalid JSON payload"}}')).toBe(false);
    expect(isDeadToken('<html>')).toBe(false);
  });

  it('разбирает ключ как JSON и как base64, мусор — нет', async () => {
    const { parseAccount } = await load(undefined);
    const json = JSON.stringify(account);
    expect(parseAccount(json)?.project_id).toBe('vdvoem-test');
    expect(parseAccount(Buffer.from(json).toString('base64'))?.client_email).toBe(account.client_email);
    expect(parseAccount('{"a":1}')).toBeNull();
    expect(parseAccount(null)).toBeNull();
  });

  it('без ключа ничего не шлёт', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { PushService } = await load(undefined);
    const push = new PushService(fakeDb('tok') as never);
    expect(push.enabled).toBe(false);
    push.toUser('u1', { type: 'refresh' });
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('получает OAuth-токен подписанным JWT и шлёт data-push с высоким приоритетом', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'ya29.x', expires_in: 3600 }));
      return new Response('{}');
    });
    const { PushService } = await load(JSON.stringify(account));
    const push = new PushService(fakeDb('device-token') as never);
    push.toUser('u1', { type: 'status', status: '{"mood":"love"}' });
    push.toUser('u1', { type: 'refresh' });
    await vi.waitFor(() => expect(calls.filter((c) => c.url.includes('fcm')).length).toBe(2));

    const oauth = calls.find((c) => c.url.includes('oauth2'))!;
    const assertion = new URLSearchParams(oauth.init.body as string).get('assertion')!;
    const spki = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const { payload } = await jwtVerify(assertion, await importSPKI(spki, 'RS256'), { audience: account.token_uri });
    expect(payload.iss).toBe(account.client_email);
    expect(decodeJwt(assertion).scope).toBe('https://www.googleapis.com/auth/firebase.messaging');

    const send = calls.find((c) => c.url.includes('fcm'))!;
    expect(send.url).toBe('https://fcm.googleapis.com/v1/projects/vdvoem-test/messages:send');
    expect((send.init.headers as Record<string, string>).Authorization).toBe('Bearer ya29.x');
    const body = JSON.parse(send.init.body as string);
    expect(body.message.token).toBe('device-token');
    expect(body.message.android.priority).toBe('HIGH');
    expect(body.message.android.collapse_key).toBe('status');
    // Два запроса подряд — один OAuth-токен.
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBe(1);
    expect(body.message.notification).toBeUndefined();
  });

  it('стирает токен, который FCM больше не знает', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('oauth2')
        ? new Response(JSON.stringify({ access_token: 'a', expires_in: 3600 }))
        : new Response(
            '{"error":{"code":404,"status":"NOT_FOUND","details":[{"@type":"type.googleapis.com/google.firebase.fcm.v1.FcmError","errorCode":"UNREGISTERED"}]}}',
            { status: 404 },
          ),
    );
    const { PushService } = await load(JSON.stringify(account));
    const db = fakeDb('old-token');
    new PushService(db as never).toUser('u1', { type: 'refresh' });
    await vi.waitFor(() => expect(db.updates).toEqual([{ pushToken: null }]));
  });
});
