import {
  applyControl,
  expectedPosition,
  isNewerWatch,
  type WatchAnchor,
  type WatchControlInput,
  type WatchSessionDto,
} from './watch.js';

/** Что сейчас делает плеер на устройстве. */
export type PlayerState = 'idle' | 'buffering' | 'playing' | 'paused' | 'ended';

/** Отчёт плеера о себе. Плееры шлют его раз в ~0,5 с и при каждой смене состояния. */
export interface PlayerSample {
  time: number;
  duration: number | null;
  state: PlayerState;
}

/** Чем синхронизатор управляет. Команды должны быть идемпотентными. */
export interface SyncPlayer {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** Плавная подгонка скоростью. Если плеер не умеет, расхождение исправляется только перемоткой. */
  setRate?(rate: number): void;
}

export interface SyncConfig {
  /** При воспроизведении: расхождение, после которого перематываем, с. */
  hardDrift: number;
  /** На паузе: расхождение, после которого перематываем, с. */
  pausedDrift: number;
  /** Расхождение, после которого чуть ускоряемся или замедляемся (если плеер умеет), с. */
  softDrift: number;
  /** Насколько меняем скорость при мягкой подгонке: 0.05 → 0.95…1.05. */
  softRate: number;
  /** Наибольший шаг скорости при отставании больше секунды (0.1 → 0.9…1.1). */
  maxRateStep: number;
  /**
   * Если расхождение больше lazyDrift держится lazyAfterMs (у плеера со сменой скорости — втрое дольше),
   * один раз перематываем с выученным запасом на подгрузку. Иначе так бы и смотрели с отставанием.
   */
  lazyDrift: number;
  lazyAfterMs: number;
  /** После перемотки столько не трогаем позицию: плеер подгружает видео, мс. */
  seekGraceMs: number;
  /** С каким запасом перематывать во время воспроизведения, пока плеер не показал, сколько он грузится, с. */
  initialSeekLead: number;
  /** Повторяем play/pause не чаще, чем раз в столько, мс. */
  commandRetryMs: number;
  /** Своё нажатие ждёт подтверждения сервера не дольше, мс. Потом верим серверу. */
  pendingTimeoutMs: number;
  /**
   * Считать паузу/плей, которые сделал не синхронизатор (экран блокировки, наушники),
   * действием человека и сообщать партнёру.
   */
  detectExternal: boolean;
}

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  hardDrift: 1.5,
  pausedDrift: 0.25,
  softDrift: 0.3,
  softRate: 0.05,
  maxRateStep: 0.1,
  lazyDrift: 0.5,
  lazyAfterMs: 8000,
  seekGraceMs: 2500,
  initialSeekLead: 0,
  commandRetryMs: 1500,
  pendingTimeoutMs: 4000,
  detectExternal: false,
};

export type SyncAction =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'seek'; to: number }
  | { type: 'rate'; rate: number }
  | { type: 'external'; input: WatchControlInput };

export interface WatchSyncOptions {
  /** Часы устройства, мс. В тестах подменяются. */
  now?: () => number;
  config?: Partial<SyncConfig>;
  /** Человек нажал паузу/плей не в приложении: отправить это партнёру. */
  onExternal?: (input: WatchControlInput) => void;
}

/** Не экстраполируем позицию дальше этого: если плеер замолчал, лучше подождать отчёт. */
const MAX_EXTRAPOLATE_MS = 2000;
/**
 * Если после перемотки/старта с запасом плеер оказался впереди больше чем на HOLD_MIN_S, он стоит на паузе,
 * пока общее время не догонит (пауза не требует подгрузки, в отличие от перемотки назад). Не дольше HOLD_MAX_S.
 */
const HOLD_MIN_S = 0.4;
const HOLD_MAX_S = 6;
const HOLD_WINDOW_MS = 10_000;
/** Перемотки чаще, чем раз в столько, считаются серией: пауза между ними растёт. */
const SEEK_STREAK_WINDOW_MS = 12_000;

/**
 * Синхронизатор одного плеера с общим состоянием сеанса.
 *
 * Сервер хранит авторитетное состояние: играет ли видео, позицию и серверное время, к которому
 * она относится. Синхронизатор раз в ~300 мс сравнивает с ним плеер и чинит только заметное
 * расхождение: play/pause — с повтором не чаще commandRetryMs, позицию — мягко скоростью или
 * перемоткой после порога, но не во время подгрузки и не сразу после прошлой перемотки.
 *
 * Свои команды плееру синхронизатор помнит, поэтому вызванные ими события не считаются
 * действиями человека и не уходят партнёру — эха и петель play/pause нет.
 */
