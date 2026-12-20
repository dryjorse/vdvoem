import {
  applyControl,
  estimateClockOffset,
  isNewerWatch,
  WatchSync,
  type SyncConfig,
  type WatchControlInput,
  type WatchSessionDto,
} from '@vdvoem/shared';
import { SimPlayer, type SimOptions } from '../test/simPlayer.js';

const T0 = 1_000_000;

function session(over: Partial<WatchSessionDto> = {}): WatchSessionDto {
  return {
    id: 's1',
    url: 'https://youtu.be/x',
    title: null,
    provider: 'youtube',
    videoId: 'x',
    sync: 'full',
    stage: 'playing',
    startedBy: 'u1',
    ready: ['u1', 'u2'],
    playing: true,
    position: 0,
    anchorAt: T0,
    serverNow: T0,
    rev: 1,
    ...over,
  };
}

/** Модельный мир: часы, плеер, синхронизатор. Плеер отчитывается раз в 500 мс, синхронизатор тикает раз в 300 мс. */
function world(sim: SimOptions = {}, cfg: Partial<SyncConfig> = {}) {
  let now = T0;
  const clock = () => now;
  const player = new SimPlayer(clock, sim);
  const externals: WatchControlInput[] = [];
  const sync = new WatchSync(player, { now: clock, config: cfg, onExternal: (i) => externals.push(i) });
  let sinceReport = 0;
  let sinceTick = 0;
  let lastState = player.state;
  const run = (ms: number) => {
    for (let i = 0; i < ms; i += 50) {
      now += 50;
      player.advance(50);
      sinceReport += 50;
      sinceTick += 50;
      // Как настоящие плееры: отчёт по таймеру и сразу при смене состояния.
      if (sinceReport >= 500 || player.state !== lastState) {
        sinceReport = 0;
        lastState = player.state;
        sync.report(player.sample());
      }
      if (sinceTick >= 300) {
        sinceTick = 0;
        sync.tick();
      }
    }
  };
  sync.report(player.sample());
  return { player, sync, run, externals, clock, setNow: (n: number) => (now = n) };
}

