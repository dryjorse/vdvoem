import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import type { AuthResponse, ChatAttachment, CoupleDto, MessageDto, MessagesPage } from '@vdvoem/shared';

// Настройки хранилища читаются при импорте config — задаём до загрузки приложения.
process.env.CHAT_FILES_DIR = mkdtempSync(join(tmpdir(), 'vdvoem-chat-test-'));
process.env.CHAT_FILE_MAX_MB = '1';
process.env.CHAT_QUOTA_MB = '2';
const { AppModule } = await import('../src/app.module.js');
const { ChatFilesService } = await import('../src/chat/chat-files.service.js');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Картинка 1×1 PNG.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a5c4e7c10000000049454e44ae426082', 'hex');

describe('Чат: фото, голосовые и файлы', () => {
  let app: INestApplication;
  let url: string;
  const sockets: Socket[] = [];
  const stamp = Date.now();
  const http = () => request(app.getHttpServer());
  const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });
  let timur: AuthResponse;
  let alina: AuthResponse;
  let eve: AuthResponse;
  let bob: AuthResponse;
  let alinaPhone: Socket;

  const reg = async (login: string) =>
    (await http().post('/auth/register').send({ email: `${login}.f${stamp}@test.dev`, password: 'secret123', name: login }).expect(201))
      .body as AuthResponse;
  async function pair(a: AuthResponse, b: AuthResponse) {
    const invite = (await http().post('/couple/invite').set(auth(a)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(b)).send({ code: invite.inviteCode }).expect(200);
  }
  const upload = (who: AuthResponse, buf: Buffer, filename: string, contentType: string, fields: Record<string, string>) => {
    let r = http().post('/chat/files').set(auth(who));
    for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
    return r.attach('file', buf, { filename, contentType });
  };
  const send = (who: AuthResponse, body: object) => http().post('/messages').set(auth(who)).send({ clientId: `c-${Math.random()}`, ...body });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
    timur = await reg('timur');
    alina = await reg('alina');
    eve = await reg('eve');
    bob = await reg('bob');
    await pair(timur, alina);
    await pair(eve, bob);
    alinaPhone = io(url, { auth: { token: alina.token }, transports: ['websocket'], reconnection: false });
    sockets.push(alinaPhone);
    await new Promise<void>((r) => alinaPhone.on('connect', () => r()));
  });

  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await app.close();
  });

  it('фото: загрузка, сообщение с подписью, партнёр получает и открывает по ссылке', async () => {
    const got: MessageDto[] = [];
    alinaPhone.on('chat:message', (m: MessageDto) => got.push(m));
    const a = (await upload(timur, PNG, 'Море.png', 'image/png', { kind: 'image', width: '1', height: '1' }).expect(201)).body as ChatAttachment;
    expect(a).toMatchObject({ kind: 'image', name: 'Море.png', size: PNG.length, mime: 'image/png', width: 1, height: 1 });
    expect(a.url).toMatch(/^\/chat\/files\/[\w-]+\/[\w-]{24}\.png$/);

    const m = (await send(timur, { text: 'Смотри, где я', attachmentId: a.id }).expect(201)).body as MessageDto;
    expect(m.attachment).toEqual(a);
    await sleep(200);
    expect(got.map((x) => x.attachment?.id)).toEqual([a.id]);

    const res = await http().get(a.url).expect(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toContain("inline; filename=\"____.png\"; filename*=UTF-8''%D0%9C%D0%BE%D1%80%D0%B5.png");
    expect(res.headers['cache-control']).toBe('private, max-age=86400');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(res.body as Buffer, PNG)).toBe(0);

    // Тот же файл второй раз не прикрепить.
    await send(timur, { attachmentId: a.id }).expect(400);
    // В истории вложение на месте.
    const page = (await http().get('/messages').set(auth(alina)).expect(200)).body as MessagesPage;
    expect(page.items[0].attachment?.id).toBe(a.id);
  });

  it('голосовое без текста, ответ на него показывает «Голосовое сообщение»', async () => {
    const wave = JSON.stringify([0, 0.5, 1, 0.25]);
    const v = (
      await upload(alina, Buffer.alloc(3000, 1), 'voice.m4a', 'audio/mp4', { kind: 'voice', durationMs: '4200', waveform: wave }).expect(201)
    ).body as ChatAttachment;
    expect(v).toMatchObject({ kind: 'voice', durationMs: 4200, waveform: [0, 0.5, 1, 0.25] });
    const m = (await send(alina, { attachmentId: v.id }).expect(201)).body as MessageDto;
    expect(m.text).toBe('');
    const r = (await send(timur, { text: 'Ахаха', replyToId: m.id }).expect(201)).body as MessageDto;
    expect(r.replyTo).toMatchObject({ id: m.id, text: 'Голосовое сообщение', kind: 'voice', deleted: false });
    // Пустое сообщение без файла — нельзя.
    await send(timur, { text: '  ' }).expect(400);
  });

  it('проверки: чужой файл, неподходящий вид, слишком большой, место пары, без входа, опасный HTML', async () => {
    const f = (await upload(timur, Buffer.from('hello'), 'notes.txt', 'text/plain', { kind: 'file' }).expect(201)).body as ChatAttachment;
    // Чужой человек и даже партнёр не может прикрепить мой файл.
    await send(alina, { attachmentId: f.id }).expect(400);
    await send(eve, { attachmentId: f.id }).expect(400);
    // Текст под видом фото — нет.
    await upload(timur, Buffer.from('hello'), 'x.txt', 'text/plain', { kind: 'image' }).expect(400);
    await upload(timur, Buffer.from('hello'), 'x.txt', 'text/plain', { kind: 'sticker' }).expect(400);
    await upload(timur, Buffer.alloc(1_100_000), 'big.mp4', 'video/mp4', { kind: 'video' }).expect(413);
    await http().post('/chat/files').attach('file', PNG, 'x.png').field('kind', 'image').expect(401);
    // Место пары — 2 МБ.
    await upload(timur, Buffer.alloc(900_000), 'a.mp4', 'video/mp4', { kind: 'video' }).expect(201);
    await upload(timur, Buffer.alloc(900_000), 'b.mp4', 'video/mp4', { kind: 'video' }).expect(201);
    const full = await upload(timur, Buffer.alloc(900_000), 'c.mp4', 'video/mp4', { kind: 'video' }).expect(413);
    expect(full.body.message).toContain('Место для файлов');

    const html = (await upload(eve, Buffer.from('<script>alert(1)</script>'), 'x.html', 'text/html', { kind: 'file' }).expect(201))
      .body as ChatAttachment;
    const res = await http().get(html.url).expect(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['content-security-policy']).toContain('sandbox');
    await http().get('/chat/files/..%2F..%2Fetc/passwd').expect(404);
    await http().get('/chat/files/abc/nope.png').expect(404);

    // Параллельные загрузки не обходят место пары: из трёх по 900 КБ проходят две.
    const par = await Promise.all([1, 2, 3].map((i) => upload(eve, Buffer.alloc(900_000), `p${i}.mp4`, 'video/mp4', { kind: 'video' })));
    expect(par.map((r) => r.status).sort()).toEqual([201, 201, 413]);
    // Один файл двумя сообщениями одновременно: одно уходит, второе — понятная ошибка, не 500.
    const one = (await upload(bob, Buffer.from('x'), 'one.txt', 'text/plain', { kind: 'file' }).expect(201)).body as ChatAttachment;
    const twice = await Promise.all([send(bob, { attachmentId: one.id }), send(bob, { attachmentId: one.id })]);
    expect(twice.map((r) => r.status).sort()).toEqual([201, 400]);
  });

  it('«удалить у обоих» удаляет файл, брошенные загрузки чистятся', async () => {
    const a = (await upload(alina, PNG, 'p.png', 'image/png', { kind: 'image' }).expect(201)).body as ChatAttachment;
    const m = (await send(alina, { attachmentId: a.id }).expect(201)).body as MessageDto;
    await http().get(a.url).expect(200);
    const del = (await http().delete(`/messages/${m.id}`).set(auth(alina)).expect(200)).body as MessageDto;
    expect(del.attachment).toBeNull();
    await http().get(a.url).expect(404);

    const orphan = (await upload(alina, PNG, 'o.png', 'image/png', { kind: 'image' }).expect(201)).body as ChatAttachment;
    const svc = app.get(ChatFilesService);
    expect(await svc.sweep(Date.now())).toBe(0); // свежая — ещё ждём отправки
    const removed = await svc.sweep(Date.now() + 2 * 3600_000);
    expect(removed).toBeGreaterThanOrEqual(1);
    await http().get(orphan.url).expect(404);
    // Отправленные файлы сборщик не трогает.
    const page = (await http().get('/messages').set(auth(timur)).expect(200)).body as MessagesPage;
    const photo = page.items.find((x) => x.attachment?.kind === 'image')!;
    await http().get(photo.attachment!.url).expect(200);
  });
});