export class WatchSync {
  readonly config: SyncConfig;
  private readonly now: () => number;
  private readonly onExternal?: (input: WatchControlInput) => void;

  private session: WatchSessionDto | null = null;
  /** Своё нажатие, которое сервер ещё не подтвердил. Пока оно есть, слушаемся его. */
  private pending: { anchor: WatchAnchor; baseRev: number; at: number } | null = null;
  private offset = 0;
  private sample: (PlayerSample & { at: number }) | null = null;
  private rate = 1;
  private lastPlayCmd = -Infinity;
  private lastPauseCmd = -Infinity;
  private lastSeekAt = -Infinity;
  private seekStreak = 0;
  /** Сколько секунд плеер в среднем теряет на перемотке при воспроизведении. Перематываем с запасом. */
  private seekLead: number;
  private measureLead = false;
  /** С какого момента расхождение непрерывно больше lazyDrift. */
  private driftSince: number | null = null;
  /** Стоим и ждём общее время до этого момента (мс устройства). */
  private holdUntil: number | null = null;

  constructor(
    private readonly player: SyncPlayer,
    opts: WatchSyncOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.config = { ...DEFAULT_SYNC_CONFIG, ...opts.config };
    this.seekLead = this.config.initialSeekLead;
    this.onExternal = opts.onExternal;
  }

  /** Смещение серверных часов относительно часов устройства, мс. */
  setClockOffset(ms: number) {
    this.offset = ms;
  }

  get clockOffset() {
    return this.offset;
  }

  /** Новое состояние с сервера. Устаревшее (меньший rev того же сеанса) отбрасывается. */
  setSession(next: WatchSessionDto | null): boolean {
    if (!isNewerWatch(this.session, next)) return false;
    const before = this.target();
    if (!next || next.id !== this.session?.id) {
      this.pending = null;
      this.seekStreak = 0;
    } else if (this.pending && next.rev > this.pending.baseRev) {
      // Сервер принял наше нажатие (или чьё-то более новое) — дальше верим ему.
      this.pending = null;
    }
    this.session = next;
    // Ожидание сбрасываем, только если общее время действительно изменилось (не эхо своего же нажатия).
    const after = this.target();
    if (this.holdUntil !== null && (!before || !after || before.playing !== after.playing ||
      Math.abs(expectedPosition(before, this.now(), this.offset) - expectedPosition(after, this.now(), this.offset)) > 0.15)) {
      this.holdUntil = null;
    }
    return true;
  }

  /**
   * Ответ сервера на своё нажатие. Если состояние не изменилось (сервер нажатие не принял,
   * например шло интро), откатываемся к серверному сразу, не дожидаясь таймаута.
   */
  confirm(session: WatchSessionDto | null) {
    const baseRev = this.pending?.baseRev;
    this.setSession(session);
    if (this.pending && session && session.id === this.session?.id && baseRev !== undefined && session.rev <= baseRev) {
      this.pending = null;
    }
  }

  getSession() {
    return this.session;
  }

  /** Отчёт плеера. */
  report(sample: PlayerSample) {
    const now = this.now();
    const prev = this.sample?.state;
    this.sample = { ...sample, at: now };
    if (!this.config.detectExternal || !prev || prev === sample.state) return;
    const t = this.target();
    if (!t || this.inIntro(t)) return;
    // Плеер сам встал на паузу, а мы этого не просили (экран блокировки, наушники, звонок).
    if (prev === 'playing' && sample.state === 'paused' && t.playing && now - this.lastPauseCmd > this.config.commandRetryMs) {
      this.external('pause', sample.time);
    }
    // И наоборот: запустили не из приложения.
    if (prev !== 'playing' && sample.state === 'playing' && !t.playing && now - this.lastPlayCmd > this.config.commandRetryMs) {
      this.external('play', sample.time);
    }
  }

  /** Где сейчас плеер (с учётом времени, прошедшего с последнего отчёта), с. */
  localTime(): number {
    const s = this.sample;
    if (!s) return 0;
    if (s.state !== 'playing') return s.time;
    return s.time + (Math.min(MAX_EXTRAPOLATE_MS, this.now() - s.at) / 1000) * this.rate;
  }

  /** Где плеер должен быть по общему состоянию, с. */
  wantTime(): number {
    const t = this.target();
    if (!t) return 0;
    let want = expectedPosition(t, this.now(), this.offset);
    const dur = this.sample?.duration;
    if (dur) want = Math.min(want, dur);
    return want;
  }

