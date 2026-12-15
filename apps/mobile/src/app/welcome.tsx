import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { Mood } from '../components/Mood';
import { Body, Button, Screen, Title } from '../components/ui';
import { HeartFill } from '../components/icons';
import { colors, fonts } from '../theme';

const FEATURES = ['Счётчик ваших дней', 'Статусы на виджете', 'Кино вместе', 'Чат и игры'];

export default function Welcome() {
  return (
    <Screen>
      {/* Прокрутка на случай маленького экрана или крупного системного шрифта. */}
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 }}>
          <Animated.View entering={FadeInUp.duration(700).springify()} style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Mood mood="love" size={128} />
            <View style={{ marginHorizontal: -10, marginBottom: 70 }}>
              <HeartFill size={34} />
            </View>
            <Mood mood="miss" size={128} />
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(150).duration(600)} style={{ alignItems: 'center', marginTop: 28 }}>
            <Title style={{ fontSize: 40, lineHeight: 48 }}>Вдвоём</Title>
            <Body style={{ textAlign: 'center', marginTop: 10, maxWidth: 300 }}>
              Одно пространство на двоих: где бы вы ни были, вы рядом.
            </Body>
          </Animated.View>
          <Animated.View
            entering={FadeInDown.delay(300).duration(600)}
            style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 24 }}
          >
            {FEATURES.map((f) => (
              <View key={f} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, backgroundColor: colors.surface }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.text }}>{f}</Text>
              </View>
            ))}
          </Animated.View>
        </View>
        <Animated.View entering={FadeInDown.delay(450).duration(600)} style={{ gap: 14 }}>
          <Button title="Начать" onPress={() => router.push({ pathname: '/auth', params: { mode: 'register' } })} />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/auth', params: { mode: 'login' } })}
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ textAlign: 'center', fontFamily: fonts.bold, fontSize: 15, color: colors.link }}>У меня уже есть аккаунт</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </Screen>
  );
}
