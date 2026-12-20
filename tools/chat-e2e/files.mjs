// Фото, файлы, музыка и голосовые в чате: два браузера через настоящий сервер.
// node tools/chat-e2e/files.mjs <папка со скриншотами> <папка с файлами: sunset.jpg, tall.png, *.pdf, *.mp3>
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');

const API = process.env.API || 'http://localhost:3000';
const WEB = process.env.WEB || 'http://localhost:8080';
const shots = process.argv[2] || '/tmp/chat-shots';
const fx = process.argv[3] || '/tmp/fx';
const fxFile = (re) => join(fx, readdirSync(fx).find((n) => re.test(n)));
const stamp = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${what}`);
  if (!ok) failed++;
};
async function api(method, path, token, body) {
  const r = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}

const A = await api('POST', '/auth/register', null, { email: `fa${stamp}@t.dev`, password: 'secret123', name: 'Алина' });
const B = await api('POST', '/auth/register', null, { email: `fb${stamp}@t.dev`, password: 'secret123', name: 'Тимур' });
const inv = await api('POST', '/couple/invite', A.token);
await api('POST', '/couple/join', B.token, { code: inv.inviteCode });

// Ненастоящий микрофон Chrome: гудок вместо голоса, без окна разрешения.
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
async function open(user) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 820 }, permissions: ['microphone'] });
  await ctx.addInitScript((s) => localStorage.setItem('vdvoem.session', s), JSON.stringify({ token: user.token, me: user.user }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(WEB + '/chat');
  await sleep(2500);
  return page;
}
const pa = await open(A);
const pb = await open(B);
const shot = (p, name) => p.screenshot({ path: `${shots}/${name}.png` });
const tap = (p, name) => p.getByRole('button', { name, exact: true }).last().click();

async function attach(p, item, path) {
  await tap(p, 'Прикрепить фото, видео или файл');
  await sleep(400);
  const chooser = p.waitForEvent('filechooser');
  await tap(p, item);
  // Путь с кириллицей Playwright здесь теряет (файл не выбирается), поэтому передаём содержимое и имя.
  const name = path.split('/').pop();
  const mimeType = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf', mp3: 'audio/mpeg' }[name.split('.').pop()];
  await (await chooser).setFiles({ name, mimeType, buffer: readFileSync(path) });
}
const imagesLoaded = (p) =>
  p.evaluate(() => [...document.querySelectorAll('img')].filter((i) => i.src.includes('/chat/files/') && i.complete && i.naturalWidth > 0).length);

// Фото без подписи.
await attach(pa, 'Фото или видео', fxFile(/^sunset/));
await sleep(2500);
check((await imagesLoaded(pb)) >= 1, 'партнёр видит фото');
await shot(pa, '30-photo-sent');

// Фото с подписью из поля ввода.
await pa.getByLabel('Сообщение').last().fill('А это тебе 💜');
await attach(pa, 'Фото или видео', fxFile(/^tall/));
await sleep(2500);
check(await pb.getByText('А это тебе 💜').isVisible(), 'подпись к фото пришла');
check((await imagesLoaded(pb)) >= 2, 'второе фото загрузилось у партнёра');
check((await pa.getByLabel('Сообщение').last().inputValue()) === '', 'поле очистилось после отправки с подписью');

// Документ и музыка.
await attach(pb, 'Файл или музыка', fxFile(/\.pdf$/));
await sleep(1500);
check(await pa.locator('[aria-label*="Файл Билеты в кино.pdf"]').count() >= 1, 'партнёр видит файл с именем');
await attach(pb, 'Файл или музыка', fxFile(/\.mp3$/));
await sleep(1500);
check(await pa.locator('[aria-label="Слушать Наша песня.mp3"]').count() >= 1, 'музыка показана плеером');
await shot(pa, '30b-files-alina');
await shot(pb, '30c-files-timur');

// Голосовое.
await tap(pa, 'Записать голосовое');
await sleep(2600);
await shot(pa, '31-recording');
check(await pa.getByText(/^0:0[2-3]$/).isVisible().catch(() => false), 'во время записи идёт таймер');
await tap(pa, 'Отправить голосовое');
await sleep(2500);
const voice = pb.locator('[aria-label="Слушать голосовое"]');
check((await voice.count()) === 1, 'партнёр получил голосовое');
const msgs = await api('GET', '/messages', B.token);
const v = msgs.items.find((m) => m.attachment?.kind === 'voice');
check(!!v && v.attachment.durationMs >= 2000 && v.attachment.waveform?.length > 10, `у голосового есть длительность и волна (${v?.attachment.durationMs} мс)`);
const audio = await fetch(API + v.attachment.url);
check(audio.ok && Number(audio.headers.get('content-length')) > 1000, 'файл голосового скачивается');
await voice.click();
await sleep(1200);
check((await pb.locator('[aria-label="Пауза"]').count()) === 1, 'голосовое играет у партнёра');
await shot(pb, '32-voice-playing');
await pb.locator('[aria-label="Пауза"]').click();

// Ответ на голосовое.
const b = await pb.locator('[aria-label*="Голосовое сообщение"]').first().boundingBox();
await pb.mouse.move(b.x + b.width - 20, b.y + 10);
await pb.mouse.down();
await sleep(700);
await pb.mouse.up();
await sleep(400);
check(!(await pb.getByRole('button', { name: 'Копировать', exact: true }).isVisible().catch(() => false)), 'у голосового нет «Копировать»');
await tap(pb, 'Ответить');
await pb.getByLabel('Сообщение').last().fill('Обожаю твой голос');
await tap(pb, 'Отправить');
await sleep(1200);
check(await pa.getByText('🎤 Голосовое сообщение').isVisible(), 'цитата голосового: «🎤 Голосовое сообщение»');

// Открыть фото на весь экран.
await pb.locator('[aria-label="Фото. Открыть"]').first().click();
await sleep(800);
await shot(pb, '33-photo-viewer');
check(await pb.getByRole('button', { name: 'Сохранить или переслать' }).isVisible(), 'фото открывается на весь экран');
await tap(pb, 'Закрыть');
await sleep(300);
await shot(pa, '34-alina-chat');
await shot(pb, '35-timur-chat');

// Удалить фото у обоих: файл пропадает с сервера.
const photos = (await api('GET', '/messages', A.token)).items.filter((m) => m.attachment?.kind === 'image');
const box = await pa.locator('[aria-label="Фото. Открыть"]').first().boundingBox();
await pa.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await pa.mouse.down();
await sleep(700);
await pa.mouse.up();
await sleep(400);
await tap(pa, 'Удалить');
await sleep(200);
await tap(pa, 'Удалить');
await sleep(1200);
const after = (await api('GET', '/messages', A.token)).items;
const gone = photos.filter((p) => after.find((m) => m.id === p.id)?.deletedAt);
const statuses = await Promise.all(photos.map(async (p) => (await fetch(API + p.attachment.url)).status));
check(gone.length === 1, 'удалилось ровно одно фото');
check(statuses.filter((s) => s === 404).length === 1 && statuses.filter((s) => s === 200).length === 1, `файл удалённого фото пропал, второго остался (${statuses})`);
check((await pb.getByText('Сообщение удалено').count()) >= 1, 'у партнёра «Сообщение удалено»');

await browser.close();
console.log(failed ? `\n${failed} проверок не прошло` : '\nВсе проверки прошли');
process.exit(failed ? 1 : 0);
