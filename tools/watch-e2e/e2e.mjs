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
// BAD=1 — плохая сеть (прокси с разбросом и зависаниями): ждём дольше после действий и допускаем больший разрыв.
const BAD = process.env.BAD === '1';
const settle = (ms) => sleep(BAD ? ms * 2.5 : ms);
const GAP = BAD ? 1.0 : 0.6;
const SKIP = Number(process.env.SKIP || 10); // шаг кнопок перемотки плеера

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
    ([s, skew, seekBuf, web, loadMs]) => {
      try { localStorage.setItem('vdvoem.session', s); } catch {}
      globalThis.__VDVOEM_YT_API__ = web + '/media/fake-yt.js';
      globalThis.__clip = web + '/media/clip.mp4';
      globalThis.__seekBufferMs = seekBuf;
      globalThis.__loadMs = loadMs;
      globalThis.__VDVOEM_SYNC_LOG__ = [];
      // Часы этого телефона идут неправильно — приложение должно это учесть.
      if (skew) {
        const real = Date.now.bind(Date);
        Date.now = () => real() + skew;
      }
    },
    [JSON.stringify({ token: user.token, me: user.user }), skewMs, Number(process.env.SEEKBUF || 800), WEB, Number(process.env.LOADMS || 600)],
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
// DEBUG=1: печатаем каждое состояние, которое рассылает сервер (напрямую, мимо прокси).
if (process.env.DEBUG === '1') {
  const spy = io(process.env.SERVER || 'http://localhost:3002', { auth: { token: A.token }, transports: ['websocket'] });
  const t0 = Date.now();
  spy.on('watch:state', (w) => console.log(`  [сервер +${((Date.now() - t0) / 1000).toFixed(1)}с] rev ${w?.rev} ${w?.playing ? '▶' : '⏸'} pos ${w?.position?.toFixed(2)}`));
}

