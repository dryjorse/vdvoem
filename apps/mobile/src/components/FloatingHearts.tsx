import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { HeartFill } from './icons';

const PALETTE = ['#FF7AA8', '#D63A62', '#FFB547', '#C9A7FF', '#FF7A59'];

function Heart({ i, width, height }: { i: number; width: number; height: number }) {
  const t = useSharedValue(0);
  const x = ((i * 53) % 100) / 100;
  const size = 14 + ((i * 7) % 16);
  useEffect(() => {
    t.value = withDelay((i * 230) % 2600, withRepeat(withTiming(1, { duration: 3800 + (i % 5) * 500, easing: Easing.out(Easing.quad) }), -1));
  }, [i, t]);
  const a = useAnimatedStyle(() => ({
    opacity: t.value < 0.15 ? t.value / 0.15 : 1 - t.value,
    transform: [
      { translateY: height * 0.9 - t.value * height * 0.8 },
      { translateX: Math.sin(t.value * Math.PI * 2 + i) * 14 },
      { rotate: `${(i % 2 ? 1 : -1) * 15 * t.value}deg` },
    ],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: x * (width - 30) }, a]}>
      <HeartFill size={size} color={PALETTE[i % PALETTE.length]} />
    </Animated.View>
  );
}

/** Сердечки, всплывающие снизу вверх: праздник соединения пары. */
export function FloatingHearts({ count = 16 }: { count?: number }) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <Heart key={i} i={i} width={width} height={height} />
      ))}
    </View>
  );
}
