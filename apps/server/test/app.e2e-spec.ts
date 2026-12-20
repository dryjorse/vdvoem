import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { INTRO_MS, type AuthResponse, type CoupleDto, type MessageDto, type StatusDto, type WatchSessionDto } from '@vdvoem/shared';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module.js';
import { DB, type Db } from '../src/db/db.module.js';
import { users } from '../src/db/schema.js';

/**
 * Сквозной сценарий: регистрация двух людей → приглашение → связка →
 * статус → чат через WebSocket. Нужен Postgres из DATABASE_URL.
 */
describe('Пара: от регистрации до чата', () => {
  let app: INestApplication;
  let url: string;
  const sockets: Socket[] = [];
  const stamp = Date.now();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    url = await app.getUrl();
    url = url.replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function register(login: string, name: string): Promise<AuthResponse> {
    const res = await http()
      .post('/auth/register')
      .send({ email: `${login}.${stamp}@test.dev`, password: 'secret123', name })
      .expect(201);
    return res.body as AuthResponse;
  }

  function connect(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(url, { auth: { token }, transports: ['websocket'] });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  }

  const next = <T>(s: Socket, event: string) => new Promise<T>((r) => s.once(event, r));

  it('проходит весь путь', async () => {
    const timur = await register('timur', 'Тимур');
    const alina = await register('alina', 'Алина');
    const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });

    await http().post('/auth/register').send({ email: `x${stamp}`, password: '1', name: '' }).expect(400);
    await http()
      .post('/auth/login')
      .send({ email: `timur.${stamp}@test.dev`, password: 'wrong-pass' })
      .expect(401);

    // Тимур получает код и ждёт по сокету.
    const invite = (await http().post('/couple/invite').set(auth(timur)).expect(200)).body as CoupleDto;
    expect(invite.inviteCode).toMatch(/^[A-Z2-9]{6}$/);
    expect(invite.partner).toBeNull();
    const again = (await http().post('/couple/invite').set(auth(timur)).expect(200)).body as CoupleDto;
    expect(again.inviteCode).toBe(invite.inviteCode);

    const sT = await connect(timur.token);
    const joinedEvt = next<CoupleDto>(sT, 'couple:joined');

    await http().post('/couple/join').set(auth(timur)).send({ code: invite.inviteCode }).expect(400);
    await http().post('/couple/join').set(auth(alina)).send({ code: 'ZZZZZZ' }).expect(404);
    const joined = (
      await http().post('/couple/join').set(auth(alina)).send({ code: invite.inviteCode.toLowerCase() }).expect(200)
    ).body as CoupleDto;
    expect(joined.partner?.name).toBe('Тимур');
    expect((await joinedEvt).partner?.name).toBe('Алина');

    // Дата начала отношений.
    const upd = (await http().patch('/couple').set(auth(alina)).send({ startedOn: '2024-02-14' }).expect(200))
      .body as CoupleDto;
    expect(upd.startedOn).toBe('2024-02-14');

    // Статус Алины приходит Тимуру в реальном времени.
    const sA = await connect(alina.token);
    const statusEvt = next<StatusDto>(sT, 'status:updated');
    await http().put('/status').set(auth(alina)).send({ mood: 'miss', text: 'Скучаю по тебе' }).expect(200);
    expect((await statusEvt).mood).toBe('miss');
    const list = (await http().get('/status').set(auth(timur)).expect(200)).body as StatusDto[];
    expect(list.map((s) => s.userId)).toContain(alina.user.id);
    await http().put('/status').set(auth(alina)).send({ mood: 'nope' }).expect(400);

    // Токен push одного телефона переходит к тому, кто вошёл на нём последним.
    const db = app.get<Db>(DB);
    const device = `fcm-device-${stamp}`;
    await http().put('/me/push-token').set(auth(alina)).send({ token: device }).expect(204);
    await http().put('/me/push-token').set(auth(timur)).send({ token: device }).expect(204);
    const owners = await db.select({ id: users.id }).from(users).where(eq(users.pushToken, device));
    expect(owners.map((u) => u.id)).toEqual([timur.user.id]);
    await http().delete('/me/push-token').set(auth(timur)).expect(204);
    expect(await db.select({ id: users.id }).from(users).where(eq(users.pushToken, device))).toEqual([]);

    // Чат: отправка через сокет с подтверждением, доставка партнёру, без дублей.
    const msgEvt = next<MessageDto>(sA, 'chat:message');
    const ack = await sT.emitWithAck('chat:send', { clientId: 'c1', text: 'Привет!' });
    expect(ack.ok).toBe(true);
    expect((await msgEvt).text).toBe('Привет!');
    const ack2 = await sT.emitWithAck('chat:send', { clientId: 'c1', text: 'Привет!' });
    expect(ack2.message.id).toBe(ack.message.id);

    const page = (await http().get('/messages').set(auth(alina)).expect(200)).body;
    expect(page.items).toHaveLength(1);

    const readEvt = next<{ userId: string }>(sT, 'chat:read');
    sA.emit('chat:read', ack.message.createdAt);
    expect((await readEvt).userId).toBe(alina.user.id);

    // Совместный просмотр: лобби → оба готовы → интро → синхронное управление.
    await http().post('/watch').set(auth(timur)).send({ url: 'not a url' }).expect(400);
    const lobbyEvt = next<WatchSessionDto>(sA, 'watch:state');
    const started = (
      await http().post('/watch').set(auth(timur)).send({ url: 'https://youtu.be/dQw4w9WgXcQ' }).expect(201)
    ).body as WatchSessionDto;
    expect(started).toMatchObject({ provider: 'youtube', videoId: 'dQw4w9WgXcQ', sync: 'full', stage: 'lobby' });
    expect((await lobbyEvt).ready).toEqual([timur.user.id]);

    const goEvt = next<WatchSessionDto>(sT, 'watch:state');
    sA.emit('watch:ready', true);
    const go = await goEvt;
    expect(go.stage).toBe('playing');
    expect(go.anchorAt - go.serverNow).toBeGreaterThan(INTRO_MS - 500);

    await new Promise((r) => setTimeout(r, INTRO_MS + 200));
    const pauseEvt = next<WatchSessionDto>(sA, 'watch:state');
    sT.emit('watch:control', { action: 'pause', position: 12.5 });
    const paused = await pauseEvt;
    expect(paused).toMatchObject({ playing: false, position: 12.5 });

    const reactEvt = next<{ kind: string }>(sT, 'watch:reaction');
    sA.emit('watch:react', { kind: 'heart', position: 12.5 });
    expect((await reactEvt).kind).toBe('heart');

    const endEvt = next<WatchSessionDto | null>(sT, 'watch:state');
    await http().delete('/watch').set(auth(alina)).expect(204);
    expect(await endEvt).toBeNull();
  }, 20_000);
});
