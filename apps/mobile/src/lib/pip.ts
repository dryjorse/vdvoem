import ExpoPip from 'expo-pip';
import { Platform } from 'react-native';

/**
 * Картинка в картинке на Android: в маленькое окно уходит весь экран плеера,
 * поэтому плеер в этом режиме прячет всё, кроме видео. На iOS PiP умеет только
 * нативный видеоплеер (VideoView), он включается в FileSurface.
 */
export const pip = {
  available: () => Platform.OS === 'android' && safe(() => ExpoPip.isAvailable(), false),
  /** Автоматически уходить в PiP, когда человек сворачивает приложение. */
  setAuto: (on: boolean) =>
    Platform.OS === 'android' && safe(() => ExpoPip.setPictureInPictureParams({ autoEnterEnabled: on, width: 16, height: 9, seamlessResizeEnabled: true }), undefined),
  enter: () => Platform.OS === 'android' && safe(() => ExpoPip.enterPipMode({ width: 16, height: 9 }), undefined),
  useIsInPip: (): boolean => (Platform.OS === 'android' ? ExpoPip.useIsInPip().isInPipMode : false),
};

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}
