import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { AuthResponse, ChatAttachment, CoupleDto, MessageDto } from '@vdvoem/shared';

/**
 * Тот же путь, но файлы в S3-совместимом хранилище. Запускается, только если задан
 * S3_TEST_ENDPOINT (например, локальный s3rver или MinIO с бакетом chat).
 */
const endpoint = process.env.S3_TEST_ENDPOINT;
if (endpoint) {
  process.env.S3_BUCKET = 'chat';
  process.env.S3_ENDPOINT = endpoint;
  process.env.S3_ACCESS_KEY_ID = process.env.S3_TEST_KEY || 'S3RVER';
  process.env.S3_SECRET_ACCESS_KEY = process.env.S3_TEST_SECRET || 'S3RVER';
  process.env.S3_REGION = 'us-east-1';
  process.env.S3_FORCE_PATH_STYLE = 'true';
}
const { AppModule } = await import('../src/app.module.js');

describe.skipIf(!endpoint)('Файлы чата в S3', () => {
  let app: INestApplication;
  const stamp = Date.now();
  const http = () => request(app.getHttpServer());
  const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  it('загружает в бакет, отдаёт по временной ссылке и удаляет вместе с сообщением', async () => {
    const reg = async (login: string) =>
      (await http().post('/auth/register').send({ email: `${login}.s3${stamp}@test.dev`, password: 'secret123', name: login }).expect(201))
        .body as AuthResponse;
    const a = await reg('a');
    const b = await reg('b');
    const inv = (await http().post('/couple/invite').set(auth(a)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(b)).send({ code: inv.inviteCode }).expect(200);

    const body = Buffer.from('ID3 fake mp3 body');
    const f = (await http().post('/chat/files').set(auth(a)).field('kind', 'audio').attach('file', body, { filename: 'Песня.mp3', contentType: 'audio/mpeg' }).expect(201))
      .body as ChatAttachment;
    const m = (await http().post('/messages').set(auth(a)).send({ clientId: 's3-1', attachmentId: f.id }).expect(201)).body as MessageDto;

    const redirect = await http().get(f.url).expect(302);
    const signed = redirect.headers.location as string;
    expect(signed).toContain(endpoint);
    expect(signed).toContain('X-Amz-Signature');
    const got = await fetch(signed);
    expect(got.status).toBe(200);
    expect(Buffer.from(await got.arrayBuffer()).toString()).toBe(body.toString());

    await http().delete(`/messages/${m.id}`).set(auth(a)).expect(200);
    await http().get(f.url).expect(404);
    expect((await fetch(signed)).status).toBe(404);

    // HTML из бакета отдаётся только скачиванием, а не страницей.
    const html = (await http().post('/chat/files').set(auth(a)).field('kind', 'file').attach('file', Buffer.from('<script>1</script>'), { filename: 'x.html', contentType: 'text/html' }).expect(201))
      .body as ChatAttachment;
    const hs = await fetch((await http().get(html.url).expect(302)).headers.location as string);
    expect(hs.headers.get('content-type')).toBe('application/octet-stream');
    expect(hs.headers.get('content-disposition')).toMatch(/^attachment/);
  });
});
