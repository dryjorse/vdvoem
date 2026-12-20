import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { REACTIONS, type WatchControlInput } from '@vdvoem/shared';
import { useWatchProgress } from '../../lib/useWatchSync';
import { getSocket } from '../../lib/realtime';
import { colors, fonts } from '../../theme';
import { Text } from '../text';
import { Tap } from '../ui';
import { REACTION_EMOJI } from './Reactions';

/**
 * Управление совместным просмотром поверх видео, как в нормальных видеоплеерах:
 * касание показывает/прячет панель, двойное касание слева/справа — перемотка на 10 с,
 * полоса с ползунком, который можно тянуть. Всё действует сразу у обоих через control().
 */

export type Control = (a: WatchControlInput['action'], position?: number) => void;

export function fmtTime(t: number) {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const HIDE_AFTER_MS = 3200;
const SKIP_S = 10;

/* ---------- Иконки ---------- */

const W = '#FFFFFF';
type IP = { size?: number; color?: string };
const IconPlayFill = ({ size = 28, color = colors.accent }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Path d="M8 5.5v13l11-6.5z" fill={color} />
  </Svg>
);
const IconPauseFill = ({ size = 26, color = colors.accent }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <Rect x={6} y={5} width={4} height={14} rx={1.5} fill={color} />
    <Rect x={14} y={5} width={4} height={14} rx={1.5} fill={color} />
  </Svg>
);
const IconSkip = ({ dir, size = 24 }: { dir: -1 | 1; size?: number }) => (
  <View style={{ width: size + 6, height: size + 6, alignItems: 'center', justifyContent: 'center' }}>
    <Svg width={size + 6} height={size + 6} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {dir < 0 ? <Path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" /> : <Path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5" />}
    </Svg>
    <Text style={{ position: 'absolute', top: (size + 6) / 2 - 6, fontFamily: fonts.extrabold, fontSize: 9, color: W }}>{SKIP_S}</Text>
  </View>
);
export const IconExpand = ({ size = 20 }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <Path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Svg>
);
export const IconShrink = ({ size = 20 }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <Path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
  </Svg>
);
export const IconPip = ({ size = 20 }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <Rect x={3} y={5} width={18} height={14} rx={2} />
    <Rect x={12} y={12} width={7} height={5} rx={1} fill={W} />
  </Svg>
);
export const IconClose = ({ size = 18 }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={2.4} strokeLinecap="round" aria-hidden>
    <Path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);
export const IconDown = ({ size = 20 }: IP) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={W} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <Path d="M6 9l6 6 6-6" />
  </Svg>
);

/** Круглая полупрозрачная кнопка поверх видео. */
export function GlassButton({
  label,
  onPress,
  children,
  size = 44,
  style,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: 'rgba(18,10,22,0.45)', alignItems: 'center', justifyContent: 'center' }, style]}
    >
      {children}
    </Tap>
  );
}

function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    // В браузере react-native-web всегда отвечает «диктор включён» — там не спрашиваем.
    if (Platform.OS === 'web') return;
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

/* ---------- Отложенная позиция после перемотки ---------- */

/**
 * После перемотки показываем новую позицию сразу, не дожидаясь ответа сервера:
 * иначе ползунок на долю секунды прыгает назад и только потом вперёд.
 */
function useDisplayTime() {
  const { time, duration, playing } = useWatchProgress();
  const [pending, setPending] = useState<{ t: number; at: number } | null>(null);
  useEffect(() => {
    if (!pending) return;
    if (Math.abs(time - pending.t) < 1.5) return setPending(null);
    const id = setTimeout(() => setPending(null), Math.max(0, 2500 - (Date.now() - pending.at)));
    return () => clearTimeout(id);
  }, [time, pending]);
  const mark = useCallback((t: number) => setPending({ t, at: Date.now() }), []);
  return { time: pending ? pending.t : time, duration: duration ?? 0, playing, mark };
}

/* ---------- Полоса прогресса ---------- */

