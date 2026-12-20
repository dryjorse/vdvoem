import type { PlayerSample, PlayerState, SyncPlayer } from '@vdvoem/shared';

export interface SimOptions {
  /** Сколько плеер подгружает после перемотки во время воспроизведения, мс. */
  seekBufferMs?: number;
  /** Сколько плеер подгружает при самом первом старте, мс. */
  startBufferMs?: number;
  /** Умеет ли менять скорость (YouTube — нет, файлы — да). */
  rates?: boolean;
  /** Собственная неточность часов плеера: 1.002 — спешит на 0,2 %. */
  skew?: number;
  duration?: number;
  /** setRate есть, но скорость не меняется (на случай, если какой-то YouTube не примет 1.05). */
  ignoreRate?: boolean;
}

/**
 * Модель настоящего плеера: подгрузка после перемотки и старта, позиция идёт только в playing,
 * команды приходят как в жизни (play во время подгрузки ничего не ломает).
 */
export class SimPlayer implements SyncPlayer {
  t = 0;
  state: PlayerState = 'idle';
  rate = 1;
  wantPlay = false;
  bufferUntil = 0;
  readonly log: string[] = [];
  readonly duration: number;
  setRate?: (r: number) => void;

  constructor(
    private readonly now: () => number,
    private readonly o: SimOptions = {},
  ) {
    this.duration = o.duration ?? 600;
    if (o.rates !== false) {
      this.setRate = (r) => {
        this.log.push(`rate ${r}`);
        if (!o.ignoreRate) this.rate = r;
      };
    }
  }

  play() {
    this.log.push('play');
    this.wantPlay = true;
    if (this.state === 'idle') this.buffer(this.o.startBufferMs ?? 800);
    else if (this.state === 'paused' || this.state === 'ended') this.state = this.t >= this.duration ? 'ended' : 'playing';
  }

  pause() {
    this.log.push('pause');
    this.wantPlay = false;
    if (this.state !== 'idle') this.state = 'paused';
  }

  seek(x: number) {
    this.log.push(`seek ${x.toFixed(2)}`);
    this.t = Math.max(0, Math.min(x, this.duration));
    if (this.wantPlay) this.buffer(this.o.seekBufferMs ?? 1000);
    else if (this.state === 'ended') this.state = 'paused';
  }

  /** Человек нажал паузу/плей мимо приложения (экран блокировки, наушники). */
  externalPause() {
    this.wantPlay = false;
    this.state = 'paused';
  }
  externalPlay() {
    this.wantPlay = true;
    this.state = 'playing';
  }

  /** Прошло dt мс. */
  advance(dt: number) {
    const now = this.now();
    if (this.state === 'buffering' && now >= this.bufferUntil) this.state = this.wantPlay ? 'playing' : 'paused';
    if (this.state === 'playing') {
      this.t += (dt / 1000) * this.rate * (this.o.skew ?? 1);
      if (this.t >= this.duration) {
        this.t = this.duration;
        this.state = 'ended';
      }
    }
  }

  sample(): PlayerSample {
    return { time: this.t, duration: this.duration, state: this.state };
  }

  count(prefix: string) {
    return this.log.filter((l) => l.startsWith(prefix)).length;
  }

  private buffer(ms: number) {
    this.state = 'buffering';
    this.bufferUntil = this.now() + ms;
  }
}
