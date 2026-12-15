import { INVITE_ALPHABET, INVITE_CODE_LENGTH } from '@vdvoem/shared';

/** Код приглашения из ссылки, приведённый к виду, который принимает сервер. */
export function normalizeInviteCode(raw: string | undefined): string | null {
  const code = (raw ?? '').trim().toUpperCase();
  if (code.length !== INVITE_CODE_LENGTH) return null;
  for (const ch of code) if (!INVITE_ALPHABET.includes(ch)) return null;
  return code;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface InvitePageOptions {
  /** Код или null, если ссылка битая. */
  code: string | null;
  /** Полный адрес этой страницы. */
  pageUrl: string;
  /** Куда ведёт кнопка «Скачать», или null, если скачать негде. */
  downloadUrl: string | null;
  androidPackage: string;
  /** Схема приложения, например vdvoem. */
  scheme: string;
}

/**
 * Страница, которую видит человек, если ссылка открылась в браузере:
 * приложения нет, или Android ещё не подтвердил App Links. Кнопка пробует
 * открыть приложение, а ниже есть установка и код для ручного ввода.
 */
export function renderInvitePage(o: InvitePageOptions): string {
  const code = o.code;
  const path = code ? `j/${code}` : '';
  const schemeUrl = `${o.scheme}://${path}`;
  // Chrome на Android: если приложения нет, intent сам откроет fallback.
  const fallback = `${o.pageUrl}${o.pageUrl.includes('?') ? '&' : '?'}noapp=1`;
  const intentUrl =
    `intent://${path}#Intent;scheme=${o.scheme};package=${o.androidPackage};` +
    `S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
  const title = 'Вас приглашают во «Вдвоём»';
  const description = code
    ? `Откройте ссылку на телефоне или введите код ${code} в приложении, чтобы стать парой.`
    : 'Приложение для пар: дни вместе, статусы, чат, совместный просмотр и игры.';

  const codeBlock = code
    ? `<div class="code" aria-label="Код приглашения">${code
        .split('')
        .map((c) => `<span>${esc(c)}</span>`)
        .join('')}</div>
      <button class="link" id="copy" type="button">Скопировать код</button>`
    : `<p class="muted">В ссылке нет кода приглашения. Попросите партнёра прислать её ещё раз.</p>`;

  const download = o.downloadUrl
    ? `<a class="btn secondary" href="${esc(o.downloadUrl)}" id="download">Скачать приложение для Android</a>`
    : `<p class="muted">Попросите партнёра прислать файл приложения (APK).</p>`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(o.pageUrl)}">
<meta name="theme-color" content="#FFF6F0">
<meta name="robots" content="noindex">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:#FFF6F0;color:#3A1D3F;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center}
  main{width:100%;max-width:440px;padding:40px 24px 32px}
  .logo{font-weight:800;font-size:22px;letter-spacing:.5px;color:#D63A62}
  h1{font-size:28px;line-height:1.2;margin:28px 0 8px}
  p{margin:0 0 12px}
  .muted{color:#8A6A88;font-size:15px}
  .card{background:#fff;border-radius:24px;padding:22px;margin-top:22px;box-shadow:0 8px 30px rgba(168,36,110,.08)}
  .code{display:flex;gap:8px;justify-content:center;margin:6px 0 10px}
  .code span{width:44px;height:54px;border-radius:14px;background:linear-gradient(135deg,#FFE7DC,#FCE0EC);display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:800}
  .btn{display:block;width:100%;min-height:56px;padding:16px;border:0;border-radius:18px;font-family:inherit;font-weight:700;font-size:17px;line-height:1.4;text-align:center;text-decoration:none;cursor:pointer}
  .primary{background:linear-gradient(135deg,#D63A62,#A8246E);color:#fff;margin-top:24px}
  .secondary{background:#fff;color:#A8246E;border:1.5px solid #F2D3DC}
  .link{display:block;margin:0 auto;background:none;border:0;color:#A8246E;font-family:inherit;font-weight:700;font-size:15px;cursor:pointer;padding:8px}
  ol{padding-left:20px;margin:12px 0 0;color:#5B3D5E;font-size:15px}
  li{margin-bottom:6px}
  .hint{display:none;color:#D63A62;font-weight:700;font-size:15px;margin-top:12px}
  .noapp .hint{display:block}
  h2{font-size:18px;margin:0 0 6px}
</style>
</head>
<body>
<main>
  <div class="logo">Вдвоём</div>
  <h1>${esc(title)}</h1>
  <p class="muted">Ваш партнёр хочет создать с вами общее пространство: дни вместе, статусы, чат, совместный просмотр и игры.</p>
  ${code ? `<a class="btn primary" id="open" href="${esc(schemeUrl)}">Открыть в приложении</a>` : ''}
  <p class="hint" id="hint">Похоже, приложение ещё не установлено. Установите его по шагам ниже.</p>
  <div class="card">
    <h2>Нет приложения?</h2>
    ${download}
    <ol>
      <li>Установите «Вдвоём» и войдите по почте.</li>
      <li>Вернитесь к этой ссылке и нажмите «Открыть в приложении»${code ? ', или введите код ниже на экране «У меня есть код»' : ''}.</li>
    </ol>
  </div>
  ${code ? `<div class="card"><h2>Код приглашения</h2>${codeBlock}</div>` : `<div class="card">${codeBlock}</div>`}
</main>
<script>
(function(){
  var ua = navigator.userAgent || '';
  var android = /Android/i.test(ua);
  var open = document.getElementById('open');
  if (/[?&]noapp=1/.test(location.search)) document.body.className = 'noapp';
  if (open) {
    if (android) open.href = ${JSON.stringify(intentUrl)};
    open.addEventListener('click', function(){
      if (android) return;
      // Схема без приложения ничего не делает: через пару секунд подскажем установку.
      var t = setTimeout(function(){ if (!document.hidden) document.body.className = 'noapp'; }, 1600);
      document.addEventListener('visibilitychange', function(){ if (document.hidden) clearTimeout(t); });
    });
  }
  var copy = document.getElementById('copy');
  if (copy) copy.addEventListener('click', function(){
    var code = ${JSON.stringify(code ?? '')};
    var done = function(){ copy.textContent = 'Код скопирован'; };
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, function(){});
  });
})();
</script>
</body>
</html>`;
}
