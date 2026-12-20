// Чат совместного просмотра в двух браузерах: отдельный от основного и пропадает с концом сеанса.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const { io } = require('socket.io-client');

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

const A = await api('POST', '/auth/register', null, { email: `wa${stamp}@t.dev`, password: 'secret123', name: 'Алина' });
const B = await api('POST', '/auth/register', null, { email: `wb${stamp}@t.dev`, password: 'secret123', name: 'Тимур' });
const inv = await api('POST', '/couple/invite', A.token);
await api('POST', '/couple/join', B.token, { code: inv.inviteCode });
// В основном чате уже есть переписка — её не должно быть в плеере.
const sa = io(API, { auth: { token: A.token }, transports: ['websocket'] });
await new Promise((r) => sa.on('connect', r));
await sa.emitWithAck('chat:send', { clientId: 'main-1', text: 'Это из основного чата' });

await api('POST', '/watch', A.token, { url: `${WEB}/media/clip.mp4`, title: 'Тест' });
const sb = io(API, { auth: { token: B.token }, transports: ['websocket'] });
await new Promise((r) => sb.on('connect', r));
sb.emit('watch:ready', true);
await sleep(500);

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
async function open(user) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 820 } });
  await ctx.addInitScript((s) => localStorage.setItem('vdvoem.session', s), JSON.stringify({ token: user.token, me: user.user }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(WEB + '/player');
  await sleep(6000); // занавес
  return page;
}
const pa = await open(A);
const pb = await open(B);
check((await pa.getByText('Это из основного чата').count()) === 0, 'в плеере нет сообщений основного чата');
check(await pa.getByText(/Чат этого просмотра/).isVisible(), 'пустой чат просмотра с подсказкой');
await pa.screenshot({ path: `${shots}/20-watch-empty.png` });

async function type(p, text) {
  await p.getByLabel('Сообщение').last().fill(text);
  await p.getByRole('button', { name: 'Отправить' }).last().click();
  await sleep(700);
}
await type(pa, 'Смотри, какая сцена 😍');
await type(pb, 'Ахах, класс');
check(await pb.getByText('Смотри, какая сцена 😍').isVisible(), 'партнёр видит сообщение в плеере');
check(await pa.getByText('Ахах, класс').isVisible(), 'ответ партнёра виден в плеере');
await pa.screenshot({ path: `${shots}/21-watch-chat-a.png` });
await pb.screenshot({ path: `${shots}/22-watch-chat-b.png` });

const main = await api('GET', '/messages', B.token);
check(main.items.length === 1, `основной чат не изменился (${main.items.length} сообщ.)`);
check((await api('GET', '/messages/unread', B.token)).count === 1, 'счётчик основного чата не вырос');

// Перезагрузка плеера: история этого сеанса на месте.
await pb.reload();
await sleep(3000);
check(await pb.getByText('Смотри, какая сцена 😍').isVisible(), 'после перезагрузки история сеанса на месте');

// Новый сеанс — чистый чат.
await api('POST', '/watch', B.token, { url: `${WEB}/media/clip.mp4`, title: 'Второй' });
sa.emit('watch:ready', true);
await sleep(7000);
check((await pa.getByText('Смотри, какая сцена 😍').count()) === 0, 'новый просмотр начинается с пустого чата');
await pa.screenshot({ path: `${shots}/23-watch-new-session.png` });

sa.disconnect();
sb.disconnect();
await browser.close();
console.log(failed ? `\n${failed} проверок не прошло` : '\nВсе проверки прошли');
process.exit(failed ? 1 : 0);
