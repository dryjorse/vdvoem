// Чат в двух браузерах (два партнёра) через настоящий сервер и собранное веб-приложение.
// Проверяет счётчик непрочитанных, ✓✓ и пустое состояние, сохраняет скриншоты.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');

const API = process.env.API || 'http://localhost:3000';
const WEB = process.env.WEB || 'http://localhost:8080';
const shots = process.argv[2] || '/tmp/chat-shots';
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

const A = await api('POST', '/auth/register', null, { email: `a${stamp}@t.dev`, password: 'secret123', name: 'Алина' });
const B = await api('POST', '/auth/register', null, { email: `b${stamp}@t.dev`, password: 'secret123', name: 'Тимур' });
const inv = await api('POST', '/couple/invite', A.token);
await api('POST', '/couple/join', B.token, { code: inv.inviteCode });

const browser = await chromium.launch();
async function open(user, path) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 820 } });
  await ctx.addInitScript((s) => localStorage.setItem('vdvoem.session', s), JSON.stringify({ token: user.token, me: user.user }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(WEB + path);
  await sleep(2500);
  return page;
}
const shot = (p, name) => p.screenshot({ path: `${shots}/${name}.png` });
/** Число на бейдже вкладки «Чат» (0, если бейджа нет). */
const tabBadge = (p) =>
  p.evaluate(() => {
    const tab = [...document.querySelectorAll('[role="tab"],[aria-label="Чат"]')].find((e) => e.getAttribute('aria-label') === 'Чат');
    const m = tab?.innerText.match(/\d+/);
    return m ? Number(m[0]) : 0;
  });
const unread = async (u) => (await api('GET', '/messages/unread', u.token)).count;
async function type(p, text) {
  const box = p.getByLabel('Сообщение').last();
  await box.fill(text);
  await p.getByRole('button', { name: 'Отправить' }).last().click();
  await sleep(400);
}

const pa = await open(A, '/home');
const pb = await open(B, '/chat');
await shot(pb, '01-empty-chat');
const emptyBox = await pb.getByText('Здесь начнётся ваша переписка').boundingBox();
const moodBox = await pb.getByText('Напишите что-нибудь тёплое').boundingBox();
check(emptyBox && moodBox && emptyBox.y < moodBox.y, 'пустой чат не перевёрнут (заголовок выше подсказки)');

await type(pb, 'Привет! Ты дома?');
await type(pb, 'Купить что-нибудь к ужину?');
await type(pb, 'Я на кассе 🛒');
await sleep(800);
await shot(pa, '02-home-with-unread');
check((await tabBadge(pa)) === 3, `бейдж вкладки «Чат» у Алины = 3 (было ${await tabBadge(pa)})`);
check(await pa.getByText('3 новых').isVisible().catch(() => false), 'на главной «3 новых»');

await pa.getByRole('tab', { name: 'Чат' }).or(pa.getByLabel('Чат')).first().click();
await sleep(1500);
await shot(pa, '03-alina-opens-chat');
check((await unread(A)) === 0, 'сервер: у Алины 0 непрочитанных после открытия чата');
await shot(pb, '04-timur-sees-read');
check((await pb.locator('[aria-label*=", прочитано"]').count()) === 3, 'у Тимура на всех трёх сообщениях ✓✓');

await pa.getByLabel('Главная').first().click();
await sleep(1000);
check((await tabBadge(pa)) === 0, 'после ухода с чата бейджа нет');
check(!(await pa.getByText('3 новых').isVisible().catch(() => false)), 'на главной больше нет «3 новых»');
await shot(pa, '05-home-after-read');

// Сообщение приходит, пока чат открыт: счётчик не должен появиться.
await pa.getByLabel('Чат').first().click();
await sleep(800);
await type(pb, 'Всё, еду домой');
await sleep(1200);
check((await unread(A)) === 0, 'сообщение при открытом чате сразу прочитано');
await type(pa, 'Жду ❤️');
await sleep(800);
await shot(pa, '06-chat-conversation');
await shot(pb, '07-timur-conversation');

// Второе устройство Алины: бейдж гаснет и там, хотя читала она на первом.
const pa2 = await open(A, '/home');
await pa.getByLabel('Главная').first().click();
await sleep(500);
await type(pb, 'Через 10 минут буду');
await sleep(1000);
check((await tabBadge(pa2)) === 1, 'второе устройство Алины: бейдж 1');
check((await tabBadge(pa)) === 1, 'первое устройство Алины (на главной): бейдж 1');
await pa.getByLabel('Чат').first().click();
await sleep(1500);
check((await tabBadge(pa2)) === 0, 'второе устройство Алины: бейдж погас после прочтения на первом');

// ---- Ответ, редактирование, удаление ----
async function longPress(p, text) {
  const el = p.locator(`[aria-label*="${text}"]`).last();
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await sleep(700);
  await p.mouse.up();
  await sleep(400);
}
const tap = (p, name) => p.getByRole('button', { name, exact: true }).last().click();

await pa2.close();
await longPress(pa, 'Я на кассе');
await shot(pa, '08-menu');
check(await pa.getByRole('button', { name: 'Ответить', exact: true }).isVisible(), 'долгое нажатие открывает меню');
check(!(await pa.getByRole('button', { name: 'Изменить', exact: true }).isVisible().catch(() => false)), 'чужое сообщение нельзя изменить');
await tap(pa, 'Ответить');
await sleep(300);
await pa.getByLabel('Сообщение').last().fill('Возьми сыр 🧀');
await shot(pa, '09-reply-banner');
await tap(pa, 'Отправить');
await sleep(1000);
const replyLabel = await pb.locator('[aria-label*="Ответ на сообщение: Я на кассе"]').count();
check(replyLabel === 1, 'партнёр видит ответ с цитатой');

await longPress(pb, 'Через 10 минут буду');
await tap(pb, 'Изменить');
await sleep(300);
check((await pb.getByLabel('Сообщение').last().inputValue()) === 'Через 10 минут буду', 'при редактировании поле заполнено текстом');
await pb.getByLabel('Сообщение').last().fill('Через 15 минут буду');
await shot(pb, '10-edit-banner');
await tap(pb, 'Сохранить');
await sleep(1000);
check((await pa.locator('[aria-label*="Через 15 минут буду"][aria-label*="изменено"]').count()) === 1, 'партнёр видит изменённый текст с пометкой');

await longPress(pb, 'Всё, еду домой');
await tap(pb, 'Удалить');
await sleep(300);
await shot(pb, '11-delete-confirm');
await tap(pb, 'Удалить');
await sleep(1000);
check((await pa.getByText('Сообщение удалено').count()) >= 1, 'у партнёра «Сообщение удалено»');
check((await pa.getByText('Всё, еду домой').count()) === 0, 'удалённый текст пропал у партнёра');

await pa.locator('[aria-label*="Ответ на сообщение: Я на кассе"]').click();
await sleep(400);
await shot(pa, '12-alina-final');
await shot(pb, '13-timur-final');

// После перезагрузки всё на месте (с сервера, а не из памяти).
await pa.reload();
await sleep(2500);
check((await pa.locator('[aria-label*="Ответ на сообщение: Я на кассе"]').count()) === 1, 'после перезагрузки цитата на месте');
check((await pa.getByText('Сообщение удалено').count()) >= 1, 'после перезагрузки удалённое на месте');

await browser.close();
console.log(failed ? `\n${failed} проверок не прошло` : '\nВсе проверки прошли');
process.exit(failed ? 1 : 0);
