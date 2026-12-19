// TCP-прокси с задержкой: как мобильная сеть до сервера на Render.
import net from 'node:net';
const [listen, target, delay] = process.argv.slice(2).map(Number);
net.createServer((c) => {
  const s = net.connect(target, '127.0.0.1');
  const pipe = (from, to) => from.on('data', (d) => setTimeout(() => to.write(d), delay));
  pipe(c, s); pipe(s, c);
  const end = () => { c.destroy(); s.destroy(); };
  c.on('close', end); s.on('close', end); c.on('error', end); s.on('error', end);
}).listen(listen);
