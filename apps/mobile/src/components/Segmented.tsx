import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { colors, fonts } from '../theme';

/** Переключатель из двух вкладок с плавающей «таблеткой». */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly [{ key: T; label: string }, { key: T; label: string }];
  value: T;
  onChange: (v: T) => void;
}) {
  const [w, setW] = useState(0);
  const idx = options.findIndex((o) => o.key === value);
  const pill = useAnimatedStyle(() => ({
    transform: [{ translateX: withSpring(idx * ((w - 10) / 2), { damping: 18, stiffness: 180 }) }],
  }));
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', padding: 5, borderRadius: 18, backgroundColor: '#FBE3DC' }}
    >
      {w > 0 && (
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 5,
              bottom: 5,
              left: 5,
              width: (w - 10) / 2,
              borderRadius: 14,
              backgroundColor: colors.surface,
              shadowColor: colors.accent,
              shadowOpacity: 0.15,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 6 },
              elevation: 3,
            },
            pill,
          ]}
        />
      )}
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.key === value }}
          onPress={() => onChange(o.key)}
          style={{ flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.text }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
