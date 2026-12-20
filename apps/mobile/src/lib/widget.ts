import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { daysTogether, MOOD_META, MOODS, type CoupleDto, type Mood, type StatusDto } from '@vdvoem/shared';
import PartnerWidget from '../widgets/PartnerWidget';
import { EMPTY_WIDGET, type PartnerWidgetProps } from '../widgets/types';
import { keys, queryClient } from './queryClient';
import { AndroidWidget } from './androidWidget';
import { api } from './api';
import { API_URL } from './config';
import { useSession } from './session';

/** PNG персонажей для виджета (виджет не умеет рисовать анимированный SVG). */
const MOOD_PNG: Record<Mood, number> = {
  miss: require('../../assets/widget-moods/miss.png'),
  love: require('../../assets/widget-moods/love.png'),
  home: require('../../assets/widget-moods/home.png'),
  work: require('../../assets/widget-moods/work.png'),
  think: require('../../assets/widget-moods/think.png'),
  sleep: require('../../assets/widget-moods/sleep.png'),
  hungry: require('../../assets/widget-moods/hungry.png'),
  busy: require('../../assets/widget-moods/busy.png'),
  custom: require('../../assets/widget-moods/custom.png'),
};

let imagesReady: Promise<Record<Mood, string> | null> | null = null;

/** Копирует картинки персонажей в общую с виджетом папку (один раз за запуск). */
function moodImages(): Promise<Record<Mood, string> | null> {
  imagesReady ??= (async () => {
    if (!widgetsDirectory) return null;
    const dir = new Directory(widgetsDirectory, 'moods');
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const out = {} as Record<Mood, string>;
    for (const m of MOODS) {
      const target = new File(dir, `${m}.png`);
      if (!target.exists) {
        const asset = await Asset.fromModule(MOOD_PNG[m]).downloadAsync();
        new File(asset.localUri!).copy(target);
      }
      out[m] = target.uri;
    }
    return out;
  })().catch(() => {
    imagesReady = null;
    return null;
  });
  return imagesReady;
}

const hhmm = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return sameDay ? `в ${t}` : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} в ${t}`;
};
const statusText = (s: StatusDto) => s.text || MOOD_META[s.mood].label;

function buildProps(at: Date, images: Record<Mood, string> | null): PartnerWidgetProps {
  const me = useSession.getState().me;
  const couple = queryClient.getQueryData<CoupleDto | null>(keys.couple);
  if (!me || !couple?.partner) return EMPTY_WIDGET;
  const statuses = queryClient.getQueryData<StatusDto[]>(keys.statuses) ?? [];
  const partner = statuses.find((s) => s.userId === couple.partner!.id);
  const mine = statuses.find((s) => s.userId === me.id);
  const days = couple.startedOn ? daysTogether(couple.startedOn, at) : null;
  return {
    partnerName: couple.partner.name,
    partnerStatus: partner ? statusText(partner) : 'Ещё не выбрал(а) статус',
    partnerImage: partner && images ? images[partner.mood] : '',
    partnerTime: partner ? hhmm(partner.updatedAt) : '',
    days: days === null ? '' : days.toLocaleString('ru-RU'),
    myStatus: mine ? statusText(mine) : '',
    myImage: mine && images ? images[mine.mood] : '',
    empty: false,
  };
}

let last = '';

/**
 * Android: отдать нативному виджету сессию и данные. Он рисует их сам (свои шрифты, дни считает
 * по текущей дате) и раз в 15 минут сам обновляет статус с сервера, даже когда приложение закрыто.
 */
function syncAndroidWidget() {
  if (!AndroidWidget) return;
  const { ready, token, me } = useSession.getState();
  // Сессия ещё читается из SecureStore: не «выходим» из виджета на старте.
  if (!ready) return;
  const couple = queryClient.getQueryData<CoupleDto | null>(keys.couple);
  const statuses = queryClient.getQueryData<StatusDto[]>(keys.statuses);
  // Пока что-то не загрузилось, не затираем то, что виджет уже показывает.
  if (token && me && (couple === undefined || (couple?.partner && statuses === undefined))) return;
  // Без кэша «то же самое уже отправляли»: фоновая задача могла поменять состояние виджета сама
  // (например, сбросить истёкший вход), и вызов дешёвый — работает вне JS-потока.
  const done = token && me
    ? AndroidWidget.setState(token, API_URL, me.id, JSON.stringify(couple ?? null), JSON.stringify(statuses ?? []))
    : AndroidWidget.setState(null, null, null, null, null);
  done.catch(() => {});
  if (token && me) void registerPush(token);
}

let pushRegisteredFor = '';
let pushRetryAt = 0;

/**
 * Отдать серверу токен FCM, чтобы смена статуса партнёра сразу обновляла виджет (тихий push).
 * Раз за запуск на каждый вход; без Firebase в сборке токена нет, и ничего не происходит.
 */
async function registerPush(sessionToken: string) {
  // Старая нативная часть (обновился только JS) не умеет getPushToken.
  if (typeof AndroidWidget?.getPushToken !== 'function' || pushRegisteredFor === sessionToken) return;
  if (Date.now() < pushRetryAt) return;
  pushRegisteredFor = sessionToken;
  try {
    const pushToken = await AndroidWidget.getPushToken();
    if (pushToken && useSession.getState().token === sessionToken) await api.setPushToken(pushToken);
  } catch {
    // Нет сети или Google Play: попробуем при синхронизации не раньше чем через минуту.
    pushRegisteredFor = '';
    pushRetryAt = Date.now() + 60_000;
  }
}

/** Обновить виджет. На iOS заодно планируем смену счётчика дней в ближайшие полуночи. */
export async function syncWidget() {
  if (Platform.OS === 'android') {
    try {
      syncAndroidWidget();
    } catch {
      // виджет не установлен или модуль недоступен: приложение работает дальше
    }
    return;
  }
  try {
    const images = await moodImages();
    const now = new Date();
    const props = buildProps(now, images);
    const key = JSON.stringify(props);
    if (key === last) return;
    last = key;
    if (Platform.OS === 'ios' && !props.empty) {
      const entries = [{ date: now, props }];
      for (let i = 1; i <= 7; i++) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
        entries.push({ date: d, props: buildProps(d, images) });
      }
      PartnerWidget.updateTimeline(entries);
    } else {
      PartnerWidget.updateSnapshot(props);
    }
  } catch {
    // виджет не добавлен на экран или система отказала: приложение работает дальше
  }
}

/** Держит виджет в актуальном состоянии, пока приложение запущено. */
export function useWidgetSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(syncWidget, 400);
    };
    const unsubQuery = queryClient.getQueryCache().subscribe((e) => {
      const k = e.query.queryKey[0];
      if (k === keys.couple[0] || k === keys.statuses[0]) schedule();
    });
    const unsubSession = useSession.subscribe(schedule);
    // При уходе в фон — последнее обновление, при возвращении — пересчёт «сколько дней».
    const app = AppState.addEventListener('change', schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      unsubQuery();
      unsubSession();
      app.remove();
    };
  }, []);
}
