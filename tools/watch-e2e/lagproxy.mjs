// TCP-прокси с задержкой: как мобильная сеть до сервера на Render.
// node lagproxy.mjs <порт> <порт сервера> <задержка, мс> [разброс, мс] [вероятность зависания 0..1] [зависание, мс]
// Разброс и зависания — плохая мобильная сеть. Порядок байтов сохраняется (как в TCP): пакет не обгоняет предыдущий.
import net from 'node:net';
const [listen, target, delay, jitter = 0, stallP = 0, stallMs = 0] = process.argv.slice(2).map(Number);
net.createServer((c) => {
  const s = net.connect(target, '127.0.0.1');
  const pipe = (from, to) => {
    let last = 0;
    from.on('data', (d) => {
      let at = Date.now() + delay + Math.random() * jitter + (Math.random() < stallP ? stallMs : 0);
      at = Math.max(at, last);
      last = at;
      setTimeout(() => to.writable && to.write(d), at - Date.now());
    });
  };
  pipe(c, s); pipe(s, c);
  const end = () => { c.destroy(); s.destroy(); };
  c.on('close', end); s.on('close', end); c.on('error', end); s.on('error', end);
}).listen(listen);
