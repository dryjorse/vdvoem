import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Mood } from '../Mood';

/**
 * Интро перед каждым совместным просмотром: персонажи пары прыгают,
 * хватаются за шторку и стягивают её вниз, открывая фильм.
 */
export function Curtain({ durationMs, onDone }: { durationMs: number; onDone: () => void }) {
  const { height } = useWindowDimensions();
  const jump = useSharedValue(0);
  const pull = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    const jumpTime = Math.max(800, durationMs * 0.45);
    const pullTime = Math.max(600, durationMs * 0.45);
    jump.value = withRepeat(
      withSequence(withTiming(-36, { duration: 220, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 220, easing: Easing.in(Easing.quad) })),
      Math.max(1, Math.floor(jumpTime / 440)),
    );
    pull.value = withDelay(jumpTime, withTiming(1, { duration: pullTime, easing: Easing.inOut(Easing.cubic) }));
    fade.value = withDelay(
      jumpTime + pullTime,
      withTiming(0, { duration: Math.max(150, durationMs * 0.1) }, (ok) => {
        if (ok) runOnJS(onDone)();
      }),
    );
  }, [durationMs, fade, jump, onDone, pull]);

  const curtain = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value * height }], opacity: fade.value }));
  const heads = useAnimatedStyle(() => ({ transform: [{ translateY: jump.value + pull.value * (height - 120) }], opacity: fade.value }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, curtain]}>
        <LinearGradient colors={['#8E1F3D', '#C42E55', '#8E1F3D']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, flexDirection: 'row' }}>
          {Array.from({ length: 9 }).map((_, i) => (
            <LinearGradient
              key={i}
              colors={['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.25)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ flex: 1 }}
            />
          ))}
        </LinearGradient>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 26, backgroundColor: '#FFB547' }} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', top: 70, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 40 }, heads]}>
        <Mood mood="love" size={110} />
        <Mood mood="custom" size={110} />
      </Animated.View>
    </View>
  );
}
