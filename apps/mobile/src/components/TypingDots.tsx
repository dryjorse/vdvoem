import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors } from '../theme';

function Dot({ i }: { i: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(i * 150, withRepeat(withSequence(withTiming(-4, { duration: 280 }), withTiming(0, { duration: 280 })), -1));
  }, [i, y]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textSecondary }, a]} />;
}

export function TypingDots() {
  return (
    <View accessibilityLabel="Печатает" style={{ flexDirection: 'row', gap: 4, paddingVertical: 4 }}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} i={i} />
      ))}
    </View>
  );
}
