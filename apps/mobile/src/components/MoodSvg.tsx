import { memo, useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { MOOD_META, type Mood as MoodKey } from '@vdvoem/shared';
import { colors } from '../theme';

/**
 * Персонаж статуса. Векторный порт персонажей из дизайна (Mood.dc.html):
 * тело покачивается, глаза моргают, сердечки/слёзы/Z мерцают.
 * Интерфейс (mood, size) рассчитан на замену на Rive-анимации без правок экранов.
 */

const AEllipse = Animated.createAnimatedComponent(Ellipse);
const AG = Animated.createAnimatedComponent(G);

const INK = colors.text;
const HEART =
  'M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2 0 3.6 1.1 4.2 2.6h2C13.6 6.1 15.2 5 17.2 5c3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21z';
const BODY = 'M60 22c22 0 36 17 36 41 0 24-15 37-36 37S24 87 24 63c0-24 14-41 36-41z';

type Anim = { blink: SharedValue<number>; flicker: SharedValue<number>; flicker2: SharedValue<number> };

function Eye({ cx, cy, rx, ry, blink }: { cx: number; cy: number; rx: number; ry: number; blink: SharedValue<number> }) {
  const props = useAnimatedProps(() => ({ ry: ry * blink.value }));
  return <AEllipse cx={cx} cy={cy} rx={rx} fill={INK} animatedProps={props} />;
}

function Flicker({ v, children }: { v: SharedValue<number>; children: React.ReactNode }) {
  const props = useAnimatedProps(() => ({ opacity: v.value }));
  return <AG animatedProps={props}>{children}</AG>;
}

const Feet = () => (
  <>
    <Ellipse cx={47} cy={102} rx={9} ry={4.5} fill={INK} />
    <Ellipse cx={73} cy={102} rx={9} ry={4.5} fill={INK} />
  </>
);
const Shine = ({ y = 37 }: { y?: number }) => (
  <Ellipse cx={45} cy={y} rx={8} ry={4.5} fill="#FFFFFF" opacity={0.6} transform={`rotate(-25 45 ${y})`} />
);
const Cheeks = ({ y = 70, l = 38, r = 82, c = '#FF6F91', o = 0.5 }) => (
  <>
    <Ellipse cx={l} cy={y} rx={5} ry={3} fill={c} opacity={o} />
    <Ellipse cx={r} cy={y} rx={5} ry={3} fill={c} opacity={o} />
  </>
);
const Body = ({ fill, d = BODY }: { fill: string; d?: string }) => (
  <Path d={d} fill={fill} stroke={INK} strokeWidth={3} />
);
const Heart = ({ x, y, s, fill, stroke }: { x: number; y: number; s: number; fill: string; stroke?: number }) => (
  <Path
    d={HEART}
    transform={`translate(${x} ${y}) scale(${s})`}
    fill={fill}
    stroke={stroke ? INK : undefined}
    strokeWidth={stroke}
  />
);
const Line = ({ d, w = 3 }: { d: string; w?: number }) => (
  <Path d={d} fill="none" stroke={INK} strokeWidth={w} strokeLinecap="round" />
);

const scenes: Record<MoodKey, (a: Anim) => React.ReactNode> = {
  miss: ({ blink, flicker }) => (
    <>
      <Feet />
      <Body fill={MOOD_META.miss.body} />
      <Shine />
      <Line d="M40 53l11-5M80 53l-11-5" />
      <Eye cx={47} cy={61} rx={4} ry={5} blink={blink} />
      <Eye cx={73} cy={61} rx={4} ry={5} blink={blink} />
      <Flicker v={flicker}>
        <Path d="M42 67q-3 6 0 9q3-3 0-9z" fill="#7FC8FF" />
      </Flicker>
      <Cheeks />
      <Line d="M54 75q6-5 12 0" />
      <Heart x={49} y={78} s={0.92} fill={colors.accent} stroke={2.2} />
      <Line d="M28 76q8 12 23 10M92 76q-8 12-23 10" />
    </>
  ),
  love: ({ flicker, flicker2 }) => (
    <>
      <Flicker v={flicker}>
        <Heart x={86} y={10} s={0.55} fill="#FF4F7B" />
      </Flicker>
      <Flicker v={flicker2}>
        <Heart x={14} y={18} s={0.42} fill="#FF4F7B" />
      </Flicker>
      <Feet />
      <Line d="M26 64q-12-6-8-20M94 64q12-6 8-20" />
      <Body fill={MOOD_META.love.body} />
      <Shine />
      <Heart x={40} y={52} s={0.6} fill={colors.accent} stroke={2.5} />
      <Heart x={66} y={52} s={0.6} fill={colors.accent} stroke={2.5} />
      <Cheeks y={73} l={36} r={84} c={colors.accent} o={0.45} />
      <Path d="M49 72q11 14 22 0z" fill={INK} />
      <Path d="M54 78q6 4 12 0" fill="#FF6F91" />
    </>
  ),
  home: ({ flicker }) => (
    <>
      <Flicker v={flicker}>
        <Line d="M2 82h12M0 92h10M4 72h8" />
      </Flicker>
      <Body fill={MOOD_META.home.body} d="M60 18c20 0 32 15 32 36 0 20-13 30-32 30S28 74 28 54c0-21 12-36 32-36z" />
      <Ellipse cx={47} cy={32} rx={7} ry={4} fill="#FFFFFF" opacity={0.6} transform="rotate(-25 47 32)" />
      <Line d="M43 52q5-6 10 0M67 52q5-6 10 0" />
      <Cheeks y={61} l={40} r={80} />
      <Line d="M53 61q7 7 14 0" />
      <Path d="M16 96V80q0-8 8-8h72q8 0 8 8v16z" fill={colors.accent} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <Rect x={88} y={78} width={10} height={6} rx={2} fill={colors.gold} stroke={INK} strokeWidth={2} />
      {[36, 84].map((cx) => (
        <G key={cx}>
          <Circle cx={cx} cy={98} r={10} fill={INK} />
          <Path d={`M${cx} 92v12M${cx - 6} 98h12`} stroke="#FFFFFF" strokeWidth={2} />
        </G>
      ))}
    </>
  ),
  work: ({ blink }) => (
    <>
      <Feet />
      <Body fill={MOOD_META.work.body} />
      <Shine />
      <Circle cx={47} cy={56} r={9} fill="#FFFFFF" fillOpacity={0.5} stroke={INK} strokeWidth={2.6} />
      <Circle cx={73} cy={56} r={9} fill="#FFFFFF" fillOpacity={0.5} stroke={INK} strokeWidth={2.6} />
      <Path d="M56 56h8" stroke={INK} strokeWidth={2.6} />
      <Eye cx={48} cy={58} rx={3} ry={3} blink={blink} />
      <Eye cx={74} cy={58} rx={3} ry={3} blink={blink} />
      <Line d="M55 70h10" />
      <Rect x={30} y={74} width={60} height={24} rx={4} fill="#7B6CD9" stroke={INK} strokeWidth={3} />
      <Heart x={54} y={79} s={0.5} fill="#FFD6E1" />
      <Rect x={22} y={96} width={76} height={7} rx={3.5} fill={INK} />
      <Circle cx={30} cy={94} r={5} fill={colors.gold} stroke={INK} strokeWidth={2.5} />
      <Circle cx={90} cy={94} r={5} fill={colors.gold} stroke={INK} strokeWidth={2.5} />
    </>
  ),
  think: ({ blink, flicker }) => (
    <>
      <Feet />
      <Body fill={MOOD_META.think.body} d="M60 26c21 0 34 16 34 39 0 23-14 35-34 35S26 88 26 65c0-23 13-39 34-39z" />
      <Shine y={40} />
      <Eye cx={49} cy={61} rx={4} ry={5} blink={blink} />
      <Eye cx={73} cy={61} rx={4} ry={5} blink={blink} />
      <Cheeks y={72} l={40} r={82} />
      <Line d="M56 75q5 4 10 0" />
      <Line d="M30 84q14 4 18-6" />
      <Flicker v={flicker}>
        <Circle cx={84} cy={34} r={3} fill="#FFFFFF" stroke={INK} strokeWidth={2} />
        <Circle cx={92} cy={25} r={4.5} fill="#FFFFFF" stroke={INK} strokeWidth={2} />
      </Flicker>
      <Ellipse cx={106} cy={10} rx={17} ry={12} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} />
      <Heart x={99} y={3} s={0.6} fill={colors.accent} />
    </>
  ),
  sleep: ({ flicker, flicker2 }) => (
    <>
      <Flicker v={flicker}>
        <SvgText x={98} y={50} fontWeight="800" fontSize={16} fill={INK}>
          Z
        </SvgText>
      </Flicker>
      <Flicker v={flicker2}>
        <SvgText x={106} y={34} fontWeight="800" fontSize={11} fill={INK}>
          z
        </SvgText>
      </Flicker>
      <Feet />
      <Body fill={MOOD_META.sleep.body} d="M60 24c22 0 36 16 36 40 0 24-15 36-36 36S24 88 24 64c0-24 14-40 36-40z" />
      <Path d="M30 40q20-34 56-10q-6 2-8 6q-22-10-48 4z" fill={colors.gold} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <Circle cx={88} cy={28} r={6} fill="#FFFFFF" stroke={INK} strokeWidth={2.4} />
      <Line d="M42 62q5 5 10 0M68 62q5 5 10 0" />
      <Cheeks y={72} />
      <Ellipse cx={60} cy={75} rx={3.5} ry={3} fill={INK} />
    </>
  ),
  hungry: ({ blink, flicker }) => (
    <>
      <Feet />
      <Body fill={MOOD_META.hungry.body} />
      <Shine />
      <Eye cx={47} cy={57} rx={5} ry={6} blink={blink} />
      <Eye cx={73} cy={57} rx={5} ry={6} blink={blink} />
      <Path d="M48 68q12 18 24 0z" fill={INK} />
      <Path d="M53 76q7 6 14 0q-7-4-14 0z" fill="#FF6F91" />
      <Flicker v={flicker}>
        <Path d="M70 79q-2 7 0 10q2-3 0-10z" fill="#7FC8FF" />
      </Flicker>
      <Path d="M98 86V52M92 52v10q0 4 6 4t6-4V52M98 52v12" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <Line d="M90 78q8 2 8 8" />
    </>
  ),
  busy: ({ flicker }) => (
    <>
      <Flicker v={flicker}>
        <Path d="M94 30q-3 6 0 9q3-3 0-9z" fill="#7FC8FF" />
      </Flicker>
      <Feet />
      <Body fill={MOOD_META.busy.body} />
      <Shine />
      <Path d="M28 58q0-34 32-34t32 34" fill="none" stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <Rect x={18} y={52} width={14} height={22} rx={6} fill={colors.accent} stroke={INK} strokeWidth={2.6} />
      <Rect x={88} y={52} width={14} height={22} rx={6} fill={colors.accent} stroke={INK} strokeWidth={2.6} />
      <Line d="M43 61h9M68 61h9" w={3.4} />
      <Cheeks y={71} l={42} r={78} o={0.45} />
      <Line d="M55 75q5-3 10 0" />
      <Flicker v={flicker}>
        <Line d="M104 64q6-4 4-10M110 70q8-6 6-16" w={2.4} />
      </Flicker>
    </>
  ),
  custom: ({ blink }) => (
    <>
      <Feet />
      <Line d="M94 66q12-6 10-22" />
      <Body fill={MOOD_META.custom.body} />
      <Shine />
      <Eye cx={47} cy={60} rx={4} ry={5.5} blink={blink} />
      <Eye cx={73} cy={60} rx={4} ry={5.5} blink={blink} />
      <Cheeks />
      <Line d="M53 70q7 8 14 0" />
    </>
  ),
};