  /** Должно ли видео сейчас играть (с учётом своего ещё не подтверждённого нажатия). */
  wantPlaying(): boolean {
    const t = this.target();
    return !!t && t.playing && !this.inIntro(t);
  }

  /**
   * Человек нажал play/pause/перемотку в приложении. Плеер слушается сразу,
   * не дожидаясь сервера; возвращает то, что надо отправить на сервер.
   */
  intent(action: WatchControlInput['action'], position = this.intentPosition()): WatchControlInput | null {
    const s = this.session;
    if (!s || s.stage !== 'playing') return null;
    const now = this.now();
    const prev = this.target()!;
    if (this.inIntro(prev)) return null;
    const dur = this.sample?.duration;
    const pos = Math.max(0, dur ? Math.min(position, dur) : position);
    const input: WatchControlInput = { action, position: pos, at: now + this.offset };
    const anchor = applyControl(prev, input, now + this.offset);
    this.pending = { anchor, baseRev: s.rev, at: now };
    this.holdUntil = null;
    if (action === 'seek' || Math.abs(this.localTime() - pos) > this.config.pausedDrift) {
      // Перемотка во время воспроизведения — это подгрузка. Встаём чуть дальше (на выученный запас),
      // чтобы после подгрузки оказаться там же, где партнёр, а не отстать на время подгрузки.
      const lead = anchor.playing && action === 'seek' ? this.seekLead : 0;
      this.doSeek(dur ? Math.min(pos + lead, dur) : pos + lead, now, false);
      if (anchor.playing) this.measureLead = true;
    }
    if (anchor.playing) this.doPlay(now);
    else this.doPause(now);
    return input;
  }

  /**
   * Позиция для паузы/плея без явной позиции. Обычно — то, что человек видит у себя.
   * Но если свой плеер заметно отстал (подгружается после перемотки, плохая сеть), берём общую позицию:
   * иначе пауза отстающего откатывала бы партнёра на несколько секунд назад.
   */
  private intentPosition(): number {
    const local = this.localTime();
    const want = this.wantTime();
    return Math.abs(local - want) > this.config.softDrift * 3 ? want : local;
  }

