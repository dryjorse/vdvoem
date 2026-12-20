import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient as SvgGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { INTRO_MS } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { Text } from '../text';

/**
 * Интро перед совместным просмотром («занавес»).
 * Два персонажа выбегают навстречу, подпрыгивают, хватаются за ткань и стягивают
 * занавес вниз, за ним открывается титульная карточка сеанса, потом плавно фильм.
 *
 * Вся анимация — одна шкала времени `t` (мс от начала интро), которая крутится на UI-потоке.
 * Каждый элемент вычисляет своё положение из `t`, поэтому перерисовки экрана её не сбивают,
 * а если партнёр открыл плеер с опозданием, интро стартует с нужного места и кончается
 * ровно в момент старта фильма (anchorAt по серверным часам).
 */

const T = INTRO_MS; // 4500
/** Если до старта меньше этого, занавес не показываем: он бы только мелькнул. */
const MIN_LEFT_MS = 900;

// Ключевые моменты шкалы, мс.
// Занавес падает к ~2,7 с, чтобы титульная карточка была видна больше секунды до начала фильма.
const K = {
  presentsIn: 80,
  enter: 120,
  hop1: 820,
  crouch: 1130,
  jump: 1300,
  grab: 1620,
  dip: 1620,
  fall: 1980,
  fallEnd: 2780,
  reveal: 2250,
  outro: 2900,
  fadeOut: 4050,
};

/* ---------- Плавности (worklet-функции, считаются на UI-потоке) ---------- */

