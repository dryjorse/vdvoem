/** Сколько полных дней прошло с даты YYYY-MM-DD (по локальному календарю). */
export function daysTogether(startedOn: string, now: Date = new Date()): number {
  const [y, m, d] = startedOn.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - start) / 86_400_000));
}

/** Следующая «круглая» дата: каждые 100 дней. */
export function nextMilestone(days: number): { target: number; left: number; progress: number } {
  const target = (Math.floor(days / 100) + 1) * 100;
  return { target, left: target - days, progress: (days % 100) / 100 };
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export function pluralDays(n: number): string {
  return plural(n, 'день', 'дня', 'дней');
}

/** «1 год 3 мес» для подписи под счётчиком. */
export function breakdown(days: number): string {
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30.4);
  const parts: string[] = [];
  if (years) parts.push(`${years} ${plural(years, 'год', 'года', 'лет')}`);
  parts.push(`${months} мес`);
  return parts.join(' ');
}
