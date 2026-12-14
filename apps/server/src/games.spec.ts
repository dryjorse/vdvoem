import {
  compatEngine,
  drawEngine,
  DRAW_ROUNDS,
  DRAW_WORDS,
  FLEET,
  GameError,
  normalizeGuess,
  placeFleet,
  rouletteEngine,
  SEA,
  seaEngine,
  truthEngine,
  tttEngine,
  whoEngine,
  type Pair,
  type Rnd,
} from '@vdvoem/shared';

/** Детерминированный генератор (mulberry32), чтобы тесты были повторяемыми. */
const seeded = (seed: number): Rnd => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const A = 'a';
const B = 'b';
const P: Pair = [A, B];

describe('Кто из нас?', () => {
  it('открывает ответ партнёра только когда ответили оба и даёт сердечки за совпадение', () => {
    let s = whoEngine.init(P, A, seeded(1));
    expect(s.qs).toHaveLength(5);
    s = whoEngine.move(s, A, { q: 0, a: 'me' }, seeded(1)).state;
    expect(whoEngine.view(s, B).questions[0]!.theirs).toBeNull();
    expect(whoEngine.view(s, B).answeredByPartner).toBe(1);
    // B выбирает «партнёр» — то есть тоже A. Совпадение.
    const r = whoEngine.move(s, B, { q: 0, a: 'partner' }, seeded(1));
    expect(r.hearts).toBe(10);
    expect(whoEngine.view(r.state, A).questions[0]).toMatchObject({ mine: 'me', theirs: 'me', match: true });
    expect(whoEngine.view(r.state, B).questions[0]).toMatchObject({ mine: 'partner', theirs: 'partner', match: true });
  });
  it('не даёт ответить дважды и заканчивается, когда все ответили', () => {
    let s = whoEngine.init(P, A, seeded(2));
    s = whoEngine.move(s, A, { q: 1, a: 'me' }, seeded(2)).state;
    expect(() => whoEngine.move(s, A, { q: 1, a: 'partner' }, seeded(2))).toThrow(GameError);
    for (let q = 0; q < 5; q++) {
      if (q !== 1) s = whoEngine.move(s, A, { q, a: 'me' }, seeded(2)).state;
      s = whoEngine.move(s, B, { q, a: 'me' }, seeded(2)).state;
    }
    expect(whoEngine.finished(s)).toBe(true);
    expect(whoEngine.view(s, A).matches).toBe(0);
  });
  it('совместимость проверяет номер варианта', () => {
    const s = compatEngine.init(P, A, seeded(3));
    expect(() => compatEngine.move(s, A, { q: 0, a: 9 }, seeded(3))).toThrow('Нет такого варианта');
    const s2 = compatEngine.move(compatEngine.move(s, A, { q: 0, a: 1 }, seeded(3)).state, B, { q: 0, a: 1 }, seeded(3));
    expect(s2.hearts).toBe(5);
  });
});

describe('Крестики-нолики', () => {
  it('приглашённый ходит первым, ходы по очереди, победа по линии', () => {
    let s = tttEngine.init(P, A, seeded(1));
    expect(s.turn).toBe(B);
    expect(() => tttEngine.move(s, A, { cell: 0 }, seeded(1))).toThrow('Сейчас ход партнёра');
    for (const [by, cell] of [[B, 0], [A, 3], [B, 1], [A, 4]] as const) s = tttEngine.move(s, by, { cell }, seeded(1)).state;
    expect(() => tttEngine.move(s, B, { cell: 0 }, seeded(1))).toThrow('Клетка занята');
    const r = tttEngine.move(s, B, { cell: 2 }, seeded(1));
    expect(r.state.winner).toBe(B);
    expect(r.state.line).toEqual([0, 1, 2]);
    expect(r.hearts).toBe(5);
    expect(tttEngine.view(r.state, A)).toMatchObject({ winner: 'partner', myMark: 'o', myTurn: false });
  });
});