describe('WatchSync: воспроизведение', () => {
  it('стартует после интро и догоняет общую позицию без серии перемоток', () => {
    const w = world({ startBufferMs: 1500, seekBufferMs: 1500 });
    w.sync.setSession(session({ anchorAt: T0 + 4500 }));
    w.run(4000);
    expect(w.player.count('play')).toBe(0); // интро
    w.run(60_000);
    expect(w.player.count('play')).toBeGreaterThanOrEqual(1);
    expect(w.player.count('seek')).toBeLessThanOrEqual(2);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.5);
  });

  it('YouTube без смены скорости: долгая подгрузка не вызывает бесконечные перемотки', () => {
    const w = world({ rates: false, seekBufferMs: 2500, startBufferMs: 2500 });
    w.sync.setSession(session());
    w.run(90_000);
    // Раньше: перемотка каждые 0,7 с, пока плеер грузится → вечные подлагивания.
    expect(w.player.count('seek')).toBeLessThanOrEqual(3);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(w.sync.config.hardDrift);
    expect(w.player.state).toBe('playing');
  });

  it('YouTube с порогом 1 с: учится перематывать с запасом и сходится', () => {
    const w = world({ rates: false, seekBufferMs: 1200, startBufferMs: 300 }, { hardDrift: 1.0 });
    w.sync.setSession(session());
    w.run(5000);
    w.sync.setSession(session({ rev: 2, position: 100, anchorAt: T0 + 5000 }));
    w.run(60_000);
    expect(w.player.count('seek')).toBeLessThanOrEqual(3);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.6);
  });

  it('YouTube: отставание меньше порога, но долгое — одна перемотка с запасом', () => {
    const w = world({ rates: false, seekBufferMs: 800, startBufferMs: 0 }, { hardDrift: 1.0 });
    w.sync.setSession(session());
    w.run(3000);
    w.player.t -= 0.5; // отстали ещё на полсекунды (например, после подгрузки)
    w.run(5000);
    expect(w.player.count('seek')).toBe(0); // сразу не дёргаем
    w.run(30_000);
    expect(w.player.count('seek')).toBeLessThanOrEqual(2);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.5);
  });

  it('небольшой дрейф правит скоростью, а не перемоткой', () => {
    const w = world({ skew: 1.01, startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(120_000);
    expect(w.player.count('seek')).toBe(0);
    expect(w.player.count('rate')).toBeGreaterThan(0);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.5);
  });

  it('YouTube со сменой скорости (порог 2 с): отставание 1,5 с догоняет скоростью, без перемоток', () => {
    const w = world({ seekBufferMs: 2500, startBufferMs: 0 }, { hardDrift: 2 });
    w.sync.setSession(session());
    w.run(3000);
    w.player.t -= 1.5; // подгрузка на плохой сети
    w.run(40_000);
    expect(w.player.count('seek')).toBe(0);
    expect(w.player.log).toContain('rate 1.1'); // больше секунды — догоняет быстрее
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.35);
  });

  it('если плеер не принял скорость, всё равно выравнивается редкими перемотками', () => {
    const w = world({ ignoreRate: true, seekBufferMs: 800, startBufferMs: 0 }, { hardDrift: 2 });
    w.sync.setSession(session());
    w.run(3000);
    w.player.t -= 1;
    w.run(15_000);
    expect(w.player.count('seek')).toBe(0); // сначала пробует скоростью
    w.run(60_000); // вторая ленивая перемотка — уже с выученным запасом на подгрузку
    expect(w.player.count('seek')).toBeGreaterThanOrEqual(1);
    expect(w.player.count('seek')).toBeLessThanOrEqual(3);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.6);
  });

  it('опоздавший (плеер ещё не запущен) встаёт на общую позицию до старта, а не после', () => {
    const w = world({ startBufferMs: 1500, seekBufferMs: 1500 }, { hardDrift: 2 });
    w.sync.setSession(session({ position: 300, anchorAt: T0 - 1000 }));
    w.run(600);
    // Первая команда — перемотка, потом play: видео сразу грузится с нужной секунды.
    expect(w.player.log.slice(0, 2)).toEqual(['seek 301.30', 'play']);
    w.run(20_000);
    expect(w.player.count('seek')).toBeLessThanOrEqual(2);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.5);
  });

  it('перемотка с запасом больше подгрузки: встаёт на паузу и ждёт общее время, без перемотки назад', () => {
    const w = world({ seekBufferMs: 300, startBufferMs: 300 }, { hardDrift: 2, initialSeekLead: 1.5 });
    w.sync.setSession(session({ position: 120, anchorAt: T0 - 1000 }));
    w.run(1500);
    expect(w.player.count('seek')).toBe(1); // старт с запасом
    expect(w.player.count('pause')).toBe(1); // оказался впереди на ~1,2 с — подождал
    w.run(20_000);
    expect(w.player.count('seek')).toBe(1);
    expect(w.player.state).toBe('playing');
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.35);
  });

  it('ожидание не сбрасывается подтверждением своей же перемотки (эхо с сервера)', () => {
    const w = world({ seekBufferMs: 300, startBufferMs: 0 }, { hardDrift: 2, initialSeekLead: 1.5 });
    w.sync.setSession(session());
    w.run(3000);
    const input = w.sync.intent('seek', w.sync.localTime() + 30)!;
    w.run(700); // подгрузка закончилась, впереди на ~1 с — стоим
    const pausesBefore = w.player.count('pause');
    expect(pausesBefore).toBe(1);
    w.sync.confirm({ ...w.sync.getSession()!, rev: 2, position: input.position, anchorAt: input.at! }); // ответ сервера пришёл поздно
    w.run(5000);
    expect(w.player.count('pause')).toBe(1); // никакого «играть-пауза-играть»
    expect(w.player.count('play')).toBe(3); // старт, play при своей перемотке, конец ожидания
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.35);
  });

  it('быстрые перемотки: запас уменьшается, а не растёт', () => {
    const w = world({ seekBufferMs: 300, startBufferMs: 0 }, { hardDrift: 2, initialSeekLead: 1.5 });
    w.sync.setSession(session());
    w.run(3000);
    for (let k = 0; k < 4; k++) {
      const input = w.sync.intent('seek', w.sync.localTime() + 30)!;
      w.sync.confirm({ ...w.sync.getSession()!, rev: 2 + k, position: input.position, anchorAt: input.at! });
      w.run(8000);
    }
    const pausesLast = w.player.count('pause');
    const input = w.sync.intent('seek', w.sync.localTime() + 30)!;
    w.sync.confirm({ ...w.sync.getSession()!, rev: 10, position: input.position, anchorAt: input.at! });
    w.run(8000);
    // Запас выучен ~0,3 с: последняя перемотка уже без заметного ожидания.
    expect(w.player.count('pause')).toBe(pausesLast);
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.4);
  });

  it('своя перемотка на медленной сети: со второго раза попадает в общее время', () => {
    const w = world({ seekBufferMs: 2500, startBufferMs: 0 }, { hardDrift: 2, initialSeekLead: 0.5 });
    w.sync.setSession(session());
    w.run(5000);
    for (const k of [1, 2]) {
      const input = w.sync.intent('seek', w.sync.localTime() + 30)!;
      w.sync.confirm({ ...w.sync.getSession()!, rev: 1 + k, position: input.position, anchorAt: input.at! });
      w.run(5000);
    }
    // После второй перемотки запас уже выучен: отставание меньше порога мягкой подгонки ×2.
    expect(Math.abs(w.player.t - w.sync.wantTime())).toBeLessThan(0.6);
    expect(w.player.state).toBe('playing');
  });

  it('на паузе плеер стоит, команда pause не повторяется каждый тик', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(5000);
    w.sync.setSession(session({ rev: 2, playing: false, position: 5, anchorAt: T0 + 5000 }));
    w.run(10_000);
    expect(w.player.state).toBe('paused');
    expect(w.player.count('pause')).toBe(1);
    expect(Math.abs(w.player.t - 5)).toBeLessThanOrEqual(0.5);
  });

  it('на паузе перематывает к позиции партнёра один раз', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session({ playing: false, position: 0 }));
    w.run(1000);
    w.sync.setSession(session({ rev: 2, playing: false, position: 42, anchorAt: T0 + 1000 }));
    w.run(10_000);
    expect(w.player.log.filter((l) => l.startsWith('seek'))).toEqual(['seek 42.00']);
    expect(w.player.state).not.toBe('playing');
  });

  it('не дёргает плеер во время подгрузки', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(3000);
    w.player.state = 'buffering';
    w.player.bufferUntil = w.clock() + 6000;
    w.sync.report(w.player.sample());
    const before = w.player.log.length;
    w.run(5000);
    expect(w.player.log.slice(before).filter((l) => l.startsWith('seek') || l === 'play')).toEqual([]);
  });

  it('в конце видео не перематывает и не запускает заново', () => {
    const w = world({ startBufferMs: 0, duration: 10 });
    w.sync.setSession(session());
    w.run(20_000);
    expect(w.player.state).toBe('ended');
    expect(w.player.count('seek')).toBe(0);
    expect(w.player.count('play')).toBe(1);
  });
});

