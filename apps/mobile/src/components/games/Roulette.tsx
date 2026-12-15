import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../text';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { GameDto } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { HeartFill } from '../icons';
import { Button, Tap } from '../ui';
import { Card, MoveError, useMove } from './common';

const SEGMENTS = ['#FFB547', '#FF7A59', '#D63A62', '#C9A7FF', '#FF8FA8', '#FFD27A', '#A8246E', '#8FE3C8'];
const SPIN_MS = 1600;
const BUDGET = ['бесплатно', 'недорого', 'с бюджетом'];
const CATS = [
  { key: 'any', label: 'Любое' },
  { key: 'home', label: 'Дома' },
  { key: 'out', label: 'Вне дома' },
] as const;

function Wheel({ size }: { size: number }) {
  const r = size / 2;
  const n = SEGMENTS.length;
  const seg = (i: number) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    return `M${r} ${r} L${r + r * Math.cos(a0)} ${r + r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r + r * Math.cos(a1)} ${r + r * Math.sin(a1)} Z`;
  };
  return (
    <Svg width={size} height={size} aria-hidden>
      <G>
        {SEGMENTS.map((c, i) => (
          <Path key={i} d={seg(i)} fill={c} stroke="#FFFFFF" strokeWidth={3} />
        ))}
      </G>
      <Circle cx={r} cy={r} r={r * 0.2} fill="#FFFFFF" />
      <Path d={`M${r - 8} ${r} a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0`} fill={colors.accent} />
    </Svg>
  );
}

export function Roulette({ game, partnerName }: { game: GameDto<'roulette'>; partnerName?: string }) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const [cat, setCat] = useState<'any' | 'home' | 'out'>('any');
  const rot = useSharedValue(0);
  const seen = useRef(v.spins);
  const [spinning, setSpinning] = useState(false);

  // Колесо крутится у обоих, когда кто-то из пары нажал «Крутить».
  useEffect(() => {
    if (v.spins === seen.current) return;
    seen.current = v.spins;
    setSpinning(true);
    rot.value = withTiming(rot.value + 1440 + Math.random() * 360, { duration: SPIN_MS, easing: Easing.out(Easing.cubic) });
    const t = setTimeout(() => setSpinning(false), SPIN_MS);
    return () => clearTimeout(t);
  }, [v.spins, rot]);

  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const isFav = !!v.current && v.favorites.some((f) => f.idx === v.current!.idx);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: 0, height: 0, borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 20, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: colors.text, zIndex: 2, marginBottom: -8 }} />
        <Animated.View style={wheel}>
          <Wheel size={220} />
        </Animated.View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {CATS.map((c) => (
          <Tap
            key={c.key}
            accessibilityRole="button"
            accessibilityState={{ selected: cat === c.key }}
            onPress={() => setCat(c.key)}
            style={{ flex: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 6, borderRadius: 14, backgroundColor: cat === c.key ? colors.accent : colors.surface, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: fonts.extrabold, fontSize: 14, color: cat === c.key ? '#FFFFFF' : colors.textSecondary }}>{c.label}</Text>
          </Tap>
        ))}
      </View>
      <Button title={spinning ? 'Крутится…' : 'Крутить'} disabled={busy || spinning} onPress={() => move({ t: 'spin', cat })} />
      <MoveError error={error} />

      {v.current && !spinning && (
        <Animated.View key={v.spins} entering={ZoomIn.springify().damping(14)}>
          <Card style={{ gap: 10 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
              {v.current.byMe ? 'Вы выкрутили' : `${partnerName ?? 'Партнёр'} выкрутил(а)`} · {v.current.cat === 'home' ? 'дома' : 'вне дома'} · {BUDGET[v.current.budget]}
            </Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 19, lineHeight: 26, color: colors.text }}>{v.current.text}</Text>
            <Tap
              accessibilityRole="button"
              accessibilityState={{ selected: isFav }}
              onPress={() => move({ t: 'fav', idx: v.current!.idx })}
              style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 12, minHeight: 40, paddingVertical: 6, borderRadius: 12, backgroundColor: isFav ? colors.pink : colors.soft }}
            >
              <HeartFill size={16} color={isFav ? colors.accent : '#C9A3AE'} />
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.accentDeep }}>{isFav ? 'В списке «хотим»' : 'Хотим!'}</Text>
            </Tap>
          </Card>
        </Animated.View>
      )}

      {v.favorites.length > 0 && (
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>Хотим попробовать</Text>
          {v.favorites.map((f, i) => (
            <Animated.View key={f.idx} entering={FadeInDown.delay(i * 40)}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
                <HeartFill size={16} />
                <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text }}>{f.text}</Text>
                <Tap accessibilityRole="button" accessibilityLabel="Убрать из списка" onPress={() => move({ t: 'fav', idx: f.idx })} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.extrabold, fontSize: 18, color: colors.textSecondary }}>×</Text>
                </Tap>
              </Card>
            </Animated.View>
          ))}
        </View>
      )}
    </View>
  );
}
