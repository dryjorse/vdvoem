// Два браузера (два партнёра) смотрят одно видео через настоящий сервер и собранное веб-приложение.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');
const { io } = require('socket.io-client');

const API = process.env.API || 'http://localhost:3000';
const WEB = process.env.WEB || 'http://localhost:8080';
const provider = process.argv[2] || 'youtube';
const shots = process.argv[3] || '/tmp';
const stamp = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
async function open(user, skewMs) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.addInitScript(
    ([s, skew, seekBuf, web]) => {
      try { localStorage.setItem('vdvoem.session', s); } catch {}
      globalThis.__VDVOEM_YT_API__ = web + '/media/fake-yt.js';
      globalThis.__clip = web + '/media/clip.mp4';
      globalThis.__seekBufferMs = seekBuf;
      // Часы этого телефона идут неправильно — приложение должно это учесть.
      if (skew) {
        const real = Date.now.bind(Date);
        Date.now = () => real() + skew;
      }
    },
    [JSON.stringify({ token: user.token, me: user.user }), skewMs, Number(process.env.SEEKBUF || 800), WEB],
  );
  // Настоящий YouTube из песочницы недоступен: подставляем его API поверх <video>.
  await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ path: new URL('./media/fake-yt.js', import.meta.url).pathname, contentType: 'application/javascript' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 200)));
  await page.goto(WEB + '/watch');
  return page;
}
const pa = await open(A, 0);
const pb = await open(B, 6000);
await sleep(2500);

const url = provider === 'youtube' ? 'https://youtu.be/dQw4w9WgXcQ' : provider === 'file' ? `${WEB}/media/clip.mp4` : `${WEB}/media/site.html?film=1`;
await api('POST', '/watch', A.token, { url, title: 'Тест' });
const sb = io(API, { auth: { token: B.token }, transports: ['websocket'] });
await new Promise((r) => sb.on('connect', r));
await sleep(500);
sb.emit('watch:ready', true);
await sleep(1500);
sb.disconnect();

async function video(page) {
  for (const f of page.frames()) {
    const v = await f
      .evaluate(() => {
        const v = document.querySelector('video');
        return v ? { t: v.currentTime, paused: v.paused, yt: window.__yt ?? null } : null;
      })
      .catch(() => null);
    if (v) return v;
  }
  return null;
}
const both = async () => [await video(pa), await video(pb)];
const fmt = ([a, b]) => (a && b ? `A ${a.t.toFixed(2)}${a.paused ? '⏸' : '▶'}  B ${b.t.toFixed(2)}${b.paused ? '⏸' : '▶'}  gap ${Math.abs(a.t - b.t).toFixed(2)}` : `A ${JSON.stringify(a)} B ${JSON.stringify(b)}`);
const results = [];
function check(name, ok, info) {
  results.push({ name, ok });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${info}`);
}
async function watchFor(ms, label) {
  let maxGap = 0;
  for (let i = 0; i < ms / 250; i++) {
    const [a, b] = await both();
    if (a && b && !a.paused && !b.paused) maxGap = Math.max(maxGap, Math.abs(a.t - b.t));
    await sleep(250);
  }
  return maxGap;
}

if (provider === 'other') { const early = pa.frames().filter((f) => f.url().includes('site.html')).length; check('сайт без управления не грузится до конца интро', early === 0, 'фреймов: ' + early); }
await sleep(4500); // интро
const s0 = await both();
console.log('после интро:', fmt(s0));
await pa.screenshot({ path: `${shots}/${provider}-a-playing.png` });
if (provider === 'other') {
  // Сайт без API: проверяем только, что встраивание появилось после интро у обоих.
  const fa = pa.frames().map((f) => f.url()).filter((u) => u.includes('site.html'));
  const fb = pb.frames().map((f) => f.url()).filter((u) => u.includes('site.html'));
  check('сайт без управления встраивается у обоих после интро', fa.length === 1 && fb.length === 1, `${fa} / ${fb}`);
} else {
  check('после интро оба играют', s0[0] && s0[1] && !s0[0].paused && !s0[1].paused, fmt(s0));
  const gap1 = await watchFor(10_000);
  const y1 = await both();
  check('10 с совместного просмотра: расхождение < 0,6 с', gap1 < 0.6, `макс ${gap1.toFixed(2)} с, ${fmt(y1)}`);
  if (provider === 'youtube' && y1[0] && y1[1]) check('без лишних перемоток', (y1[0].yt?.seeks ?? 0) + (y1[1].yt?.seeks ?? 0) <= 2, `seeks A=${y1[0].yt?.seeks} B=${y1[1].yt?.seeks}`);

  // Пауза у Алины → пауза у Тимура.
  await pa.getByRole('button', { name: 'Пауза', exact: true }).click();
  await sleep(1200);
  const p1 = await both();
  check('пауза Алины ставит паузу у Тимура', p1[0].paused && p1[1].paused && Math.abs(p1[0].t - p1[1].t) < 0.6, fmt(p1));
  await sleep(2500);
  const p2 = await both();
  check('пауза держится (ничего не запускается обратно)', p2[0].paused && p2[1].paused && Math.abs(p2[0].t - p1[0].t) < 0.05, fmt(p2));

  // Play у Тимура.
  await pb.getByRole('button', { name: 'Играть', exact: true }).click();
  await sleep(1500);
  const p3 = await both();
  check('play Тимура запускает у обоих', !p3[0].paused && !p3[1].paused, fmt(p3));

  // +10 у Тимура.
  const before = p3[0].t;
  await pb.getByRole('button', { name: 'Вперёд на 10 секунд' }).click();
  await sleep(2500);
  const p4 = await both();
  check('перемотка +10 у обоих', p4[0].t > before + 10 && Math.abs(p4[0].t - p4[1].t) < 0.8, fmt(p4));

  if (provider === 'youtube') {
    // Касание по самому видео — общая пауза.
    {
    await pb.mouse.click(210, 180); // касание по самому видео
    await sleep(1200);
    const p5 = await both();
    check('касание по видео ставит общую паузу', p5[0].paused && p5[1].paused, fmt(p5));
    await sleep(2000);
    const p5b = await both();
    check('и пауза после касания держится у обоих', p5b[0].paused && p5b[1].paused, fmt(p5b));
    await pa.mouse.click(210, 180);
    await sleep(1500);
    }
  }

  // Перезагрузка страницы Тимура посреди фильма (позднее подключение / переподключение).
  await pb.reload();
  await pb.goto(WEB + '/player');
  await sleep(9000); // с учётом медленной подгрузки после перемотки
  const p6 = await both();
  check('после перезагрузки Тимур догоняет', p6[1] && !p6[1].paused && Math.abs(p6[0].t - p6[1].t) < 1, fmt(p6));

  await sleep(10000); // ленивая поправка YouTube срабатывает через 8 с устойчивого расхождения
  const gap2 = await watchFor(8000);
  const p7 = await both();
  check('после всего расхождение < 0,6 с', gap2 < 0.6, `макс ${gap2.toFixed(2)} с, ${fmt(p7)}`);
  if (provider === 'youtube') console.log('команды плееру', JSON.stringify(p7.map((x) => x.yt)));
}
await pb.screenshot({ path: `${shots}/${provider}-b.png` });
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${provider}: ${results.length - failed}/${results.length} проверок прошло`);
process.exit(failed ? 1 : 0);
