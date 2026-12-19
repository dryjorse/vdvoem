# Проверка «Смотреть вместе» в браузере

Два браузера (два партнёра) смотрят одно видео в собранном веб-приложении через настоящий сервер.
YouTube из песочницы недоступен, поэтому его IFrame API подменяется `media/fake-yt.js`:
те же методы и коды состояний поверх `<video>`, с «подгрузкой» после перемотки и паузой по касанию, как у YouTube.

```bash
# 1. Видео для теста (3 минуты, с таймером в кадре)
ffmpeg -f lavfi -i "testsrc2=size=640x360:rate=25" -f lavfi -i "sine=frequency=440" -t 180 \
  -c:v libx264 -preset ultrafast -g 25 -pix_fmt yuv420p -c:a aac -movflags +faststart tools/watch-e2e/media/clip.mp4

# 2. Сервер на 3002 и прокси с задержкой 200 мс в каждую сторону на 3000 (как мобильная сеть до Render)
PORT=3002 MIGRATE_ON_START=true node apps/server/dist/main &
node tools/watch-e2e/lagproxy.mjs 3000 3002 200 &

# 3. Веб-сборка и раздача
(cd apps/mobile && EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=http://localhost:3000 pnpm exec expo export --platform web --output-dir /tmp/web)
node tools/watch-e2e/static.mjs /tmp/web tools/watch-e2e/media 8080 &

# 4. Сценарии: youtube | file | other. SEEKBUF — сколько «YouTube» грузится после перемотки, мс.
SEEKBUF=2500 node tools/watch-e2e/e2e.mjs youtube
node tools/watch-e2e/e2e.mjs file
node tools/watch-e2e/e2e.mjs other
```

У второго браузера часы сдвинуты на 6 с — приложение должно это учесть.