describe('WatchSync: свои нажатия и эхо', () => {
  it('своя пауза срабатывает сразу и не отменяется до ответа сервера', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(5000);
    const input = w.sync.intent('pause')!;
    expect(input.action).toBe('pause');
    expect(input.at).toBe(w.clock());
    expect(w.player.state).toBe('paused');
    w.run(2000); // сервер ещё не ответил: раньше тут видео запускалось обратно
    expect(w.player.state).toBe('paused');
    expect(w.player.count('play')).toBe(1);
    w.sync.confirm(session({ rev: 2, playing: false, position: input.position, anchorAt: input.at! }));
    w.run(5000);
    expect(w.player.state).toBe('paused');
  });

  it('пауза отстающего (подгружается после перемотки) ставится на общую позицию, а не откатывает партнёра', () => {
    const w = world({ startBufferMs: 0, seekBufferMs: 3000 });
    w.sync.setSession(session());
    w.run(10_000);
    w.player.seek(w.player.t); // подгрузка 3 с: свой плеер стоит, общее время идёт
    w.run(2500);
    const want = w.sync.wantTime();
    const input = w.sync.intent('pause')!;
    expect(Math.abs(input.position - want)).toBeLessThan(0.1);
  });

  it('пауза в синхроне ставится там, где видео у самого человека', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(10_000);
    const input = w.sync.intent('pause')!;
    expect(Math.abs(input.position - w.sync.localTime())).toBeLessThan(0.01);
  });

  it('если сервер не принял нажатие — возвращается к общему состоянию', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(5000);
    w.sync.intent('pause');
    w.sync.confirm(session()); // тот же rev: ничего не изменилось
    w.run(2000);
    expect(w.player.state).toBe('playing');
  });

  it('без ответа сервера через таймаут слушается сервера', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(5000);
    w.sync.intent('pause');
    w.run(6000);
    expect(w.player.state).toBe('playing');
  });

  it('перемотка: сразу прыгает и держит новую позицию', () => {
    const w = world({ startBufferMs: 0, seekBufferMs: 500 });
    w.sync.setSession(session());
    w.run(5000);
    const input = w.sync.intent('seek', 100)!;
    expect(w.player.log.at(-2)).toBe('seek 100.00');
    w.run(1000);
    w.sync.confirm(session({ rev: 2, position: 100, anchorAt: input.at! }));
    w.run(10_000);
    expect(w.player.t).toBeGreaterThan(108);
    expect(w.player.count('seek')).toBe(1);
  });

  it('пауза партнёра не считается своей и не отправляется обратно', () => {
    const w = world({ startBufferMs: 0 }, { detectExternal: true });
    w.sync.setSession(session());
    w.run(5000);
    w.sync.setSession(session({ rev: 2, playing: false, position: 5, anchorAt: T0 + 5000 }));
    w.run(3000);
    w.sync.setSession(session({ rev: 3, playing: true, position: 5, anchorAt: T0 + 8000 }));
    w.run(3000);
    expect(w.externals).toEqual([]);
  });

  it('пауза с экрана блокировки уходит партнёру одной командой', () => {
    const w = world({ startBufferMs: 0 }, { detectExternal: true });
    w.sync.setSession(session());
    w.run(5000);
    w.player.externalPause();
    w.run(3000);
    expect(w.externals).toHaveLength(1);
    expect(w.externals[0].action).toBe('pause');
    expect(w.player.state).toBe('paused'); // синхронизатор не запустил обратно
    w.player.externalPlay();
    w.run(1000);
    expect(w.externals.map((e) => e.action)).toEqual(['pause', 'play']);
  });

  it('без detectExternal сам плеер паузу не отправляет, а возвращает общее состояние', () => {
    const w = world({ startBufferMs: 0 });
    w.sync.setSession(session());
    w.run(5000);
    w.player.externalPause();
    w.run(3000);
    expect(w.externals).toEqual([]);
    expect(w.player.state).toBe('playing');
  });

  it('устаревшее состояние отбрасывается', () => {
    const w = world();
    expect(w.sync.setSession(session({ rev: 5 }))).toBe(true);
    expect(w.sync.setSession(session({ rev: 4, playing: false }))).toBe(false);
    expect(w.sync.getSession()?.rev).toBe(5);
    expect(w.sync.setSession(session({ id: 's2', rev: 0 }))).toBe(true);
  });

  it('во время интро нажатия игнорируются', () => {
    const w = world();
    w.sync.setSession(session({ anchorAt: T0 + 4500 }));
    expect(w.sync.intent('pause')).toBeNull();
  });
});

