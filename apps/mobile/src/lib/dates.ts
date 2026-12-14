/** «14.02.2024» → «2024-02-14» или null, если дата некорректна или в будущем. */
export function parseRuDate(input: string): string | null {
  const m = input.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (d.getDate() !== Number(dd) || d.getMonth() !== Number(mm) - 1) return null;
  if (d.getTime() > Date.now() || Number(yyyy) < 1950) return null;
  return `${yyyy}-${mm}-${dd}`;
}

/** Маска ввода ДД.ММ.ГГГГ. */
export function maskRuDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('.');
}

export function formatRuDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
