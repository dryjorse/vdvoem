/** Статусы-настроения. Каждому соответствует анимированный персонаж. */
export const MOODS = [
  'miss',
  'love',
  'home',
  'work',
  'think',
  'sleep',
  'hungry',
  'busy',
  'custom',
] as const;

export type Mood = (typeof MOODS)[number];

export const MOOD_META: Record<Mood, { label: string; color: string; body: string }> = {
  miss: { label: 'Скучаю', color: '#FF6F91', body: '#FFB3C7' },
  love: { label: 'Люблю', color: '#D63A62', body: '#FF8FA8' },
  home: { label: 'Еду домой', color: '#FF7A59', body: '#FFB08C' },
  work: { label: 'На работе', color: '#FFB547', body: '#FFD27A' },
  think: { label: 'Думаю о тебе', color: '#C9A7FF', body: '#C9A7FF' },
  sleep: { label: 'Сплю', color: '#7B6CD9', body: '#9C8CF0' },
  hungry: { label: 'Голодный', color: '#E0892B', body: '#FFC07A' },
  busy: { label: 'Занят', color: '#3BB273', body: '#8FE3C8' },
  custom: { label: 'Свой статус', color: '#FF7A59', body: '#FFD3C2' },
};
