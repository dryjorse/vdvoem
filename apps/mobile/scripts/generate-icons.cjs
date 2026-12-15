const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
// Генерация иконок «Вдвоём» из SVG (Playwright + Chromium).
// Запуск: node scripts/generate-icons.cjs <путь к Unbounded ExtraBold .ttf>
// Пишет PNG в assets/images и assets/brand/logo.png (logo обрезать по содержимому).
// Монохромную иконку после генерации нужно перевести в белый с альфой по яркости.
const OUT = path.join(__dirname, '..', 'assets');
const INK = '#3A1D3F';
const fontB64 = fs.readFileSync(process.argv[2]).toString('base64');
const egg = 'M0,-170 C98,-170 152,-82 152,22 C152,118 86,172 0,172 C-86,172 -152,118 -152,22 C-152,-82 -98,-170 0,-170 Z';
const heart = 'M0,38 C-10,30 -62,-2 -62,-34 C-62,-56 -46,-70 -28,-70 C-14,-70 -5,-62 0,-52 C5,-62 14,-70 28,-70 C46,-70 62,-56 62,-34 C62,-2 10,30 0,38 Z';
// mono: everything white, lines black (converted to transparency later)
function mark(mono) {
  const fillL = mono ? '#fff' : 'url(#peach)';
  const fillR = mono ? '#fff' : 'url(#pink)';
  const ink = mono ? '#000' : INK;
  const blush = mono ? 'none' : '#FF6F8E';
  const shine = mono ? 'none' : 'rgba(255,255,255,.55)';
  const head = (fill, face) => `
    <path d="${egg}" fill="${fill}" stroke="${ink}" stroke-width="20" stroke-linejoin="round"/>
    <ellipse cx="-62" cy="-100" rx="38" ry="20" transform="rotate(-28 -62 -100)" fill="${shine}"/>
    <ellipse cx="-78" cy="56" rx="26" ry="15" fill="${blush}" opacity=".55"/>
    <ellipse cx="78" cy="56" rx="26" ry="15" fill="${blush}" opacity=".55"/>
    ${face}`;
  const leftFace = `
    <path d="M-62,10 q20,-24 40,0" fill="none" stroke="${ink}" stroke-width="17" stroke-linecap="round"/>
    <path d="M22,10 q20,-24 40,0" fill="none" stroke="${ink}" stroke-width="17" stroke-linecap="round"/>
    <path d="M-34,66 q34,34 68,0" fill="none" stroke="${ink}" stroke-width="17" stroke-linecap="round"/>`;
  const rightFace = `
    <ellipse cx="-38" cy="4" rx="17" ry="22" fill="${ink}"/><circle cx="-32" cy="-4" r="6" fill="#fff"/>
    <ellipse cx="38" cy="4" rx="17" ry="22" fill="${ink}"/><circle cx="44" cy="-4" r="6" fill="#fff"/>
    <path d="M-32,60 Q0,104 32,60 Z" fill="${ink}" stroke="${ink}" stroke-width="10" stroke-linejoin="round"/>
    <path d="M-14,78 Q0,90 14,78 Q0,72 -14,78 Z" fill="${mono ? '#000' : '#FF6F8E'}"/>`;
  return `
    <g transform="translate(-128 46) rotate(-9)">${head(fillL, leftFace)}</g>
    <g transform="translate(128 46) rotate(9)">${head(fillR, rightFace)}</g>
    <g transform="translate(0 -166) rotate(0)">
      <path d="${heart}" transform="scale(1.25)" fill="${mono ? '#fff' : '#FFF6F0'}" stroke="${ink}" stroke-width="16" stroke-linejoin="round"/>
      <path d="M-40,-50 q8,-12 22,-10" transform="scale(1.25)" fill="none" stroke="${mono?'none':'#FFB547'}" stroke-width="8" stroke-linecap="round"/>
    </g>`;
}
const defs = `<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D63A62"/><stop offset="1" stop-color="#A8246E"/></linearGradient>
  <radialGradient id="glow" cx=".2" cy=".12" r=".75"><stop offset="0" stop-color="#FF7A59" stop-opacity=".75"/><stop offset=".55" stop-color="#FF7A59" stop-opacity="0"/></radialGradient>
  <radialGradient id="glow2" cx=".9" cy="1" r=".6"><stop offset="0" stop-color="#FFB547" stop-opacity=".22"/><stop offset="1" stop-color="#FFB547" stop-opacity="0"/></radialGradient>
  <linearGradient id="peach" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC98A"/><stop offset="1" stop-color="#FF9A6B"/></linearGradient>
  <linearGradient id="pink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFAEC4"/><stop offset="1" stop-color="#FF7C9E"/></linearGradient>
</defs>`;
const bgRect = (s) => `<rect width="${s}" height="${s}" fill="url(#bg)"/><rect width="${s}" height="${s}" fill="url(#glow)"/><rect width="${s}" height="${s}" fill="url(#glow2)"/>`;
// mark bbox approx x:-300..300, y:-260..225 → center offset ~ y -18
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${body}</svg>`;
const assets = {
  'icon.png': [1024, 1024, bgRect(1024) + `<g transform="translate(512 530) scale(1.18)">${mark(false)}</g>`],
  'android-icon-background.png': [1024, 1024, bgRect(1024)],
  'android-icon-foreground.png': [1024, 1024, `<g transform="translate(512 528) scale(0.86)">${mark(false)}</g>`],
  'android-icon-monochrome.png': [1024, 1024, `<g transform="translate(512 528) scale(0.86)">${mark(true)}</g>`],
  'splash-icon.png': [1024, 1024, `<g transform="translate(512 528) scale(0.95)">${mark(false)}</g>`],
  'favicon.png': [192, 192, `<rect width="192" height="192" rx="44" fill="url(#bg)"/><g transform="translate(96 100) scale(0.25)">${mark(false)}</g>`],
  'logo.png': [1600, 700, `<g transform="translate(320 360) scale(0.82)">${mark(false)}</g>
     <text x="610" y="420" font-family="Unbounded" font-weight="800" font-size="150" fill="${INK}">Вдвоём</text>`],
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [name, [w, h, body]] of Object.entries(assets)) {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<html><head><style>@font-face{font-family:Unbounded;font-weight:800;src:url(data:font/ttf;base64,${fontB64})}html,body{margin:0;background:transparent}</style></head><body>${svg(w, h, body)}</body></html>`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, name === 'logo.png' ? 'brand' : 'images', name), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  }
  await b.close();
})();