const Scrubber = memo(function Scrubber({
  time,
  duration,
  onSeek,
  onActivity,
  drag,
  setDrag,
}: {
  time: number;
  duration: number;
  onSeek: (t: number) => void;
  onActivity: () => void;
  drag: number | null;
  setDrag: (t: number | null) => void;
}) {
  const [w, setW] = useState(0);
  const grow = useSharedValue(0);
  const can = duration > 0 && w > 0;
  const at = (x: number) => Math.max(0, Math.min(1, x / w)) * duration;

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .enabled(can)
      .minDistance(0)
      .hitSlop({ top: 14, bottom: 14 })
      .onBegin((e) => {
        grow.value = withTiming(1, { duration: 120 });
        setDrag(at(e.x));
        onActivity();
      })
      .onUpdate((e) => {
        setDrag(at(e.x));
        onActivity();
      })
      .onEnd((e) => {
        onSeek(at(e.x));
      })
      .onFinalize(() => {
        grow.value = withTiming(0, { duration: 180 });
        setDrag(null);
      });
    return pan;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, w, duration, onSeek, onActivity, setDrag]);

  const shown = drag ?? time;
  const pct = duration > 0 ? Math.min(1, shown / duration) : 0;
  const knob = useAnimatedStyle(() => ({ transform: [{ scale: 1 + grow.value * 0.45 }] }));
  const track = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + grow.value * 0.6 }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Позиция просмотра"
        accessibilityValue={{ text: `${fmtTime(shown)} из ${duration ? fmtTime(duration) : 'неизвестно'}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onSeek(Math.max(0, time + (e.nativeEvent.actionName === 'increment' ? SKIP_S : -SKIP_S)))}
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        style={{ height: 28, justifyContent: 'center' }}
      >
        <Animated.View style={[{ height: 4, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden' }, track]}>
          <LinearGradient colors={[colors.coral, '#FF7AA8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${pct * 100}%`, height: '100%' }} />
        </Animated.View>
        {can && (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: pct * w - 7, top: 7, width: 14, height: 14, borderRadius: 7, backgroundColor: W, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4, elevation: 3 }, knob]} />
        )}
        {drag != null && (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: 30, left: Math.max(0, Math.min(w - 64, pct * w - 32)), width: 64, alignItems: 'center' }}>
            <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: 'rgba(18,10,22,0.85)' }}>
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: W }}>{fmtTime(drag)}</Text>
            </View>
          </View>
        )}
      </View>
    </GestureDetector>
  );
});

/* ---------- Вспышка при двойном касании ---------- */

function SkipFlash({ side, n }: { side: -1 | 1; n: number }) {
  const o = useSharedValue(0);
  useEffect(() => {
    if (!n) return;
    o.value = withSequence(withTiming(1, { duration: 120 }), withTiming(0, { duration: 650, easing: Easing.in(Easing.quad) }));
  }, [n, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', top: 0, bottom: 0, width: '38%', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.10)' },
        side < 0 ? { left: 0, borderTopRightRadius: 999, borderBottomRightRadius: 999 } : { right: 0, borderTopLeftRadius: 999, borderBottomLeftRadius: 999 },
        a,
      ]}
    >
      <IconSkip dir={side} size={26} />
      <Text style={{ marginTop: 4, fontFamily: fonts.extrabold, fontSize: 12, color: W }}>
        {side < 0 ? `−${SKIP_S} с` : `+${SKIP_S} с`}
      </Text>
    </Animated.View>
  );
}

/* ---------- Плашка партнёра ---------- */