function clamp01(x: number) {
  'worklet';
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function seg(t: number, a: number, b: number) {
  'worklet';
  return clamp01((t - a) / (b - a));
}
function easeOutCubic(p: number) {
  'worklet';
  return 1 - (1 - p) * (1 - p) * (1 - p);
}
function easeInOutCubic(p: number) {
  'worklet';
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}
function easeInQuad(p: number) {
  'worklet';
  return p * p;
}
/** Перелёт с возвратом, как пружинка. */
function easeOutBack(p: number) {
  'worklet';
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
}
/** Прыжок: парабола 0 → 1 → 0. */
function arc(p: number) {
  'worklet';
  return 4 * p * (1 - p);
}

/* ---------- Персонаж ---------- */

const INK = colors.text;
const BODY = 'M60 22c22 0 36 17 36 41 0 24-15 37-36 37S24 87 24 63c0-24 14-41 36-41z';

const Buddy = memo(function Buddy({ size, tint }: { size: number; tint: string }) {
  return (
    <Svg width={size} height={size * (110 / 120)} viewBox="0 0 120 110" aria-hidden>
      <Ellipse cx={47} cy={102} rx={9} ry={4.5} fill={INK} />
      <Ellipse cx={73} cy={102} rx={9} ry={4.5} fill={INK} />
      <Path d={BODY} fill={tint} stroke={INK} strokeWidth={3} />
      <Ellipse cx={45} cy={37} rx={8} ry={4.5} fill="#FFFFFF" opacity={0.6} transform="rotate(-25 45 37)" />
      {/* Удивлённые глаза и ротик «о» */}
      <Circle cx={47} cy={58} r={8} fill="#FFFFFF" stroke={INK} strokeWidth={2.6} />
      <Circle cx={73} cy={58} r={8} fill="#FFFFFF" stroke={INK} strokeWidth={2.6} />
      <Circle cx={48} cy={56} r={3.6} fill={INK} />
      <Circle cx={72} cy={56} r={3.6} fill={INK} />
      <Path d="M40 44q6-5 12-2M80 44q-6-5-12-2" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      <Ellipse cx={36} cy={72} rx={5} ry={3} fill={colors.accent} opacity={0.45} />
      <Ellipse cx={84} cy={72} rx={5} ry={3} fill={colors.accent} opacity={0.45} />
      <Ellipse cx={60} cy={78} rx={5.5} ry={6.5} fill={INK} />
    </Svg>
  );
});

/**
 * Ручки, поднятые вверх: растут из боков (нижняя часть спрятана за телом),
 * кулачки держатся за ткань.
 */
const Arms = memo(function Arms({ size, tint }: { size: number; tint: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 -24 120 120" aria-hidden>
      <Path d="M34 86C18 70 12 40 24 6M86 86C102 70 108 40 96 6" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      <Circle cx={24} cy={4} r={7} fill={tint} stroke={INK} strokeWidth={3} />
      <Circle cx={96} cy={4} r={7} fill={tint} stroke={INK} strokeWidth={3} />
    </Svg>
  );
});

function Character({
  t,
  side,
  size,
  tint,
  name,
  jumpTo,
  screenW,
}: {
  t: SharedValue<number>;
  side: -1 | 1;
  size: number;
  tint: string;
  name: string;
  jumpTo: number;
  screenW: number;
}) {
  // Партнёр выбегает чуть позже — так живее.
  const lag = side === 1 ? 90 : 0;
  const offscreen = side * (screenW / 2 + size);

  const outer = useAnimatedStyle(() => {
    const v = t.value;
    const enter = easeOutBack(seg(v, K.enter + lag, K.enter + lag + 650));
    const x = offscreen * (1 - enter);
    let y = 0;
    y -= 26 * arc(seg(v, K.hop1 + lag / 2, K.hop1 + lag / 2 + 280));
    // Большой прыжок вверх, к ткани, и дальше висят на ней (едут вместе с занавесом).
    const up = easeOutCubic(seg(v, K.jump, K.grab));
    y -= jumpTo * up;
    // Небольшая отдача после хвата.
    y += 14 * arc(seg(v, K.grab, K.grab + 260)) * up;
    // Покачивание на ткани (ось вращения — у кулачков, над головой).
    const swingP = seg(v, K.grab, K.fallEnd);
    const rot = swingP > 0 ? Math.sin(swingP * Math.PI * 2.2) * 7 * (1 - swingP * 0.6) * side : 0;
    return { transform: [{ translateX: x }, { translateY: y }, { rotate: `${rot}deg` }] };
  });

  const body = useAnimatedStyle(() => {
    const v = t.value;
    // Приседание перед прыжком и вытягивание в полёте.
    const crouch = arc(seg(v, K.crouch, K.jump + 60));
    const stretch = arc(seg(v, K.jump, K.grab + 120));
    const land1 = arc(seg(v, K.hop1 + 230, K.hop1 + 380));
    const sx = 1 + 0.18 * crouch - 0.12 * stretch + 0.08 * land1;
    const sy = 1 - 0.2 * crouch + 0.14 * stretch - 0.08 * land1;
    return { transform: [{ scaleX: sx }, { scaleY: sy }] };
  });

  const arms = useAnimatedStyle(() => {
    const p = easeOutCubic(seg(t.value, K.jump + 150, K.grab));
    return { opacity: p, transform: [{ scaleY: 0.2 + 0.8 * p }] };
  });

  const tag = useAnimatedStyle(() => {
    const v = t.value;
    const o = seg(v, K.enter + lag + 350, K.enter + lag + 600) * (1 - seg(v, K.crouch, K.jump));
    return { opacity: o, transform: [{ translateY: 6 * (1 - o) }] };
  });

  return (
    <Animated.View style={[{ width: size, alignItems: 'center', transformOrigin: [size / 2, -size * 0.2, 0] }, outer]}>
      <Animated.View style={[{ position: 'absolute', top: -size * 0.42, transformOrigin: 'center bottom' }, arms]}>
        <Arms size={size} tint={tint} />
      </Animated.View>
      <Animated.View style={[{ transformOrigin: 'center bottom' }, body]}>
        <Buddy size={size} tint={tint} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: -30, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(26,12,30,0.55)' }, tag]}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: '#FFFFFF', maxWidth: size * 1.3 }}>
          {name}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

/* ---------- Занавес ---------- */

const FOLD_W = 64;
const LIFT = 60;
/** И шире экрана: при покачивании (skew) по краям не появляются щели. */
const SIDE = 28;

const CurtainCloth = memo(function CurtainCloth({ w, h }: { w: number; h: number }) {
  const folds = Math.ceil(w / FOLD_W) + 1;
  const offset = (folds * FOLD_W - w) / 2;
  const scallops = Math.ceil(w / 18) + 1;
  return (
    <Svg width={w} height={h + 16} aria-hidden>
      <Defs>
        <SvgGradient id="fold" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#5E0C2E" />
          <Stop offset="0.32" stopColor="#9A1F52" />
          <Stop offset="0.5" stopColor="#C8386A" />
          <Stop offset="0.68" stopColor="#9A1F52" />
          <Stop offset="1" stopColor="#5E0C2E" />
        </SvgGradient>
        <SvgGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.35} />
          <Stop offset="0.2" stopColor="#000000" stopOpacity={0} />
          <Stop offset="0.72" stopColor="#000000" stopOpacity={0} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.45} />
        </SvgGradient>
      </Defs>
      {Array.from({ length: folds }, (_, i) => (
        <Rect key={i} x={i * FOLD_W - offset} y={0} width={FOLD_W + 0.5} height={h} fill="url(#fold)" />
      ))}
      <Rect x={0} y={0} width={w} height={h} fill="url(#shade)" />
      {/* Золотая бахрома снизу */}
      <Rect x={0} y={h - 7} width={w} height={7} fill={colors.honey} />
      {Array.from({ length: scallops }, (_, i) => (
        <Circle key={i} cx={i * 18 + 9} cy={h} r={7} fill={colors.honey} />
      ))}
    </Svg>
  );
});

/* ---------- Титульная карточка за занавесом ---------- */

const SKYLINE =
  'M0 300L0 250L40 250L40 222L58 210L76 222L76 250L120 250L120 196L150 196L150 176L168 176L168 196L196 196L196 240L240 240L240 208L262 190L284 208L284 250L330 250L330 150L340 150L346 120L352 150L362 150L362 250L410 250L410 214L470 214L470 236L520 236L520 200L548 186L576 200L576 246L640 246L640 218L700 218L700 190L730 190L730 240L790 240L790 212L844 212L844 390L0 390Z';

/** Горизонт пониже, чтобы небо с солнцем занимало экран, а город был виден целиком. */
const horizon = (w: number, h: number) => Math.round(h * (w < h ? 0.7 : 0.72));

const Scene = memo(function Scene({ w, h }: { w: number; h: number }) {
  const sky = horizon(w, h);
  // Середина силуэта из дизайна (шпиль и крыши), масштаб по ширине экрана.
  const cityH = (w * 150) / 422;
  return (
    <View style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#2B1840', '#A8246E', '#FF9A62']} locations={[0, 0.58, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: sky + 10 }} />
      <Svg width={w} height={sky + 10} style={{ position: 'absolute', left: 0, top: 0 }} aria-hidden>
        <Defs>
          <RadialGradient id="sun" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FFE3A3" />
            <Stop offset="1" stopColor="#FFB547" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={w * 0.64} cy={sky - cityH * 0.35} r={Math.min(w, h) * 0.34} fill="url(#sun)" opacity={0.8} />
        <Circle cx={w * 0.64} cy={sky - cityH * 0.35} r={Math.min(w, h) * 0.11} fill={colors.gold} />
      </Svg>
      <Svg width={w} height={cityH} viewBox="211 120 422 150" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', left: 0, top: sky - cityH + 2 }} aria-hidden>
        <Path d={SKYLINE} fill="#3A1D3F" />
        <G fill={colors.gold} opacity={0.85}>
          <Rect x={252} y={218} width={7} height={9} rx={1} />
          <Rect x={424} y={224} width={8} height={10} rx={1} />
          <Rect x={452} y={224} width={8} height={10} rx={1} />
          <Rect x={540} y={210} width={8} height={10} rx={1} />
        </G>
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: sky, bottom: 0, backgroundColor: '#3A1D3F' }} />
      <LinearGradient colors={['#3A1D3F', '#24102A']} style={{ position: 'absolute', left: 0, right: 0, top: sky + 18, bottom: 0 }} />
      {/* Тёплый отсвет заката на «улице», чтобы низ не был пустым тёмным пятном */}
      <LinearGradient colors={['rgba(255,154,98,0.32)', 'rgba(214,58,98,0.10)', 'rgba(214,58,98,0)']} locations={[0, 0.4, 1]} style={{ position: 'absolute', left: 0, right: 0, top: sky, height: (h - sky) * 0.8 }} />
      <LinearGradient
        colors={['rgba(26,12,30,0.6)', 'rgba(26,12,30,0)', 'rgba(26,12,30,0)', 'rgba(26,12,30,0.55)']}
        locations={[0, 0.35, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});

const STAR = 'M5 0l1.4 3.6L10 5 6.4 6.4 5 10 3.6 6.4 0 5l3.6-1.4z';
const HEART = 'M12 21s-9-5.6-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.4-9 12-9 12z';
const SPARKS: { x: number; y: number; dx: number; dy: number; d: number; heart?: boolean; c: string }[] = [
  { x: 0.28, y: 0.3, dx: -46, dy: -40, d: 0, c: colors.gold },
  { x: 0.72, y: 0.29, dx: 50, dy: -34, d: 80, c: '#FFFFFF' },
  { x: 0.24, y: 0.44, dx: -54, dy: 24, d: 160, heart: true, c: '#FF8FA8' },
  { x: 0.76, y: 0.43, dx: 54, dy: 30, d: 220, heart: true, c: '#FF8FA8' },
  { x: 0.5, y: 0.24, dx: 0, dy: -46, d: 280, c: colors.honey },
  { x: 0.62, y: 0.5, dx: 30, dy: 48, d: 340, c: '#FFFFFF' },
];

function Spark({ t, w, h, s }: { t: SharedValue<number>; w: number; h: number; s: (typeof SPARKS)[number] }) {
  const a = useAnimatedStyle(() => {
    const p = seg(t.value, K.reveal + s.d, K.reveal + s.d + 1100);
    const o = p <= 0 ? 0 : p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;
    const e = easeOutCubic(p);
    return { opacity: o, transform: [{ translateX: s.dx * e }, { translateY: s.dy * e }, { scale: 0.4 + 0.8 * e }] };
  });
  const size = s.heart ? 14 : 12;
  return (
    <Animated.View style={[{ position: 'absolute', left: w * s.x, top: h * s.y }, a]}>
      <Svg width={size} height={size} viewBox={s.heart ? '0 0 24 22' : '0 0 10 10'} aria-hidden>
        <Path d={s.heart ? HEART : STAR} fill={s.c} />
      </Svg>
    </Animated.View>
  );
}

/** Появление снизу вверх с задержкой. */
function useRise(t: SharedValue<number>, from: number, dur = 600, dist = 16) {
  return useAnimatedStyle(() => {
    const p = easeOutCubic(seg(t.value, from, from + dur));
    return { opacity: p, transform: [{ translateY: dist * (1 - p) }] };
  });
}

export type CurtainProps = {
  /** Момент старта фильма по часам телефона (anchorAt с поправкой на часы сервера). */
  startsAt: number;
  title: string;
  subtitle: string;
  myName: string;
  partnerName: string;
};

/**
 * Показывается поверх плеера, пока не наступил anchorAt.
 * Родитель сам убирает его по своему таймеру; к этому моменту занавес уже прозрачный.
 */
export function Curtain(p: CurtainProps) {
  // Сколько осталось до старта — считаем один раз при появлении. Дальше время идёт на UI-потоке.
  const [left] = useState(() => p.startsAt - Date.now());
  if (left < MIN_LEFT_MS) return null;
  return <CurtainRun {...p} left={left} />;
}

function CurtainRun({ left, title, subtitle, myName, partnerName }: CurtainProps & { left: number }) {
  const { width: w, height: h } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  // Если до старта дольше обычного, шкала начинается с отрицательного времени и первый кадр просто стоит.
  const start = T - left;
  const t = useSharedValue(start);

  useEffect(() => {
    t.value = withTiming(T, { duration: left, easing: Easing.linear });
    // Лёгкая отдача в руку в момент, когда занавес срывается вниз.
    const hapt = K.fall - start;
    const id = hapt > 0 && Platform.OS !== 'web' ? setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined), hapt) : undefined;
    return () => clearTimeout(id);
    // Один запуск на появление: шкала не перезапускается от перерисовок.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const size = Math.round(Math.min(112, w * 0.26));
  const floor = insets.bottom + 28;
  // Прыгают примерно до середины экрана — «хватаются» за ткань.
  const jumpTo = Math.round(Math.min(h * 0.34, 300));

  const root = useAnimatedStyle(() => ({ opacity: 1 - easeInOutCubic(seg(t.value, K.fadeOut, T - 40)) }));

  const cloth = useAnimatedStyle(() => {
    const v = t.value;
    // Чуть оттягивается вниз под весом, пружинит, потом срывается и падает с ускорением.
    const dip = 26 * easeOutCubic(seg(v, K.dip, K.dip + 180)) - 12 * easeInOutCubic(seg(v, K.dip + 180, K.fall));
    const fall = easeInQuad(seg(v, K.fall, K.fallEnd)) * (h + LIFT + 60);
    const sway = Math.sin((v / 2600) * Math.PI * 2) * 0.9 * (1 - seg(v, K.dip, K.fall));
    return { transform: [{ translateY: dip + fall }, { skewX: `${sway}deg` }] };
  });

  const spot = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.sin((t.value / 3600) * Math.PI * 2) * w * 0.12 }],
    opacity: 1 - seg(t.value, K.dip, K.fall),
  }));

  const presents = useAnimatedStyle(() => {
    const p = easeOutCubic(seg(t.value, K.presentsIn, K.presentsIn + 650));
    return { opacity: p, transform: [{ translateY: 10 * (1 - p) }] };
  });

  const scene = useAnimatedStyle(() => ({
    transform: [{ scale: 1.12 - 0.12 * easeOutCubic(seg(t.value, K.fall, T)) }],
  }));

  const pill = useRise(t, K.reveal, 550);
  const head = useRise(t, K.reveal + 120, 750, 22);
  const sub = useRise(t, K.reveal + 330, 650);

  // «Уменьшить движение»: без прыжков и падения, только мягкая смена кадра.
  if (reduced) {
    return (
      <Animated.View style={[StyleSheet.absoluteFill, root]}>
        <Scene w={w} h={h} />
        <TitleBlock title={title} subtitle={subtitle} top={h * 0.3} />
      </Animated.View>
    );
  }

  return (
    <Animated.View accessibilityLabel="Сеанс начинается" style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: '#1A0C1E' }, root]}>
      {/* Что за занавесом */}
      <Animated.View style={[StyleSheet.absoluteFill, scene]}>
        <Scene w={w} h={h} />
      </Animated.View>
      <View style={{ position: 'absolute', left: 24, right: 24, top: h * 0.27, alignItems: 'center' }}>
        <Animated.View style={[{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.16)' }, pill]}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 1, color: '#FFFFFF' }}>ТОЛЬКО ДЛЯ ВАС ДВОИХ</Text>
        </Animated.View>
        <Animated.View style={head}>
          <Text
            numberOfLines={3}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={{ marginTop: 12, fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: '#FFFFFF', textAlign: 'center', textShadowColor: 'rgba(58,29,63,0.6)', textShadowRadius: 18, textShadowOffset: { width: 0, height: 4 } }}
          >
            {title}
          </Text>
        </Animated.View>
        <Animated.View style={sub}>
          <Text style={{ marginTop: 8, fontFamily: fonts.semibold, fontSize: 15, color: 'rgba(255,255,255,0.92)', textAlign: 'center' }}>{subtitle}</Text>
        </Animated.View>
      </View>
      {SPARKS.map((s, i) => (
        <Spark key={i} t={t} w={w} h={h} s={s} />
      ))}
      <Outro t={t} top={horizon(w, h) - 96} />

      {/* Сам занавес вместе с персонажами: они едут вниз вместе с тканью */}
      {/* Ткань выше экрана на LIFT, чтобы при рывке вниз сверху не появлялась щель. */}
      <Animated.View style={[{ position: 'absolute', left: -SIDE, top: -LIFT, width: w + SIDE * 2, height: h + LIFT + 16 }, cloth]}>
        <CurtainCloth w={w + SIDE * 2} h={h + LIFT} />
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: SIDE + w / 2 - w * 0.55, top: LIFT + h - floor - size * 0.5 - w * 0.55, width: w * 1.1, height: w * 1.1 }, spot]}>
          <Svg width="100%" height="100%" aria-hidden>
            <Defs>
              <RadialGradient id="spot" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#FFD696" stopOpacity={0.42} />
                <Stop offset="0.65" stopColor="#FFD696" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#spot)" />
          </Svg>
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', left: SIDE, right: SIDE, top: LIFT + insets.top + h * 0.12, alignItems: 'center' }, presents]}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 1.8, color: 'rgba(255,255,255,0.85)' }}>ВДВОЁМ ПРЕДСТАВЛЯЕТ</Text>
          <Text style={{ marginTop: 10, fontFamily: fonts.displayMedium, fontSize: 24, color: '#FFFFFF' }}>Сеанс начинается</Text>
        </Animated.View>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 16 + floor, flexDirection: 'row', justifyContent: 'center', gap: Math.round(size * 0.28) }}>
          <Character t={t} side={-1} size={size} tint="#FFD3C2" name={myName} jumpTo={jumpTo} screenW={w} />
          <Character t={t} side={1} size={size} tint="#FF8FA8" name={partnerName} jumpTo={jumpTo} screenW={w} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function usePop(t: SharedValue<number>, at: number) {
  return useAnimatedStyle(() => {
    const p = seg(t.value, at, at + 420);
    return { opacity: clamp01(p * 3), transform: [{ scale: 0.3 + 0.7 * easeOutBack(p) }] };
  });
}

