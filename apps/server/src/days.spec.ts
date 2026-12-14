import { breakdown, daysTogether, nextMilestone, pluralDays } from '@vdvoem/shared';
import { generateInviteCode } from './couples/couples.service.js';

describe('счётчик дней', () => {
  it('считает дни по календарю', () => {
    expect(daysTogether('2024-02-14', new Date(2024, 1, 14, 23, 59))).toBe(0);
    expect(daysTogether('2024-02-14', new Date(2025, 1, 14))).toBe(366);
  });
  it('следующая отметка', () => {
    expect(nextMilestone(1037)).toEqual({ target: 1100, left: 63, progress: 0.37 });
  });
  it('склонения', () => {
    expect([1, 2, 5, 11, 21, 104].map(pluralDays)).toEqual(['день', 'дня', 'дней', 'дней', 'день', 'дня']);
    expect(breakdown(400)).toBe('1 год 1 мес');
  });
  it('код приглашения без похожих символов', () => {
    for (let i = 0; i < 200; i++) expect(generateInviteCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
});
