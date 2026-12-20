import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import type { Attach } from '../../lib/queries';
import { stopVoice } from '../../lib/voicePlayer';
import { colors, fonts, gradients } from '../../theme';
import { IconSend, IconTrash } from '../icons';
import { Text } from '../text';
import { LinearGradient } from 'expo-linear-gradient';
import { formatDuration } from './Attachment';

/** Голос: моно AAC 64 кбит/с — ~0,5 МБ в минуту, речь звучит чисто. */
const VOICE: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  android: { ...RecordingPresets.HIGH_QUALITY.android, outputFormat: 'mpeg4', audioEncoder: 'aac' },
};

const MAX_MS = 10 * 60_000;
const BARS = 48;

/** Громкость в дБ (−60…0) → 0…1. */
const level = (db?: number) => (db == null ? 0 : Math.max(0, Math.min(1, (db + 55) / 50)));

/** Сжать записанные уровни до BARS значений (максимум в каждом отрезке). */
function compress(levels: number[]): number[] {
  if (!levels.length) return [];
  const out: number[] = [];
  for (let i = 0; i < BARS; i++) {
    const from = Math.floor((i * levels.length) / BARS);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / BARS));
    out.push(Math.max(...levels.slice(from, to)));
  }
  return out;
}

function RedDot() {
  const o = useSharedValue(1);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.25, { duration: 600 }), -1, true);
  }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#E5484D' }, st]} />;
}

interface Props {
  onDone: (a: Attach) => void;
  onCancel: () => void;
  onError: (text: string) => void;
}

/**
 * Запись голосового: начинается сразу при появлении. Слева — удалить, справа — отправить.
 * Пока идёт запись, видно время и живую волну.
 */
export function VoiceRecorder({ onDone, onCancel, onError }: Props) {
  const recorder = useAudioRecorder(VOICE);
  const [ms, setMs] = useState(0);
  const [live, setLive] = useState<number[]>([]);
  const levels = useRef<number[]>([]);
  const started = useRef(false);
  const finished = useRef(false);

  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  useEffect(() => {
    // Компонент могут убрать, пока ждём разрешение или микрофон: после каждого await проверяем, что запись ещё нужна.
    let alive = true;
    finished.current = false;
    started.current = false;
    const wanted = () => alive && !finished.current;
    (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!wanted()) return;
      if (!perm.granted) {
        onError('Разрешите доступ к микрофону, чтобы записывать голосовые');
        return onCancel();
      }
      stopVoice();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!wanted()) return;
      await recorder.prepareToRecordAsync();
      if (!wanted()) return;
      recorder.record();
      started.current = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      timer.current = setInterval(() => {
        const st = recorder.getStatus();
        const l = level(st.metering);
        levels.current.push(l);
        setLive((x) => [...x.slice(-27), l]);
        setMs(st.durationMillis);
        if (st.durationMillis >= MAX_MS) void finish(true);
      }, 100);
    })().catch(() => {
      if (!wanted()) return;
      onError('Не получилось включить микрофон');
      onCancel();
    });
    // Свернули приложение — запись отменяем, микрофон не остаётся включённым в фоне.
    const appState = AppState.addEventListener('change', (st) => {
      // Только настоящий уход в фон после начала записи: окно разрешения и шторка дают «inactive».
      if (st === 'background' && started.current) void finish(false);
    });
    return () => {
      alive = false;
      appState.remove();
      clearInterval(timer.current);
      // Ушли с экрана посреди записи — просто останавливаем.
      if (started.current && !finished.current) recorder.stop().catch(() => undefined);
      finished.current = true;
      setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function finish(send: boolean) {
    if (finished.current) return;
    finished.current = true;
    clearInterval(timer.current);
    if (!started.current) return onCancel();
    const duration = recorder.getStatus().durationMillis || ms;
    await recorder.stop().catch(() => undefined);
    await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    const uri = recorder.uri;
    if (!send) return onCancel();
    if (!uri || duration < 1000) {
      onError('Слишком коротко: запишите хотя бы секунду');
      return onCancel();
    }
    const web = Platform.OS === 'web';
    let blob: Blob | undefined;
    if (web) blob = await (await fetch(uri)).blob();
    const mime = web ? blob?.type || 'audio/webm' : 'audio/mp4';
    const ext = mime.includes('webm') ? 'webm' : mime.includes('ogg') ? 'ogg' : 'm4a';
    onDone({
      file: { uri, name: `voice-${Date.now()}.${ext}`, mimeType: mime.split(';')[0], file: blob },
      kind: 'voice',
      size: blob?.size ?? 0,
      durationMs: duration,
      waveform: compress(levels.current),
    });
  }

  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Удалить запись"
        onPress={() => void finish(false)}
        hitSlop={6}
        style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border }}
      >
        <IconTrash size={22} color={colors.accent} />
      </Pressable>
      <View
        accessible
        accessibilityLabel={`Идёт запись, ${formatDuration(ms)}`}
        style={{
          flex: 1,
          minHeight: 48,
          borderRadius: 24,
          backgroundColor: colors.surface,
          borderWidth: 1.5,
          borderColor: colors.accent,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
        }}
      >
        <RedDot />
        <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.text, width: 44 }}>{formatDuration(ms)}</Text>
        <View style={{ flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' }}>
          {live.map((v, i) => (
            <View key={i} style={{ width: 3, height: Math.max(3, 4 + v * 22), borderRadius: 2, backgroundColor: colors.accent, opacity: 0.4 + v * 0.6 }} />
          ))}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Отправить голосовое" onPress={() => void finish(true)} style={{ borderRadius: 24 }}>
        <LinearGradient colors={gradients.accent} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }}>
          <IconSend size={20} color="#FFFFFF" />
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}
