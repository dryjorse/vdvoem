import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import type { AuthResponse, CoupleDto, MessageDto, MessagesPage, WatchChatMessage, WatchSessionDto } from '@vdvoem/shared';
import { AppModule } from '../src/app.module.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Чат пары через настоящий сервер: два человека, у Тимура два устройства.
 * Проверяем то, на что жаловались: счётчик непрочитанных должен гаснуть везде.
 */
describe('Чат: прочтение и счётчик непрочитанных', () => {
  let app: INestApplication;
  let url: string;
  const sockets: Socket[] = [];
  const stamp = Date.now();
  const http = () => request(app.getHttpServer());
  const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });
  let timur: AuthResponse;
  let alina: AuthResponse;
  let timurPhone: Socket;
  let timurTablet: Socket;
  let alinaPhone: Socket;

  function connect(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const s = io(url, { auth: { token }, transports: ['websocket'], reconnection: false });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  }
  /** Все события `event`, пришедшие на сокет с момента вызова. */
  function collect<T>(s: Socket, event: string): T[] {
    const got: T[] = [];
    s.on(event, (p: T) => got.push(p));
    return got;
  }
  const unread = async (a: AuthResponse) =>
    ((await http().get('/messages/unread').set(auth(a)).expect(200)).body as { count: number }).count;
  async function say(s: Socket, text: string): Promise<MessageDto> {
    const res = await s.timeout(3000).emitWithAck('chat:send', { clientId: `${text}-${Math.random()}`, text });
    if (!res.ok) throw new Error(res.error);
    return res.message as MessageDto;
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
    const reg = async (login: string) =>
      (await http().post('/auth/register').send({ email: `${login}.c${stamp}@test.dev`, password: 'secret123', name: login }).expect(201))
        .body as AuthResponse;
    timur = await reg('timur');
    alina = await reg('alina');
    const invite = (await http().post('/couple/invite').set(auth(timur)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(alina)).send({ code: invite.inviteCode }).expect(200);
    timurPhone = await connect(timur.token);
    timurTablet = await connect(timur.token);
    alinaPhone = await connect(alina.token);
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await app.close();
  });

  it('счётчик считает всю историю и гаснет после прочтения на всех устройствах', async () => {
    expect(await unread(timur)).toBe(0);
    // Пачка подряд: сообщения в одну миллисекунду и с разными микросекундами.
    const sent: MessageDto[] = [];
    for (let i = 0; i < 45; i++) sent.push(await say(alinaPhone, `привет ${i}`));
    expect(await unread(timur)).toBe(45);
    expect(await unread(alina)).toBe(0);

    const tabletReads = collect<{ userId: string; upTo: string }>(timurTablet, 'chat:read');
    const alinaReads = collect<{ userId: string; upTo: string }>(alinaPhone, 'chat:read');
    // Телефон открыл чат и отметил по id самого нового сообщения.
    timurPhone.emit('chat:read', sent[sent.length - 1].id);
    await sleep(300);

    expect(await unread(timur)).toBe(0);
    // Планшет Тимура узнаёт, что он сам прочитал: так гаснет бейдж на других экранах.
    expect(tabletReads).toEqual([{ userId: timur.user.id, upTo: sent[sent.length - 1].createdAt }]);
    // Алина видит ✓✓ на всех своих сообщениях, включая самое последнее.
    expect(alinaReads).toHaveLength(1);
    const page = (await http().get('/messages?limit=100').set(auth(alina)).expect(200)).body as MessagesPage;
    const mine = page.items.filter((m) => m.senderId === alina.user.id);
    expect(mine).toHaveLength(45);
    expect(mine.every((m) => m.readAt && m.createdAt <= alinaReads[0].upTo)).toBe(true);
  });

  it('прочтение до середины оставляет более новые непрочитанными; REST-запасной путь работает', async () => {
    const a = await say(alinaPhone, 'раз');
    await say(alinaPhone, 'два');
    const c = await say(alinaPhone, 'три');
    expect(await unread(timur)).toBe(3);

    await http().post('/messages/read').set(auth(timur)).send({ upTo: a.id }).expect(200);
    expect(await unread(timur)).toBe(2);
    // Старый клиент присылает время, а не id — тоже работает.
    await http().post('/messages/read').set(auth(timur)).send({ upTo: c.createdAt }).expect(200);
    expect(await unread(timur)).toBe(0);
  });

  it('свои сообщения не попадают в мой счётчик, чужой id не помечает ничего', async () => {
    await say(timurPhone, 'я сам');
    expect(await unread(timur)).toBe(0);
    expect(await unread(alina)).toBe(1);
    const res = await http()
      .post('/messages/read')
      .set(auth(alina))
      .send({ upTo: '00000000-0000-4000-8000-000000000000' })
      .expect(200);
    expect(res.body).toEqual({ upTo: null });
    expect(await unread(alina)).toBe(1);
    await http().post('/messages/read').set(auth(alina)).send({ upTo: '' }).expect(400);
    await http().get('/messages/unread').expect(401);
  });

  it('пагинация не теряет сообщения на границе страниц', async () => {
    const all: MessageDto[] = [];
    let before: string | null = null;
    do {
      const q: string = before ? `?limit=7&before=${encodeURIComponent(before)}` : '?limit=7';
      const page = (await http().get(`/messages${q}`).set(auth(timur)).expect(200)).body as MessagesPage;
      all.push(...page.items);
      before = page.nextBefore;
    } while (before);
    expect(all).toHaveLength(45 + 3 + 1);
    expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
  });

  it('сообщения с одинаковым временем не теряются между страницами', async () => {
    // После округления до мс у старых сообщений время может совпасть.
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const coupleId = ((await http().get('/couple').set(auth(timur)).expect(200)).body as CoupleDto).id;
    await pool.query(`update messages set created_at = '2026-01-01T00:00:00.000Z' where couple_id = $1`, [coupleId]);
    await pool.end();
    const ids = new Set<string>();
    let before: string | null = null;
    do {
      const q: string = before ? `?limit=5&before=${encodeURIComponent(before)}` : '?limit=5';
      const page = (await http().get(`/messages${q}`).set(auth(timur)).expect(200)).body as MessagesPage;
      page.items.forEach((m) => ids.add(m.id));
      before = page.nextBefore;
    } while (before);
    expect(ids.size).toBe(45 + 3 + 1);
    await http().get('/messages?before=garbage').set(auth(timur)).expect(400);
  });

  it('чат просмотра отдельный: не попадает в основной чат и пропадает с концом сеанса', async () => {
    const before = ((await http().get('/messages?limit=100').set(auth(timur)).expect(200)).body as MessagesPage).items.length;
    const unreadBefore = await unread(timur);
    let sessionId = '00000000-0000-4000-8000-000000000000';
    const watchSay = async (s: Socket, text: string, clientId = `${text}-${Math.random()}`) => {
      const res = await s.timeout(3000).emitWithAck('watch:chat', { sessionId, clientId, text });
      if (!res.ok) throw new Error(res.error);
      return res.message as WatchChatMessage;
    };

    // Без сеанса писать некуда.
    await expect(watchSay(alinaPhone, 'рано')).rejects.toThrow('закончился');

    const first = (await http().post('/watch').set(auth(alina)).send({ url: 'https://youtu.be/dQw4w9WgXcQ' }).expect(201))
      .body as WatchSessionDto;
    // Сообщение в прошлый (несуществующий) сеанс не уходит в текущий.
    await expect(watchSay(alinaPhone, 'не туда')).rejects.toThrow('закончился');
    sessionId = first.id;
    const got = collect<WatchChatMessage>(timurTablet, 'watch:chat');
    const mainGot = collect<MessageDto>(timurTablet, 'chat:message');
    const m1 = await watchSay(alinaPhone, 'смотри, какой момент!', 'same-id');
    await watchSay(alinaPhone, 'смотри, какой момент!', 'same-id'); // повтор после обрыва
    await watchSay(timurPhone, 'ахах');
    await sleep(200);
    expect(got.map((m) => m.text)).toEqual(['смотри, какой момент!', 'ахах']);
    expect(m1.sessionId).toBe(first.id);
    expect(mainGot).toHaveLength(0);
    const h = (await http().get('/watch/chat').set(auth(timur)).expect(200)).body as { sessionId: string; items: WatchChatMessage[] };
    expect(h.sessionId).toBe(first.id);
    expect(h.items.map((m) => m.text)).toEqual(['смотри, какой момент!', 'ахах']);

    // Основной чат и счётчик не изменились.
    expect(((await http().get('/messages?limit=100').set(auth(timur)).expect(200)).body as MessagesPage).items).toHaveLength(before);
    expect(await unread(timur)).toBe(unreadBefore);

    // Новый сеанс — новая пустая история.
    const second = (await http().post('/watch').set(auth(timur)).send({ url: 'https://youtu.be/9bZkp7q19f0' }).expect(201))
      .body as WatchSessionDto;
    sessionId = second.id;
    expect(((await http().get('/watch/chat').set(auth(alina)).expect(200)).body as { items: unknown[] }).items).toEqual([]);
    const m2 = await watchSay(alinaPhone, 'второй фильм');
    expect(m2.sessionId).toBe(second.id);

    // Конец сеанса — история исчезает.
    await http().delete('/watch').set(auth(alina)).expect(204);
    expect((await http().get('/watch/chat').set(auth(alina)).expect(200)).body).toEqual({ sessionId: null, items: [] });
    const empty = await alinaPhone.timeout(3000).emitWithAck('watch:chat', { sessionId, clientId: 'x', text: '   ' });
    expect(empty.ok).toBe(false);
  });

  it('ответ, редактирование и удаление видны партнёру сразу и после перезагрузки', async () => {
    const q = await say(alinaPhone, 'Во сколько кино?');
    const updates = collect<MessageDto>(alinaPhone, 'chat:updated');
    const incoming = collect<MessageDto>(alinaPhone, 'chat:message');

    const r = await timurPhone.timeout(3000).emitWithAck('chat:send', { clientId: `r-${stamp}`, text: 'В восемь', replyToId: q.id });
    expect(r.ok).toBe(true);
    const reply = (r as { message: MessageDto }).message;
    expect(reply.replyTo).toEqual({ id: q.id, senderId: alina.user.id, text: 'Во сколько кино?', deleted: false });

    const e = await timurPhone.timeout(3000).emitWithAck('chat:edit', { id: reply.id, text: 'В девять' });
    expect(e.ok && e.message.text).toBe('В девять');
    expect(e.ok && e.message.editedAt).toBeTruthy();
    // Чужое сообщение менять и удалять нельзя.
    await http().patch(`/messages/${q.id}`).set(auth(timur)).send({ text: 'взлом' }).expect(403);
    await http().delete(`/messages/${q.id}`).set(auth(timur)).expect(403);
    await http().patch(`/messages/not-a-uuid`).set(auth(timur)).send({ text: 'x' }).expect(404);
    await http().patch(`/messages/${reply.id}`).set(auth(timur)).send({ text: '   ' }).expect(400);

    // Алина удаляет вопрос — у ответа цитата становится «удалено».
    await http().delete(`/messages/${q.id}`).set(auth(alina)).expect(200);
    await sleep(200);
    expect(incoming.map((m) => m.id)).toEqual([reply.id]);
    expect(updates.map((m) => [m.id, m.text, !!m.deletedAt])).toEqual([
      [reply.id, 'В девять', false],
      [q.id, '', true],
    ]);
    const page = (await http().get('/messages?limit=5').set(auth(timur)).expect(200)).body as MessagesPage;
    const again = page.items.find((m) => m.id === reply.id)!;
    expect(again.text).toBe('В девять');
    expect(again.replyTo).toEqual({ id: q.id, senderId: alina.user.id, text: '', deleted: true });
    const gone = page.items.find((m) => m.id === q.id)!;
    expect(gone).toMatchObject({ text: '' });
    expect(gone.deletedAt).toBeTruthy();
    // Удалённое и отредактированное нельзя снова редактировать.
    await http().patch(`/messages/${q.id}`).set(auth(alina)).send({ text: 'вернуть' }).expect(400);
    // Ответить на удалённое нельзя.
    const onDeleted = await timurPhone.timeout(3000).emitWithAck('chat:send', { clientId: `d-${stamp}`, text: 'x', replyToId: q.id });
    expect(onDeleted.ok).toBe(false);
    // Человек из другой пары не видит и не трогает чужие сообщения.
    const reg = async (login: string) =>
      (await http().post('/auth/register').send({ email: `${login}.c${stamp}@test.dev`, password: 'secret123', name: login }).expect(201))
        .body as AuthResponse;
    const eve = await reg('eve');
    const bob = await reg('bob');
    const inv = (await http().post('/couple/invite').set(auth(eve)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(bob)).send({ code: inv.inviteCode }).expect(200);
    await http().patch(`/messages/${reply.id}`).set(auth(eve)).send({ text: 'взлом' }).expect(404);
    await http().delete(`/messages/${reply.id}`).set(auth(eve)).expect(404);
    await http().post('/messages').set(auth(eve)).send({ clientId: `e-${stamp}`, text: 'x', replyToId: reply.id }).expect(400);
    // Ответ на сообщение чужой пары — ошибка.
    const bad = await timurPhone.timeout(3000).emitWithAck('chat:send', { clientId: `b-${stamp}`, text: 'x', replyToId: '00000000-0000-4000-8000-000000000000' });
    expect(bad.ok).toBe(false);
  });

  it('удалённое непрочитанное сообщение не висит в счётчике', async () => {
    await http().post('/messages/read').set(auth(timur)).send({ upTo: new Date().toISOString() }).expect(200);
    const m = await say(alinaPhone, 'ой, не тебе');
    expect(await unread(timur)).toBe(1);
    await alinaPhone.timeout(3000).emitWithAck('chat:delete', { id: m.id });
    expect(await unread(timur)).toBe(0);
  });
});