export function PartnerPill({ name, online, playing, audio }: { name: string; online: boolean; playing: boolean; audio?: boolean }) {
  const line = !online ? 'не в сети' : playing ? (audio ? 'слушает синхронно' : 'смотрит синхронно') : 'на паузе вместе с вами';
  return (
    <View
      accessible
      accessibilityLabel={`${name}: ${line}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 12, paddingVertical: 4, borderRadius: 24, backgroundColor: 'rgba(18,10,22,0.5)', alignSelf: 'flex-start' }}
    >
      <LinearGradient colors={['#C9A7FF', '#FF7AA8']} style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: '#3A1D3F' }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
      </LinearGradient>
      <View>
        <Text numberOfLines={1} style={{ fontFamily: fonts.extrabold, fontSize: 12, color: W, maxWidth: 160 }}>
          {name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: online ? '#5EE09A' : 'rgba(255,255,255,0.45)' }} />
          <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: '#E3C6D3' }}>{line}</Text>
        </View>
      </View>
    </View>
  );
}

/* ---------- Реакции ---------- */

export const ReactionBar = memo(function ReactionBar({ compact, onActivity }: { compact?: boolean; onActivity?: () => void }) {
  const size = compact ? 40 : 48;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: compact ? 6 : 10 }}>
      {REACTIONS.map((k) => (
        <Tap
          key={k}
          accessibilityRole="button"
          accessibilityLabel={`Реакция ${k}`}
          onPress={() => {
            onActivity?.();
            getSocket()?.emit('watch:react', { kind: k, position: useWatchProgress.getState().time });
          }}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: compact ? 'rgba(18,10,22,0.45)' : 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: compact ? 20 : 24 }}>{REACTION_EMOJI[k]}</Text>
        </Tap>
      ))}
    </View>
  );
});

/* ---------- Оверлей ---------- */

export function PlayerOverlay({
  control,
  fullscreen,
  pinned,
  top,
  bottomRight,
  bottomBelow,
  bare,
}: {
  control: Control;
  /** Без затемнения и касаний по фону: панель под обложкой трека. */
  bare?: boolean;
  fullscreen: boolean;
  /** Не прятать панель (музыка: смотреть не на что, кнопки нужны всегда). */
  pinned?: boolean;
  /** Верхняя строка: в полном экране — плашка партнёра, название, выход. */
  top?: ReactNode;
  /** Кнопки справа от времени (полный экран, картинка в картинке). */
  bottomRight?: ReactNode;
  /** Строка под полосой (реакции в полноэкранном режиме). */
  bottomBelow?: ReactNode;
}) {
  const { time, duration, playing, mark } = useDisplayTime();
  const [shown, setShown] = useState(true);
  const [drag, setDrag] = useState<number | null>(null);
  const reader = useScreenReader();
  const [flash, setFlash] = useState<{ side: -1 | 1; n: number }>({ side: 1, n: 0 });
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const widthRef = useRef(0);
  const fade = useSharedValue(1);

  // С экранным диктором панель не прячем: иначе до кнопок не добраться.
  const visible = pinned || reader || shown || !playing;
  // Объявлено до жестов: плагин worklets захватывает переменные колбэков жестов при их создании.
  const shownRef = useRef(visible);
  shownRef.current = visible;

  useEffect(() => {
    fade.value = withTiming(visible ? 1 : 0, { duration: visible ? 180 : 320 });
  }, [visible, fade]);

  // Пока играет, панель сама прячется через несколько секунд без касаний.
  const arm = useCallback(() => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShown(false), HIDE_AFTER_MS);
  }, []);
  const activity = useCallback(() => {
    setShown(true);
    arm();
  }, [arm]);
  useEffect(() => {
    if (playing) arm();
    return () => clearTimeout(hideTimer.current);
  }, [playing, arm]);

  const now = () => useWatchProgress.getState().time;
  const seekTo = useCallback(
    (t: number, show = true) => {
      const d = useWatchProgress.getState().duration;
      const target = Math.max(0, d ? Math.min(t, d - 0.5) : t);
      mark(target);
      control('seek', target);
      if (show) activity();
    },
    [control, mark, activity],
  );
  const toggle = () => {
    control(useWatchProgress.getState().playing ? 'pause' : 'play');
    activity();
  };

  const taps = useMemo(() => {
    const double = Gesture.Tap()
      .runOnJS(true)
      .numberOfTaps(2)
      .maxDelay(260)
      .onEnd((e, ok) => {
        if (!ok) return;
        const side: -1 | 1 = e.x < widthRef.current / 2 ? -1 : 1;
        setFlash((f) => ({ side, n: f.n + 1 }));
        // Как в YouTube: двойное касание перематывает и убирает панель, чтобы не мешала смотреть.
        clearTimeout(hideTimer.current);
        setShown(false);
        seekTo(now() + side * SKIP_S, false);
      });
    const single = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_e, ok) => {
        if (!ok) return;
        if (shownRef.current) {
          clearTimeout(hideTimer.current);
          setShown(false);
        } else {
          setShown(true);
          arm();
        }
      });
    return Gesture.Exclusive(double, single);
  }, [seekTo, arm]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const lineStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const big = fullscreen ? 72 : 64;

  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => (widthRef.current = e.nativeEvent.layout.width)}>
      {!bare && (
        <GestureDetector gesture={taps}>
          <View collapsable={false} accessible accessibilityRole="button" accessibilityLabel="Показать или скрыть управление" style={StyleSheet.absoluteFill} />
        </GestureDetector>
      )}
      {!bare && <SkipFlash side={flash.side} n={flash.n} />}
      {/* Когда панель спрятана, внизу остаётся тонкая полоска прогресса. */}
      {!bare && (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.2)' }, lineStyle]}>
          <View style={{ width: `${pct}%`, height: '100%', backgroundColor: colors.coral }} />
        </Animated.View>
      )}

      <Animated.View pointerEvents={visible ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, fadeStyle]}>
        {!bare && <LinearGradient
          pointerEvents="none"
          colors={['rgba(18,10,22,0.6)', 'rgba(18,10,22,0)', 'rgba(18,10,22,0)', 'rgba(18,10,22,0.82)']}
          locations={[0, 0.3, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />}
        {top && (
          <View pointerEvents="box-none" style={{ position: 'absolute', top: fullscreen ? 14 : 10, left: fullscreen ? 20 : 12, right: fullscreen ? 20 : 12 }}>
            {top}
          </View>
        )}

        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: fullscreen ? 44 : 30 }}>
            <GlassButton label={`Назад на ${SKIP_S} секунд`} size={fullscreen ? 54 : 48} onPress={() => seekTo(now() - SKIP_S)}>
              <IconSkip dir={-1} />
            </GlassButton>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Пауза для обоих' : 'Продолжить для обоих'}
              onPress={toggle}
              style={{ width: big, height: big, borderRadius: big / 2, backgroundColor: 'rgba(255,255,255,0.96)', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
            >
              {playing ? <IconPauseFill size={fullscreen ? 30 : 26} /> : <View style={{ marginLeft: 3 }}><IconPlayFill size={fullscreen ? 32 : 28} /></View>}
            </Tap>
            <GlassButton label={`Вперёд на ${SKIP_S} секунд`} size={fullscreen ? 54 : 48} onPress={() => seekTo(now() + SKIP_S)}>
              <IconSkip dir={1} />
            </GlassButton>
          </View>
        </View>

        <View pointerEvents="box-none" style={{ position: 'absolute', left: fullscreen ? 20 : 12, right: fullscreen ? 20 : 12, bottom: fullscreen ? 12 : 4 }}>
          <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: W, fontVariant: ['tabular-nums'], minWidth: 38 }}>{fmtTime(drag ?? time)}</Text>
            <View style={{ flex: 1 }}>
              <Scrubber time={time} duration={duration} onSeek={seekTo} onActivity={activity} drag={drag} setDrag={setDrag} />
            </View>
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.75)', fontVariant: ['tabular-nums'], minWidth: 38, textAlign: 'right' }}>
              {duration ? fmtTime(duration) : '--:--'}
            </Text>
            {bottomRight}
          </View>
          {bottomBelow && (
            <View pointerEvents="box-none" style={{ marginTop: 6 }}>
              {bottomBelow}
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

/** Подсказка для сервисов без управления: показывается один раз поверх видео. */
export function NoControlNote() {
  return (
    <Animated.View entering={FadeIn.duration(300)} exiting={FadeOut.duration(300)} style={{ marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)' }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.75)' }}>
        Этот сервис не даёт управлять плеером: вы стартовали вместе, дальше пауза у каждого своя.
      </Text>
    </Animated.View>
  );
}

