export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Доброй ночи,';
  if (h < 12) return 'Доброе утро,';
  if (h < 18) return 'Добрый день,';
  return 'Добрый вечер,';
}

/** «только что», «5 мин назад», «2 ч назад», «вчера», «12.03». */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'только что';
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  if (s < 172800) return 'вчера';
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Пока вопросы локальные; позже переедут на сервер вместе с ответами пары.
const QUESTIONS = [
  'Какое ваше самое смешное совместное воспоминание?',
  'Куда бы вы хотели поехать вдвоём следующим летом?',
  'Какая песня напоминает тебе о нас?',
  'Что тебя во мне удивило в первый месяц?',
  'Какой идеальный выходной вы бы провели вместе?',
  'Какую нашу традицию ты любишь больше всего?',
  'Что бы ты хотел(а) попробовать вместе впервые?',
];
export function questionOfDay(d = new Date()): string {
  const day = Math.floor(d.getTime() / 86_400_000);
  return QUESTIONS[day % QUESTIONS.length];
}
