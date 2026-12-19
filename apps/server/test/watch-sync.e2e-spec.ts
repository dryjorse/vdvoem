import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import {
  INTRO_MS,
  measureClockOffset,
  WatchSync,
  type AuthResponse,
  type CoupleDto,
  type WatchControlAck,
  type WatchControlInput,
  type WatchSessionDto,
} from '@vdvoem/shared';
import { AppModule } from '../src/app.module.js';
import { SimPlayer, type SimOptions } from './simPlayer.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Два телефона смотрят одно видео через настоящий сервер: сокеты, база, рассылка.
 * Плееры — модели (SimPlayer) с подгрузкой после перемотки; у одного телефона часы спешат на 7 с.
 */
describe('Смотреть вместе: два клиента через сервер', () => {
  let app: INestApplication;
  let url: string;
  const clients: Client[] = [];
  const stamp = Date.now();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    clients.forEach((c) => c.close());
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function register(login: string): Promise<AuthResponse> {
    const res = await http()
      .post('/auth/register')
      .send({ email: `${login}.${stamp}@test.dev`, password: 'secret123', name: login })
      .expect(201);
    return res.body as AuthResponse;
  }

  /** Клиент как в приложении: сокет + замер часов + синхронизатор + плеер. */
  class Client {
    socket!: Socket;
    player: SimPlayer;
    sync: WatchSync;
    controls: WatchControlInput[] = [];
    private timer?: ReturnType<typeof setInterval>;

    constructor(
      readonly name: string,
      readonly token: string,
      readonly skewMs = 0,
      sim: SimOptions = {},
      detectExternal = false,
    ) {
      const now = () => Date.now() + this.skewMs;
      this.player = new SimPlayer(now, { startBufferMs: 600, seekBufferMs: 700, ...sim });
      this.sync = new WatchSync(this.player, {
        now,
        config: { detectExternal },
        onExternal: (i) => this.send(i),
      });
      clients.push(this);
    }

    async connect() {
      this.socket = io(url, { auth: { token: this.token }, transports: ['websocket'], reconnection: false });
      this.socket.on('watch:state', (w: WatchSessionDto | null) => this.sync.setSession(w));
      await new Promise<void>((res, rej) => {
        this.socket.once('connect', () => res());
        this.socket.once('connect_error', rej);
      });
      const offset = await measureClockOffset(() => this.socket.timeout(2000).emitWithAck('clock:ping'), () => Date.now() + this.skewMs);
      this.sync.setClockOffset(offset ?? 0);
      // Как приложение после (пере)подключения: забираем актуальное состояние.
      const res = await http().get('/watch').set({ Authorization: `Bearer ${this.token}` }).expect(200);
      this.sync.setSession((res.body as WatchSessionDto | null) ?? null);
      this.start();
    }

    start() {
      clearInterval(this.timer);
      let n = 0;
      let last = this.player.state;
      this.timer = setInterval(() => {
        this.player.advance(50);
        n++;
        if (n % 10 === 0 || this.player.state !== last) {
          last = this.player.state;
          this.sync.report(this.player.sample());
        }
        if (n % 6 === 0) this.sync.tick();
      }, 50);
    }

    /** Нажатие кнопки в приложении. */
    press(action: WatchControlInput['action'], position?: number) {
      const input = this.sync.intent(action, position);
      if (input) this.send(input);
      return input;
    }

    private send(input: WatchControlInput) {
      this.controls.push(input);
      this.socket.emit('watch:control', input, (ack: WatchControlAck) => {
        if (ack.ok) this.sync.confirm(ack.session);
      });
    }

    disconnect() {
      this.socket.disconnect();
    }

    close() {
      clearInterval(this.timer);
      this.socket?.disconnect();
    }

    get t() {
      return this.player.t;
    }
  }

  const gap = (a: Client, b: Client) => Math.abs(a.t - b.t);

  it('пауза, play, перемотка, позднее подключение, переподключение', async () => {
    const timur = await register('t');
    const alina = await register('a');
    const auth = (a: AuthResponse) => ({ Authorization: `Bearer ${a.token}` });
    const invite = (await http().post('/couple/invite').set(auth(timur)).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set(auth(alina)).send({ code: invite.inviteCode }).expect(200);

    const T = new Client('Тимур', timur.token, 0, { rates: false }); // как YouTube: скорость не меняется
    const A = new Client('Алина', alina.token, 7_000, {}, true); // часы спешат на 7 с, плеер-файл
    await T.connect();
    await A.connect();
    expect(Math.abs(A.sync.clockOffset + 7_000)).toBeLessThan(100);

    await http().post('/watch').set(auth(timur)).send({ url: 'https://youtu.be/dQw4w9WgXcQ' }).expect(201);
    A.socket.emit('watch:ready', true);
    await sleep(INTRO_MS - 1000);
    // Интро: никто не играет.
    expect(T.player.count('play') + A.player.count('play')).toBe(0);
    await sleep(4000);
    expect(T.player.state).toBe('playing');
    expect(A.player.state).toBe('playing');
    expect(gap(T, A)).toBeLessThan(0.8);

    // Тимур ставит паузу — у Алины тоже пауза, на той же секунде.
    T.press('pause');
    await sleep(800);
    expect(A.player.state).toBe('paused');
    expect(T.player.state).toBe('paused');
    expect(gap(T, A)).toBeLessThan(0.6);
    const pausedAt = T.t;
    await sleep(1500);
    expect(A.player.state).toBe('paused'); // и не запускается обратно
    expect(Math.abs(T.t - pausedAt)).toBeLessThan(0.01);

    // Алина продолжает.
    A.press('play');
    await sleep(1500);
    expect(T.player.state).toBe('playing');
    expect(gap(T, A)).toBeLessThan(0.8);

    // Перемотка Тимуром вперёд.
    T.press('seek', 120);
    await sleep(2000);
    expect(T.t).toBeGreaterThan(120);
    expect(A.t).toBeGreaterThan(120);
    expect(gap(T, A)).toBeLessThan(1);

    // Позднее подключение: второй телефон Алины открывает плеер посреди фильма.
    const A2 = new Client('Алина-2', alina.token, -3_000);
    await A2.connect();
    await sleep(3000);
    expect(A2.player.state).toBe('playing');
    expect(gap(A2, T)).toBeLessThan(1);
    A2.close();

    // Алина теряет сеть, пока Тимур ставит паузу и перематывает.
    A.disconnect();
    T.press('pause');
    await sleep(300);
    T.press('seek', 30);
    await sleep(1000);
    expect(A.player.state).toBe('playing'); // она ещё не знает
    await A.connect();
    await sleep(1500);
    expect(A.player.state).toBe('paused');
    expect(Math.abs(A.t - 30)).toBeLessThan(0.6);

    // Одновременные нажатия: оба приходят к одному состоянию.
    T.press('play');
    A.press('seek', 60);
    await sleep(3000);
    // Сервер применяет по очереди, перемотка play/pause не меняет: в любом порядке оба играют.
    expect(T.player.state).toBe('playing');
    expect(A.player.state).toBe('playing');
    expect(gap(T, A)).toBeLessThan(1);

    // Пауза с экрана блокировки у Алины доходит до Тимура одной командой.
    const before = A.controls.length;
    A.player.externalPause();
    await sleep(1500);
    expect(A.controls.slice(before).map((c) => c.action)).toEqual(['pause']);
    expect(T.player.state).toBe('paused');

    // Эха нет: Алина отправила на сервер только свои нажатия.
    expect(A.controls.map((c) => c.action)).toEqual(['play', 'seek', 'pause']);
    expect(T.controls.map((c) => c.action)).toEqual(['pause', 'seek', 'pause', 'seek', 'play']);
  }, 60_000);

  it('команду во время интро сервер не принимает и отвечает текущим состоянием', async () => {
    const u1 = await register('i1');
    const u2 = await register('i2');
    const inv = (await http().post('/couple/invite').set({ Authorization: `Bearer ${u1.token}` }).expect(200)).body as CoupleDto;
    await http().post('/couple/join').set({ Authorization: `Bearer ${u2.token}` }).send({ code: inv.inviteCode }).expect(200);
    const c1 = new Client('1', u1.token);
    await c1.connect();
    await http().post('/watch').set({ Authorization: `Bearer ${u1.token}` }).send({ url: 'https://cdn.example.com/m.mp4' }).expect(201);
    const c2 = new Client('2', u2.token);
    await c2.connect();
    const go = new Promise<WatchSessionDto>((r) => c1.socket.once('watch:state', r));
    c2.socket.emit('watch:ready', true);
    const started = await go;
    const ack = (await c1.socket.emitWithAck('watch:control', { action: 'pause', position: 0 })) as WatchControlAck;
    expect(ack.ok && ack.session?.rev).toBe(started.rev);
    expect(ack.ok && ack.session?.playing).toBe(true);
    const bad = (await c1.socket.emitWithAck('watch:control', { action: 'stop', position: -1 })) as WatchControlAck;
    expect(bad.ok).toBe(false);
    const serverNow = await c1.socket.emitWithAck('clock:ping');
    expect(Math.abs(serverNow - Date.now())).toBeLessThan(1000);
  }, 20_000);
});
