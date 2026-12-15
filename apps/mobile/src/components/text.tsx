import type { ComponentProps } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';

/**
 * Насколько текст может вырасти от системной настройки «Размер шрифта».
 * Без ограничения на Android с крупным шрифтом подписи вылезают из кнопок и карточек;
 * 1.3 оставляет текст заметно крупнее для тех, кому это нужно, но вёрстка не ломается.
 */
export const MAX_FONT_SCALE = 1.3;

/** Text из react-native с ограничением масштаба шрифта. Используйте его вместо исходного. */
export function Text(props: ComponentProps<typeof RNText>) {
  return <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
}

/** TextInput из react-native с ограничением масштаба шрифта. */
export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
}
