import { Platform } from 'react-native';
import RNCallKeep from 'react-native-callkeep';

/**
 * Системный экран звонка: CallKit на iOS и ConnectionService на Android.
 * На Android используем self-managed режим: система знает о звонке (аудиофокус,
 * гарнитура, «занято» для других звонков), а интерфейс рисуем сами.
 * Любая ошибка нативного слоя не должна ломать сам звонок, поэтому всё обёрнуто в try.
 */

type Handlers = { onAnswer: (id: string) => void; onEnd: (id: string) => void; onShowIncoming: (id: string) => void };

let ready = false;

const safe = (fn: () => void) => {
  try {
    if (ready) fn();
  } catch {
    // нативный модуль недоступен или отказал: звонок продолжается без системного экрана
  }
};

export async function setupCallKeep(h: Handlers) {
  if (ready || Platform.OS === 'web') return;
  try {
    await RNCallKeep.setup({
      ios: { appName: 'Вдвоём', supportsVideo: true, includesCallsInRecents: false },
      android: {
        alertTitle: 'Разрешите звонки',
        alertDescription: 'Чтобы звонки «Вдвоём» работали как обычные, разрешите приложению звонить',
        cancelButton: 'Не сейчас',
        okButton: 'Разрешить',
        additionalPermissions: [],
        selfManaged: true,
        foregroundService: {
          channelId: 'app.vdvoem.calls',
          channelName: 'Звонки',
          notificationTitle: 'Идёт звонок «Вдвоём»',
        },
      },
    });
    RNCallKeep.setAvailable(true);
    RNCallKeep.canMakeMultipleCalls(false);
    RNCallKeep.addEventListener('answerCall', ({ callUUID }) => h.onAnswer(callUUID.toLowerCase()));
    RNCallKeep.addEventListener('endCall', ({ callUUID }) => h.onEnd(callUUID.toLowerCase()));
    RNCallKeep.addEventListener('showIncomingCallUi', ({ callUUID }) => h.onShowIncoming(callUUID.toLowerCase()));
    ready = true;
  } catch {
    ready = false;
  }
}

export const callKeep = {
  incoming: (id: string, name: string, video: boolean) =>
    safe(() => RNCallKeep.displayIncomingCall(id, name, name, 'generic', video)),
  outgoing: (id: string, name: string, video: boolean) => safe(() => RNCallKeep.startCall(id, name, name, 'generic', video)),
  connected: (id: string) =>
    safe(() => {
      if (Platform.OS === 'ios') RNCallKeep.reportConnectedOutgoingCallWithUUID(id);
      RNCallKeep.setCurrentCallActive(id);
    }),
  answered: (id: string) => safe(() => RNCallKeep.answerIncomingCall(id)),
  /** reason: 2 — завершил собеседник, 3 — не ответили. */
  ended: (id: string, reason: 2 | 3 = 2) => safe(() => RNCallKeep.reportEndCallWithUUID(id, reason)),
  end: (id: string) => safe(() => RNCallKeep.endCall(id)),
  toForeground: () => safe(() => Platform.OS === 'android' && RNCallKeep.backToForeground()),
};