  /** Один шаг синхронизации. Возвращает, что сделано (для тестов и отладки). */
  tick(): SyncAction[] {
    const s = this.session;
    const smp = this.sample;
    if (!s || s.stage !== 'playing' || !smp) return [];
    const now = this.now();
    if (this.pending && now - this.pending.at > this.config.pendingTimeoutMs) this.pending = null;
    const t = this.target()!;
    const wantPlaying = t.playing && !this.inIntro(t);
    const want = this.wantTime();
    const dur = smp.duration;
    const atEnd = !!dur && want >= dur - 0.5;
    const st = smp.state;
    const acts: SyncAction[] = [];
    const cfg = this.config;

    // 0. Ждём общее время: после перемотки с запасом оказались впереди.
    if (this.holdUntil !== null) {
      if (!wantPlaying || s.sync !== 'full') this.holdUntil = null;
      else if (now < this.holdUntil) {
        if (st === 'playing' && now - this.lastPauseCmd > cfg.commandRetryMs) {
          this.doPause(now);
          acts.push({ type: 'pause' });
        }
        return acts;
      } else {
        this.holdUntil = null;
        this.doPlay(now);
        acts.push({ type: 'play' });
        return acts;
      }
    }

    // 1. Играть или стоять.
    if (wantPlaying) {
      // В самом конце не запускаем заново: видео просто доигрывает.
      if (!atEnd && (st === 'paused' || st === 'idle' || st === 'ended') && now - this.lastPlayCmd > cfg.commandRetryMs) {
        // Плеер стоит далеко от общей позиции (опоздали, переподключились): сначала встаём туда,
        // чтобы видео сразу пошло с нужной секунды, а не с начала с перемоткой потом.
        if (Math.abs(smp.time - want) > cfg.hardDrift) {
          const to = dur ? Math.min(want + this.seekLead, dur) : want + this.seekLead;
          this.doSeek(to, now, false);
          this.measureLead = true; // после старта узнаем, сколько съела подгрузка
          acts.push({ type: 'seek', to });
        }
        this.doPlay(now);
        acts.push({ type: 'play' });
      }
    } else if ((st === 'playing' || st === 'buffering') && now - this.lastPauseCmd > cfg.commandRetryMs) {
      this.doPause(now);
      acts.push({ type: 'pause' });
    }

    // 2. Позиция. Только там, где плеером можно управлять.
    if (s.sync !== 'full') return acts;
    const local = this.localTime();
    const diff = local - want;
    if (this.measureLead && st === 'playing' && now - this.lastSeekAt > 800) {
      // Насколько отстали после прошлой перемотки — столько добавим к следующей.
      this.measureLead = false;
      this.seekLead = Math.min(3, Math.max(0, this.seekLead - diff * 0.7));
    }
    if (wantPlaying && st === 'playing' && now - this.lastSeekAt < HOLD_WINDOW_MS && diff > HOLD_MIN_S && diff < HOLD_MAX_S) {
      // Впереди — значит, запас на подгрузку был больше нужного: уменьшаем его.
      if (this.measureLead) {
        this.measureLead = false;
        this.seekLead = Math.max(0, this.seekLead - diff * 0.7);
      }
      this.holdUntil = now + diff * 1000;
      this.driftSince = null;
      this.doPause(now);
      acts.push({ type: 'pause' });
      if (this.rate !== 1 && this.player.setRate) acts.push(this.setRate(1));
      return acts;
    }
    if (now - this.lastSeekAt > SEEK_STREAK_WINDOW_MS) this.seekStreak = 0;
    const grace = cfg.seekGraceMs * 2 ** Math.min(this.seekStreak, 3);
    const settling = st === 'buffering' || now - this.lastSeekAt < grace;

    if (!wantPlaying) {
      if (!settling && Math.abs(diff) > cfg.pausedDrift && !(st === 'ended' && atEnd)) {
        this.doSeek(want, now);
        acts.push({ type: 'seek', to: want });
      }
      if (this.rate !== 1 && this.player.setRate) acts.push(this.setRate(1));
      return acts;
    }
    if (st !== 'playing' || settling) {
      this.driftSince = null;
      return acts;
    }
    if (Math.abs(diff) > cfg.lazyDrift) this.driftSince ??= now;
    else this.driftSince = null;
    // Без смены скорости ждём lazyAfterMs. Со сменой скорости — втрое дольше: если и за это время скорость
    // не помогла (плеер её не принял или постоянно отстаёт), всё же перематываем.
    const lazyMs = this.player.setRate ? cfg.lazyAfterMs * 3 : cfg.lazyAfterMs;
    const lazy = this.driftSince !== null && now - this.driftSince > lazyMs;
    if (Math.abs(diff) > cfg.hardDrift || lazy) {
      this.driftSince = null;
      const to = dur ? Math.min(want + this.seekLead, dur) : want + this.seekLead;
      this.doSeek(to, now);
      this.measureLead = true;
      acts.push({ type: 'seek', to });
      if (this.rate !== 1 && this.player.setRate) acts.push(this.setRate(1));
      return acts;
    }
    if (this.player.setRate) {
      // Отставание больше секунды догоняем быстрее, если плеер это позволяет (maxRateStep).
      const step = Math.abs(diff) > 1 ? cfg.maxRateStep : cfg.softRate;
      const r = Math.abs(diff) > cfg.softDrift ? 1 - Math.sign(diff) * step : Math.abs(diff) < cfg.softDrift / 3 ? 1 : this.rate;
      if (r !== this.rate) acts.push(this.setRate(r));
    }
    return acts;
  }

  private target(): WatchAnchor | null {
    return this.pending?.anchor ?? this.session;
  }

  private inIntro(t: WatchAnchor) {
    return this.now() + this.offset < t.anchorAt;
  }

  private external(action: 'play' | 'pause', position: number) {
    const input = this.intent(action, position);
    if (input) this.onExternal?.(input);
  }

  private doPlay(now: number) {
    this.lastPlayCmd = now;
    this.lastPauseCmd = -Infinity;
    this.player.play();
  }

  private doPause(now: number) {
    this.lastPauseCmd = now;
    this.lastPlayCmd = -Infinity;
    this.player.pause();
  }

  private doSeek(to: number, now: number, correction = true) {
    // Серия поправочных перемоток = плеер не успевает: ждём между ними дольше.
    if (correction && now - this.lastSeekAt < SEEK_STREAK_WINDOW_MS) this.seekStreak++;
    this.measureLead = false;
    this.lastSeekAt = now;
    this.player.seek(to);
    // Плеер может не прислать отчёт до конца перемотки (на паузе вообще молчать) — считаем, что он уже там.
    if (this.sample) this.sample = { ...this.sample, time: to, at: now };
  }

  private setRate(rate: number): SyncAction {
    this.rate = rate;
    this.player.setRate!(rate);
    return { type: 'rate', rate };
  }
}
