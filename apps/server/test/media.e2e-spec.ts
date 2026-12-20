import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { AuthResponse, CoupleDto, UploadedMediaDto, WatchSessionDto } from '@vdvoem/shared';

// Настройки хранилища читаются при импорте config, поэтому задаём их до загрузки приложения.
const dir = mkdtempSync(join(tmpdir(), 'vdvoem-media-test-'));
process.env.MEDIA_DIR = dir;
process.env.MEDIA_MAX_MB = '1';
const { AppModule } = await import('../src/app.module.js');

describe('Свой файл для «Смотреть вместе»', () => {
  let app: INestApplication;
  const stamp = Date.now();
  const http = () => request(app.getHttpServer());
  const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });
  let timur: AuthResponse;
  let alina: AuthResponse;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.init();
    const reg = async (login: string) =>
      (await http().post('/auth/register').send({ email: `${login}.m${stamp}@test.dev`, password: 'secret123', name: login }).expect(201))
        .body as AuthResponse;
    timur = await reg('timur');
    alina = await reg('alina');
    const invite = (await http().post('/couple/invite').set(auth(timur)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(alina)).send({ code: invite.inviteCode }).expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  const song = Buffer.alloc(200_000, 7);

  it('загружает mp3, отдаёт партнёру по ссылке с перемоткой (Range) и запускает просмотр', async () => {
    const res = await http()
      .post('/media')
      .set(auth(timur))
      .attach('file', song, { filename: 'Наша песня.mp3', contentType: 'audio/mpeg' })
      .expect(201);
    const up = res.body as UploadedMediaDto;
    expect(up).toMatchObject({ name: 'Наша песня.mp3', size: song.length, kind: 'audio' });
    const path = new URL(up.url).pathname;
    expect(path).toMatch(/^\/media\/[\w-]+\/[\w-]{24}\.mp3$/);

    const whole = await http().get(path).expect(200);
    expect(Number(whole.headers['content-length'])).toBe(song.length);
    expect(whole.headers['content-type']).toContain('audio/mpeg');
    const part = await http().get(path).set('Range', 'bytes=100-199').expect(206);
    expect(part.headers['content-range']).toBe(`bytes 100-199/${song.length}`);

    const w = (await http().post('/watch').set(auth(timur)).send({ url: up.url, title: 'Наша песня' }).expect(201)).body as WatchSessionDto;
    expect(w).toMatchObject({ provider: 'audio', sync: 'full', title: 'Наша песня' });
    const seen = (await http().get('/watch').set(auth(alina)).expect(200)).body as WatchSessionDto;
    expect(seen.url).toBe(up.url);
  });

  it('новый файл пары заменяет старый', async () => {
    const a = (await http().post('/media').set(auth(alina)).attach('file', song, 'a.mp4').expect(201)).body as UploadedMediaDto;
    const b = (await http().post('/media').set(auth(alina)).attach('file', song, 'b.webm').expect(201)).body as UploadedMediaDto;
    expect(b.kind).toBe('video');
    await http().get(new URL(a.url).pathname).expect(404);
    await http().get(new URL(b.url).pathname).expect(200);
    const coupleDir = new URL(b.url).pathname.split('/')[2];
    expect(readdirSync(join(dir, coupleDir))).toHaveLength(1);
  });

  it('отклоняет чужие типы, слишком большие файлы, запросы без входа и попытки выйти из папки', async () => {
    await http().post('/media').set(auth(timur)).attach('file', Buffer.from('hi'), 'notes.txt').expect(400);
    await http().post('/media').set(auth(timur)).attach('file', Buffer.alloc(1_100_000), 'big.mp4').expect(413);
    await http().post('/media').attach('file', song, 'x.mp3').expect(401);
    await http().get('/media/..%2F..%2Fetc/passwd').expect(404);
    await http().get('/media/abc/short.mp3').expect(404);
  });
});