async function video(page) {
  for (const f of page.frames()) {
    const v = await f
      .evaluate(() => {
        const v = document.querySelector('video');
        return v ? { t: v.currentTime, paused: v.paused, muted: v.muted, yt: window.__yt ?? null } : null;
      })
      .catch(() => null);
    if (v) return v;
  }
  return null;
}
const both = async () => [await video(pa), await video(pb)];
const fmt = ([a, b]) => (a && b ? `A ${a.t.toFixed(2)}${a.paused ? '⏸' : '▶'}  B ${b.t.toFixed(2)}${b.paused ? '⏸' : '▶'}  gap ${Math.abs(a.t - b.t).toFixed(2)}` : `A ${JSON.stringify(a)} B ${JSON.stringify(b)}`);
const results = [];
/** Кнопки плеера спрятаны, пока не коснёшься видео (как в YouTube): показываем и нажимаем. */
async function press(page, name) {
  const btn = page.getByRole('button', { name, exact: true });
  try {
    await btn.click({ timeout: 700 });
  } catch {
    await page.getByRole('button', { name: 'Показать или скрыть управление' }).click();
    await sleep(400);
    await btn.click({ timeout: 3000 });
  }
}
/** Журнал решений синхронизатора Тимура (DEBUG=1), чтобы понять провал. */
async function dumpSync(page, name) {
  if (process.env.DEBUG !== '1') return;
  const log = await page.evaluate(() => globalThis.__VDVOEM_SYNC_LOG__ ?? []).catch(() => []);
  for (const e of log.slice(-12)) console.log(`    ${name} ${new Date(e.at).toISOString().slice(17, 23)} rev ${e.rev} off ${e.offset} local ${e.local} want ${e.want} ${e.acts.map((a) => a.type + (a.to !== undefined ? ' ' + a.to.toFixed(2) : a.rate ? ' ' + a.rate : '')).join(', ')}`);
}
async function check(name, ok, info) {
  results.push({ name, ok });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} — ${info}`);
  if (!ok) {
    await dumpSync(pa, 'A');
    await dumpSync(pb, 'B');
  }
}
/** Ждём, пока оба заиграют (подгрузка после перемотки на плохой сети), не дольше ms. */
async function bothPlaying(ms) {
  let v = await both();
  for (let waited = 0; waited < ms && !(v[0] && v[1] && !v[0].paused && !v[1].paused); waited += 250) {
    await sleep(250);
    v = await both();
  }
  return v;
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

if (provider === 'other') { const early = pa.frames().filter((f) => f.url().includes('site.html')).length; await check('сайт без управления не грузится до конца интро', early === 0, 'фреймов: ' + early); }
await sleep(4500); // интро
// Старт = подгрузка YouTube (LOADMS). Ждём, пока заиграют оба, но не дольше 2 × LOADMS + 1 с.
let s0 = await both();
for (let i = 0; i < 20 && !(s0[0] && s0[1] && !s0[0].paused && !s0[1].paused); i++) {
  await sleep((2 * Number(process.env.LOADMS || 600) + 1000) / 20);
  s0 = await both();
}
console.log('после интро:', fmt(s0));
await pa.screenshot({ path: `${shots}/${provider}-a-playing.png` });
if (provider === 'other') {
  // Сайт без API: проверяем только, что встраивание появилось после интро у обоих.
  const fa = pa.frames().map((f) => f.url()).filter((u) => u.includes('site.html'));
  const fb = pb.frames().map((f) => f.url()).filter((u) => u.includes('site.html'));
  await check('сайт без управления встраивается у обоих после интро', fa.length === 1 && fb.length === 1, `${fa} / ${fb}`);
} else {
  await check('после интро оба играют', s0[0] && s0[1] && !s0[0].paused && !s0[1].paused, fmt(s0));
  if (provider === 'youtube') await check('и со звуком (предзагрузка без звука закончилась)', s0[0] && s0[1] && !s0[0].muted && !s0[1].muted, `muted A=${s0[0]?.muted} B=${s0[1]?.muted}`);
  const gap1 = await watchFor(10_000);
  const y1 = await both();
  await check(`10 с совместного просмотра: расхождение < ${GAP} с`, gap1 < GAP, `макс ${gap1.toFixed(2)} с, ${fmt(y1)}`);
  if (provider === 'youtube' && y1[0] && y1[1]) await check('без лишних перемоток', (y1[0].yt?.seeks ?? 0) + (y1[1].yt?.seeks ?? 0) <= 2, `seeks A=${y1[0].yt?.seeks} B=${y1[1].yt?.seeks}`);

  // Пауза у Алины → пауза у Тимура.
  await press(pa, 'Пауза для обоих');
  await settle(1200);
  const p1 = await both();
  await check('пауза Алины ставит паузу у Тимура', p1[0].paused && p1[1].paused && Math.abs(p1[0].t - p1[1].t) < GAP, fmt(p1));
  await sleep(2500);
  const p2 = await both();
  await check('пауза держится (ничего не запускается обратно)', p2[0].paused && p2[1].paused && Math.abs(p2[0].t - p1[0].t) < 0.05, fmt(p2));

  // Play у Тимура.
  await press(pb, 'Продолжить для обоих');
  await settle(1500);
  const p3 = await both();
  await check('play Тимура запускает у обоих', !p3[0].paused && !p3[1].paused, fmt(p3));

  // +10 у Тимура.
  const before = p3[0].t;
  await press(pb, `Вперёд на ${SKIP} секунд`);
  await settle(2500);
  const p4 = await bothPlaying(BAD ? 8000 : 0);
  await check(`перемотка +${SKIP} у обоих`, p4[0].t > before + SKIP && Math.abs(p4[0].t - p4[1].t) < GAP + 0.2, fmt(p4));

  if (provider === 'youtube') {
    // Касание по самому видео: до плеера YouTube оно доходить не должно (иначе своя пауза только у себя).
    const t0 = await both();
    // Касание по видео: управление показывается, плееру YouTube касание не достаётся.
    const box = await pb.getByRole('button', { name: 'Показать или скрыть управление' }).boundingBox();
    await pb.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await settle(2000);
    const p5 = await both();
    await check('касание по видео не доходит до плеера YouTube', (p5[1].yt?.taps ?? 0) === 0, `taps=${p5[1].yt?.taps}`);
    await check('после касания оба в одном состоянии', p5[0].paused === p5[1].paused && Math.abs(p5[0].t - p5[1].t) < GAP + 0.2, fmt(p5));
    // Если касание поставило общую паузу (оверлей плеера) — снимаем её.
    // Если касание всё же поставило паузу (так быть не должно) — продолжаем, чтобы проверить дальше.
    if (p5[0].paused && !t0[0].paused) {
      await press(pa, 'Продолжить для обоих');
      await sleep(2500);
    }
  }

  // Перезагрузка страницы Тимура посреди фильма (позднее подключение / переподключение).
  await pb.reload();
  await pb.goto(WEB + '/player');
  await sleep(9000); // с учётом медленной подгрузки после перемотки
  const p6 = await bothPlaying(BAD ? 8000 : 0);
  await check('после перезагрузки Тимур догоняет', p6[1] && !p6[1].paused && Math.abs(p6[0].t - p6[1].t) < GAP, fmt(p6));
  if (provider === 'youtube') await check('после перезагрузки стартует сразу с нужной секунды (не с нуля и без серии перемоток)', (p6[1].yt?.seeks ?? 0) <= 1 && (p6[1].yt?.loads ?? 0) <= 2, JSON.stringify(p6[1].yt));

  await sleep(10000); // ленивая поправка YouTube срабатывает через 8 с устойчивого расхождения
  const gap2 = await watchFor(8000);
  const p7 = await both();
  await check(`после всего расхождение < ${GAP} с`, gap2 < GAP + (BAD ? 0.3 : 0), `макс ${gap2.toFixed(2)} с, ${fmt(p7)}`);
  if (provider === 'youtube') console.log('команды плееру', JSON.stringify(p7.map((x) => x.yt)));
}
await pb.screenshot({ path: `${shots}/${provider}-b.png` });
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`${provider}: ${results.length - failed}/${results.length} проверок прошло`);
process.exit(failed ? 1 : 0);