function MoodImpl({ mood, size = 120 }: { mood: MoodKey; size?: number }) {
  const bob = useSharedValue(0);
  const blink = useSharedValue(1);
  const flicker = useSharedValue(1);
  const flicker2 = useSharedValue(0.2);

  useEffect(() => {
    const speed = mood === 'love' || mood === 'hungry' ? 800 : mood === 'home' ? 260 : 1400;
    bob.value = withRepeat(withTiming(1, { duration: speed, easing: Easing.inOut(Easing.sin) }), -1, true);
    blink.value = withRepeat(
      withSequence(withDelay(3400, withTiming(0.1, { duration: 90 })), withTiming(1, { duration: 120 })),
      -1,
    );
    flicker.value = withRepeat(withTiming(0.15, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true);
    flicker2.value = withDelay(
      550,
      withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true),
    );
  }, [mood, bob, blink, flicker, flicker2]);

  const k = size / 120;
  const bodyStyle = useAnimatedStyle(() =>
    mood === 'sleep'
      ? { transform: [{ scaleX: 1 + 0.04 * bob.value }, { scaleY: 1 - 0.03 * bob.value }] }
      : mood === 'busy'
        ? { transform: [{ rotate: `${-3 + 6 * bob.value}deg` }] }
        : { transform: [{ translateY: -4 * k * bob.value }, { scaleY: 1 - 0.02 * bob.value }] },
  );

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Персонаж: ${MOOD_META[mood].label}`}
      style={{ width: size, height: size }}
    >
      <Animated.View style={[{ width: size, height: size, transformOrigin: 'bottom' }, bodyStyle]}>
        <Svg width={size} height={size} viewBox="0 0 120 120" style={{ overflow: 'visible' }}>
          {scenes[mood]({ blink, flicker, flicker2 })}
        </Svg>
      </Animated.View>
    </View>
  );
}

export const MoodSvg = memo(MoodImpl);