describe('Морской бой', () => {
  it('расставляет флот без касаний', () => {
    for (let seed = 0; seed < 30; seed++) {
      const ships = placeFleet(seeded(seed));
      expect(ships.map((s) => s.length)).toEqual([...FLEET]);
      const cells = ships.flat();
      expect(new Set(cells).size).toBe(cells.length);
      for (let i = 0; i < ships.length; i++)
        for (let j = i + 1; j < ships.length; j++)
          for (const a of ships[i]!)
            for (const b of ships[j]!) {
              const dr = Math.abs(Math.floor(a / SEA) - Math.floor(b / SEA));
              const dc = Math.abs((a % SEA) - (b % SEA));
              expect(dr > 1 || dc > 1).toBe(true);
            }
    }
  });
  it('скрывает чужие корабли, попал — стреляешь ещё, промах — ход переходит', () => {
    let s = seaEngine.init(P, A, seeded(5));
    expect(() => seaEngine.move(s, B, { t: 'fire', cell: 0 }, seeded(5))).toThrow();
    s = seaEngine.move(s, A, { t: 'ready' }, seeded(5)).state;
    expect(() => seaEngine.move(s, A, { t: 'shuffle' }, seeded(5))).toThrow();
    s = seaEngine.move(s, B, { t: 'ready' }, seeded(5)).state;
    expect(s.phase).toBe('play');
    const viewB = seaEngine.view(s, B);
    expect(viewB.enemy.sunk).toEqual([]);
    expect(JSON.stringify(viewB.enemy)).not.toContain(JSON.stringify(s.ships[A]![0]));
    const target = s.ships[A]!.find((sh) => sh.length === 1)![0]!;
    const hit = seaEngine.move(s, B, { t: 'fire', cell: target }, seeded(5));
    expect(hit.state.turn).toBe(B);
    expect(hit.state.last).toMatchObject({ hit: true, sunk: true });
    const around = seaEngine.view(hit.state, B).enemy.around;
    expect(around.length).toBeGreaterThan(0);
    expect(() => seaEngine.move(hit.state, B, { t: 'fire', cell: around[0]! }, seeded(5))).toThrow('пусто');
    const occupied = new Set(s.ships[A]!.flat().concat(around));
    const miss = [...Array(SEA * SEA).keys()].find((c) => !occupied.has(c))!;
    expect(seaEngine.move(hit.state, B, { t: 'fire', cell: miss }, seeded(5)).state.turn).toBe(A);
  });
  it('побеждает тот, кто потопил весь флот', () => {
    let s = seaEngine.init(P, A, seeded(7));
    s = seaEngine.move(seaEngine.move(s, A, { t: 'ready' }, seeded(7)).state, B, { t: 'ready' }, seeded(7)).state;
    let hearts = 0;
    for (const cell of s.ships[A]!.flat()) {
      const r = seaEngine.move(s, B, { t: 'fire', cell }, seeded(7));
      s = r.state;
      hearts += r.hearts ?? 0;
    }
    expect(s.phase).toBe('over');
    expect(seaEngine.view(s, A).winner).toBe('partner');
    expect(hearts).toBe(10);
  });
});

describe('Рисуй и угадывай', () => {
  const stroke = { c: '#3A1D3F', w: 6, p: [0, 0, 500, 500] } as const;
  it('прячет слово от отгадывающего и засчитывает ответ без учёта регистра и ё', () => {
    let s = drawEngine.init(P, A, seeded(1));
    expect(drawEngine.view(s, A).word).toBe(DRAW_WORDS[s.word]);
    expect(drawEngine.view(s, B).word).toBeNull();
    expect(() => drawEngine.move(s, B, { t: 'stroke', s: stroke }, seeded(1))).toThrow('рисует партнёр');
    s = drawEngine.move(s, A, { t: 'stroke', s: stroke }, seeded(1)).state;
    expect(drawEngine.view(s, B).strokes).toHaveLength(1);
    expect(drawEngine.move(s, B, { t: 'guess', text: 'точно не то' }, seeded(1)).state.phase).toBe('drawing');
    const word = DRAW_WORDS[s.word]!;
    const r = drawEngine.move(s, B, { t: 'guess', text: ` ${word.toUpperCase().replace(/е/g, 'ё')}! ` }, seeded(1));
    expect(r.state.phase).toBe('revealed');
    expect(r.hearts).toBe(10);
    s = drawEngine.move(r.state, A, { t: 'next' }, seeded(1)).state;
    expect(s.drawer).toBe(B);
    expect(s.strokes).toEqual([]);
  });
  it('заканчивается после всех раундов', () => {
    let s = drawEngine.init(P, A, seeded(2));
    for (let i = 0; i < DRAW_ROUNDS; i++) {
      s = drawEngine.move(s, A, { t: 'giveup' }, seeded(2)).state;
      s = drawEngine.move(s, B, { t: 'next' }, seeded(2)).state;
    }
    expect(drawEngine.finished(s)).toBe(true);
    expect(new Set(s.used).size).toBe(s.used.length);
  });
  it('нормализует ответ', () => expect(normalizeGuess('Ёлка!')).toBe('елка'));
});

describe('Правда или действие', () => {
  it('ход переходит после выполнения, сердечки за выполненное', () => {
    let s = truthEngine.init(P, A, seeded(1));
    expect(s.turn).toBe(B);
    expect(() => truthEngine.move(s, B, { t: 'done' }, seeded(1))).toThrow();
    s = truthEngine.move(s, B, { t: 'pick', type: 'dare' }, seeded(1)).state;
    expect(truthEngine.view(s, A).card?.type).toBe('dare');
    const r = truthEngine.move(s, B, { t: 'done' }, seeded(1));
    expect(r.hearts).toBe(2);
    expect(r.state.turn).toBe(A);
    expect(truthEngine.view(r.state, B).doneByMe).toBe(1);
  });
});

describe('Свидание-рулетка', () => {
  it('крутит в выбранной категории и сохраняет избранное', () => {
    let s = rouletteEngine.init(P, A, seeded(1));
    for (let i = 0; i < 20; i++) {
      s = rouletteEngine.move(s, A, { t: 'spin', cat: 'home' }, seeded(i)).state;
      expect(rouletteEngine.view(s, B).current).toMatchObject({ cat: 'home', byMe: false });
    }
    const idx = s.current!.idx;
    s = rouletteEngine.move(s, B, { t: 'fav', idx }, seeded(1)).state;
    expect(rouletteEngine.view(s, A).favorites.map((f) => f.idx)).toEqual([idx]);
    s = rouletteEngine.move(s, A, { t: 'fav', idx }, seeded(1)).state;
    expect(s.favorites).toEqual([]);
  });
});
