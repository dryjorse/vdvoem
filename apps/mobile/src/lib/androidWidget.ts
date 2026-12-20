import { requireOptionalNativeModule } from 'expo';

/**
 * Нативный Android-виджет (modules/vdvoem-widget). Он сам ходит на сервер в фоне,
 * а приложение передаёт ему сессию и свежие данные, чтобы перерисовать его сразу.
 */
type VdvoemWidgetModule = {
  setState(
    token: string | null,
    apiUrl: string | null,
    meId: string | null,
    coupleJson: string | null,
    statusesJson: string | null,
  ): void;
  hasWidgets(): boolean;
};

/** null в вебе, в Expo Go и в сборке без модуля. */
export const AndroidWidget = requireOptionalNativeModule<VdvoemWidgetModule>('VdvoemWidget');
