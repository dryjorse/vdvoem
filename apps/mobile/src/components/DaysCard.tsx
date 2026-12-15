import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from './text';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { breakdown, daysTogether, nextMilestone, pluralDays } from '@vdvoem/shared';
import { formatRuDate } from '../lib/dates';
import { colors, fonts, gradients, shadow } from '../theme';
import { HeartFill } from './icons';
import { Tap } from './ui';

/** Анимированный счётчик от 0 до target с плавным замедлением. */
function useCountUp(target: number, duration = 1300) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = Date.now() + 250;
    const tick = () => {
      const p = Math.min(Math.max((Date.now() - t0) / duration, 0), 1);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return n;
}

function BeatingHeart() {
  const k = useSharedValue(1);
  useEffect(() => {
    k.value = withRepeat(
      withSequence(
        withTiming(1.15, { duration: 270 }),
        withTiming(1, { duration: 270 }),
        withTiming(1.1, { duration: 270 }),
        withTiming(1, { duration: 990 }),
      ),
      -1,
    );
  }, [k]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: k.value }] }));
  return (
    <Animated.View style={[{ position: 'absolute', right: 22, top: 22 }, a]}>
      <HeartFill size={46} color="#FFB8C8" />
    </Animated.View>
  );
}

export function DaysCard({ startedOn }: { startedOn: string | null }) {
  const days = startedOn ? daysTogether(startedOn) : 0;
  const shown = useCountUp(days);
  const mile = nextMilestone(days);
  const bar = useSharedValue(0);
  useEffect(() => {
    bar.value = withDelay(400, withTiming(Math.max(mile.progress, 0.01), { duration: 1400, easing: Easing.out(Easing.cubic) }));
  }, [bar, mile.progress]);
  const barStyle = useAnimatedStyle(() => ({ width: `${bar.value * 100}%` }));

  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={startedOn ? `Вы вместе ${days} ${pluralDays(days)}` : 'Укажите дату начала отношений'}
      onPress={() => router.push('/connected')}
      style={[{ borderRadius: 28 }, shadow.button]}
    >
      <LinearGradient
        colors={gradients.accent}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 28, padding: 22, overflow: 'hidden' }}
      >
        <View style={{ position: 'absolute', right: -30, top: -30, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(255,255,255,0.1)' }} />
        <BeatingHeart />
        <Text style={{ marginRight: 64, fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF', opacity: 0.92 }}>Вы вместе уже</Text>
        {startedOn ? (
          <>
            {/* Большие числа мельче, а «дней» при нехватке места переносится на строку ниже, а не обрезает число. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 }}>
              <Text
                maxFontSizeMultiplier={1}
                style={{ fontFamily: fonts.display, fontSize: days >= 10000 ? 40 : days >= 1000 ? 48 : 56, lineHeight: 64, color: '#FFFFFF', fontVariant: ['tabular-nums'] }}
              >
                {shown.toLocaleString('ru-RU')}
              </Text>
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 18, color: '#FFFFFF' }}>{pluralDays(days)}</Text>
            </View>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF', opacity: 0.92 }}>
              {breakdown(days)} · с {formatRuDate(startedOn)}
            </Text>
            <View style={{ marginTop: 16, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Text style={{ flexShrink: 1, fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' }}>
                До {mile.target.toLocaleString('ru-RU')} дней
              </Text>
              <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' }}>ещё {mile.left} дн.</Text>
            </View>
            <View style={{ marginTop: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
              <Animated.View style={[{ height: '100%', borderRadius: 4, backgroundColor: colors.gold }, barStyle]} />
            </View>
          </>
        ) : (
          <>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 36, color: '#FFFFFF', marginTop: 4, marginRight: 64 }}>
              С какого дня считаем?
            </Text>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.gold, marginTop: 10 }}>Укажите дату →</Text>
          </>
        )}
      </LinearGradient>
    </Tap>
  );
}
