import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import request from 'supertest';
import type { AuthResponse, OAuthProvider } from '@vdvoem/shared';
import { AppModule } from '../src/app.module.js';
import { OAuthVerifier } from '../src/auth/oauth.verifier.js';
import { config } from '../src/config.js';

/** Ключи провайдеров подменены локальными, остальное как в проде. Нужен Postgres. */
describe('Вход через Google и Apple', () => {
  let app: INestApplication;
  let privateKey: CryptoKey;
  let jwk: JWK;
  const stamp = Date.now();
  const oauth = config.oauth as { googleClientIds: string[]; appleClientIds: string[] };
  const savedGoogle = oauth.googleClientIds;

  class LocalVerifier extends OAuthVerifier {
    protected override keys() {
      return createLocalJWKSet({ keys: [jwk] });
    }
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
    oauth.googleClientIds = ['web-client.apps.googleusercontent.com'];
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OAuthVerifier)
      .useClass(LocalVerifier)
      .compile();
    app = mod.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    oauth.googleClientIds = savedGoogle;
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  function token(provider: OAuthProvider, claims: Record<string, unknown>, aud?: string) {
    const iss = provider === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com';
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(iss)
      .setAudience(aud ?? (provider === 'google' ? 'web-client.apps.googleusercontent.com' : 'app.vdvoem'))
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
  }

  const login = (provider: OAuthProvider, idToken: string, name?: string) =>
    http().post('/auth/oauth').send({ provider, idToken, name });

  it('Google создаёт аккаунт, повторный вход попадает в него же', async () => {
    const email = `g.${stamp}@gmail.com`;
    const t = await token('google', { sub: `g-${stamp}`, email, email_verified: true, name: 'Алина' });
    const first = (await login('google', t).expect(200)).body as AuthResponse;
    expect(first.user).toMatchObject({ email, name: 'Алина' });
    const again = (await login('google', t).expect(200)).body as AuthResponse;
    expect(again.user.id).toBe(first.user.id);
    await http().get('/me').set('Authorization', `Bearer ${again.token}`).expect(200);
    // Пароля у такого аккаунта нет: понятная ошибка вместо падения.
    const res = await http().post('/auth/login').send({ email, password: 'whatever1' }).expect(401);
    expect(res.body.message).toContain('Google');
  });

  it('подтверждённый email привязывается к аккаунту с паролем', async () => {
    const email = `p.${stamp}@test.dev`;
    const reg = (await http().post('/auth/register').send({ email, password: 'secret123', name: 'Тимур' }).expect(201))
      .body as AuthResponse;
    const viaApple = (await login('apple', await token('apple', { sub: `a-${stamp}`, email, email_verified: 'true' })).expect(200))
      .body as AuthResponse;
    expect(viaApple.user.id).toBe(reg.user.id);
    // Пароль продолжает работать.
    await http().post('/auth/login').send({ email, password: 'secret123' }).expect(200);
  });

  it('неподтверждённый email не захватывает чужой аккаунт', async () => {
    const email = `u.${stamp}@test.dev`;
    await http().post('/auth/register').send({ email, password: 'secret123', name: 'Ира' }).expect(201);
    const t = await token('google', { sub: `u-${stamp}`, email, email_verified: false });
    await login('google', t).expect(409);
  });

  it('Apple: имя приходит от приложения', async () => {
    const t = await token('apple', { sub: `n-${stamp}`, email: `relay.${stamp}@privaterelay.appleid.com`, email_verified: true });
    const res = (await login('apple', t, 'Марат').expect(200)).body as AuthResponse;
    expect(res.user.name).toBe('Марат');
  });

  it('отклоняет чужой client ID, подделку и выключенного провайдера', async () => {
    await login('google', await token('google', { sub: 'x', email: 'x@x.dev', email_verified: true }, 'someone-else')).expect(401);
    const forged = (await token('google', { sub: 'x', email: 'x@x.dev', email_verified: true })).slice(0, -4) + 'AAAA';
    await login('google', forged).expect(401);
    oauth.googleClientIds = [];
    const res = await login('google', await token('google', { sub: 'x' })).expect(503);
    expect(res.body.message).toContain('не настроен');
    oauth.googleClientIds = ['web-client.apps.googleusercontent.com'];
  });
});
