import { z } from 'zod';
import { COMPAT_QUESTIONS, COMPAT_ROUND, WHO_QUESTIONS, WHO_ROUND } from './content.js';
import { GameError, otherOf, parse, shuffle, type Engine, type Pair } from './core.js';

/**
 * «Кто из нас?» и «Совместимость»: оба отвечают на одни и те же вопросы по отдельности.
 * Ответ партнёра открывается, только когда на вопрос ответили оба.
 */

/** Ответ в «Кто из нас?» хранится как id выбранного человека, в «Совместимости» — номер варианта. */
type Answer = string | number | null;

export interface QuizState {
  players: Pair;
  qs: number[];
  answers: Record<string, Answer[]>;
}

export type WhoPick = 'me' | 'partner';

export interface QuizQuestionView {
  text: string;
  options: string[] | null;
  /** Мой ответ: для «Кто из нас?» — me/partner, для «Совместимости» — номер варианта. */
  mine: WhoPick | number | null;
  /** Ответ партнёра, если ответили оба. */
  theirs: WhoPick | number | null;
  match: boolean | null;
}

export interface QuizView {
  questions: QuizQuestionView[];
  answeredByMe: number;
  answeredByPartner: number;
  matches: number;
  finished: boolean;
}

const WhoMove = z.object({ q: z.number().int().min(0), a: z.enum(['me', 'partner']) });
const CompatMove = z.object({ q: z.number().int().min(0), a: z.number().int().min(0).max(9) });

function makeQuiz(kind: 'who' | 'compat'): Engine<QuizState, QuizView> {
  const bankSize = kind === 'who' ? WHO_QUESTIONS.length : COMPAT_QUESTIONS.length;
  const round = kind === 'who' ? WHO_ROUND : COMPAT_ROUND;
  const heartsPerMatch = kind === 'who' ? 10 : 5;

  const isDone = (s: QuizState) => s.players.every((p) => s.answers[p]!.every((a) => a !== null));

  return {
    init(players, _by, rnd) {
      const qs = shuffle(
        Array.from({ length: bankSize }, (_, i) => i),
        rnd,
      ).slice(0, round);
      return { players, qs, answers: Object.fromEntries(players.map((p) => [p, qs.map(() => null)])) };
    },

    move(s, by, raw) {
      if (isDone(s)) throw new GameError('Игра уже закончилась');
      const partner = otherOf(s.players, by);
      let q: number;
      let value: Answer;
      if (kind === 'who') {
        const m = parse(WhoMove, raw);
        q = m.q;
        value = m.a === 'me' ? by : partner;
      } else {
        const m = parse(CompatMove, raw);
        q = m.q;
        const opts = COMPAT_QUESTIONS[s.qs[q] ?? -1]?.options;
        if (!opts || m.a >= opts.length) throw new GameError('Нет такого варианта');
        value = m.a;
      }
      const mine = s.answers[by];
      if (!mine || q >= mine.length) throw new GameError('Нет такого вопроса');
      if (mine[q] !== null) throw new GameError('Вы уже ответили на этот вопрос');
      const answers = { ...s.answers, [by]: mine.map((a, i) => (i === q ? value : a)) };
      const theirs = answers[partner]![q];
      const hearts = theirs !== null && theirs === value ? heartsPerMatch : 0;
      return { state: { ...s, answers }, hearts };
    },

    view(s, viewer) {
      const partner = otherOf(s.players, viewer);
      const rel = (a: Answer): WhoPick | number | null =>
        a === null ? null : typeof a === 'number' ? a : a === viewer ? 'me' : 'partner';
      let matches = 0;
      const questions = s.qs.map((qi, i): QuizQuestionView => {
        const mine = s.answers[viewer]![i]!;
        const theirs = s.answers[partner]![i]!;
        const both = mine !== null && theirs !== null;
        if (both && mine === theirs) matches++;
        return kind === 'who'
          ? {
              text: WHO_QUESTIONS[qi]!,
              options: null,
              mine: rel(mine),
              // Партнёр выбрал «я» — значит, он выбрал себя, то есть для меня это «partner».
              theirs: both ? rel(theirs) : null,
              match: both ? mine === theirs : null,
            }
          : {
              text: COMPAT_QUESTIONS[qi]!.q,
              options: [...COMPAT_QUESTIONS[qi]!.options],
              mine: rel(mine),
              theirs: both ? rel(theirs) : null,
              match: both ? mine === theirs : null,
            };
      });
      const count = (id: string) => s.answers[id]!.filter((a) => a !== null).length;
      return {
        questions,
        answeredByMe: count(viewer),
        answeredByPartner: count(partner),
        matches,
        finished: isDone(s),
      };
    },

    turn: () => null,
    finished: isDone,
  };
}

export const whoEngine = makeQuiz('who');
export const compatEngine = makeQuiz('compat');
