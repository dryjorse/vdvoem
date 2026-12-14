import { LinearGradient } from 'expo-linear-gradient';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { Mood as MoodKey } from '@vdvoem/shared';
import { colors, fonts } from '../theme';
import { Mood } from './Mood';
import { Body, Screen, Title } from './ui';

/** Красивая заглушка раздела, который появится в следующих этапах. */
export function ComingSoon({
  title,
  lead,
  moods,
  grad,
  points,
}: {
  title: string;
  lead: string;
  moods: [MoodKey, MoodKey];
  grad: readonly [string, string];
  points: { title: string; text: string }[];
}) {
  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}>
        <Animated.View entering={FadeInDown.duration(550)}>
          <Title style={{ fontSize: 24 }}>{title}</Title>
          <Body style={{ fontSize: 15, marginTop: 4 }}>{lead}</Body>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(80).duration(550)}>
          <LinearGradient colors={grad} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ borderRadius: 28, padding: 22, alignItems: 'center', gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Mood mood={moods[0]} size={110} />
              <Mood mood={moods[1]} size={110} />
            </View>
            <View style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.surface }}>
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.accentDeep }}>Готовим в следующем обновлении</Text>
            </View>
          </LinearGradient>
        </Animated.View>
        {points.map((p, i) => (
          <Animated.View
            key={p.title}
            entering={FadeInDown.delay(160 + i * 70).duration(550)}
            style={{ backgroundColor: colors.surface, borderRadius: 20, padding: 16, gap: 4 }}
          >
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>{p.title}</Text>
            <Text style={{ fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted }}>{p.text}</Text>
          </Animated.View>
        ))}
      </ScrollView>
    </Screen>
  );
}