describe('WatchSync: часы', () => {
  it('позиция считается по серверным часам', () => {
    const w = world({ startBufferMs: 0 });
    // Часы телефона отстают от сервера на 10 с.
    w.sync.setClockOffset(10_000);
    w.sync.setSession(session({ anchorAt: T0 + 10_000 }));
    w.run(5000);
    expect(Math.abs(w.player.t - 5)).toBeLessThan(1.6);
    w.run(20_000);
    expect(Math.abs(w.player.t - 25)).toBeLessThan(0.5);
  });
});

describe('протокол', () => {
  it('applyControl ставит якорь на момент нажатия, но не дальше 3 с в прошлое и не в будущее', () => {
    const prev = { playing: true, position: 0, anchorAt: 0 };
    expect(applyControl(prev, { action: 'pause', position: 10, at: 9_500 }, 10_000)).toEqual({ playing: false, position: 10, anchorAt: 9_500 });
    expect(applyControl(prev, { action: 'play', position: 10, at: 1 }, 10_000).anchorAt).toBe(7_000);
    expect(applyControl(prev, { action: 'seek', position: 10, at: 20_000 }, 10_000)).toEqual({ playing: true, position: 10, anchorAt: 10_000 });
    expect(applyControl(prev, { action: 'seek', position: 3 }, 10_000).anchorAt).toBe(10_000);
  });

  it('isNewerWatch', () => {
    expect(isNewerWatch(null, session())).toBe(true);
    expect(isNewerWatch(session({ rev: 3 }), session({ rev: 2 }))).toBe(false);
    expect(isNewerWatch(session({ rev: 3 }), null)).toBe(true);
  });

  it('смещение часов по замеру с наименьшей задержкой', () => {
    expect(estimateClockOffset([])).toBeNull();
    expect(
      estimateClockOffset([
        { t0: 0, t1: 800, server: 5_900 }, // медленный ответ
        { t0: 1000, t1: 1100, server: 6_050 },
      ]),
    ).toBe(5_000);
  });
});