/** После занавеса персонажи выглядывают снизу и желают приятного просмотра. */
function Outro({ t, top }: { t: SharedValue<number>; top: number }) {
  const a = usePop(t, K.outro);
  const b = usePop(t, K.outro + 110);
  const bubble = usePop(t, K.outro + 280);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top, alignItems: 'center' }}>
      {/* Пузырь над парой, хвостик смотрит вниз на них */}
      <Animated.View style={[{ alignItems: 'center', transformOrigin: 'center bottom' }, bubble]}>
        <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: '#FFFFFF' }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.text }}>Приятного просмотра!</Text>
        </View>
        <View style={{ width: 12, height: 12, marginTop: -7, backgroundColor: '#FFFFFF', transform: [{ rotate: '45deg' }] }} />
      </Animated.View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2 }}>
        <Animated.View style={[{ transformOrigin: 'center bottom' }, a]}>
          <Buddy size={90} tint="#FFD3C2" />
        </Animated.View>
        <Animated.View style={[{ transformOrigin: 'center bottom' }, b]}>
          <Buddy size={90} tint="#FF8FA8" />
        </Animated.View>
      </View>
    </View>
  );
}

function TitleBlock({ title, subtitle, top }: { title: string; subtitle: string; top: number }) {
  return (
    <View style={{ position: 'absolute', left: 24, right: 24, top, alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: '#FFFFFF', textAlign: 'center' }} numberOfLines={3}>
        {title}
      </Text>
      <Text style={{ marginTop: 8, fontFamily: fonts.semibold, fontSize: 15, color: 'rgba(255,255,255,0.92)', textAlign: 'center' }}>{subtitle}</Text>
    </View>
  );
}
