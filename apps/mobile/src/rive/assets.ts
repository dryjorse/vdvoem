/**
 * Файлы Rive для персонажей. Пока здесь null, и приложение рисует
 * векторных персонажей (MoodSvg). Чтобы включить Rive:
 *   1. положите файл в apps/mobile/assets/rive/moods.riv
 *      (требования к файлу: apps/mobile/assets/rive/README.md);
 *   2. замените null на require('../../assets/rive/moods.riv').
 * Экраны менять не нужно.
 */
export const MOODS_RIV: number | null = null;

/** Имена внутри .riv-файла, по которым приложение управляет персонажем. */
export const MOODS_RIV_CONTRACT = {
  artboard: 'Mood',
  stateMachine: 'Mood',
  /** Number-вход: индекс статуса в MOODS (miss=0 … custom=8). */
  moodInput: 'mood',
} as const;
