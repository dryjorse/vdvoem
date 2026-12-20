import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text, MAX_FONT_SCALE } from '../components/text';
import Animated, { BounceIn, FadeIn, FadeInDown } from 'react-native-reanimated';
import { FloatingHearts } from '../components/FloatingHearts';
import { HeartFill, IconCalendar } from '../components/icons';
import { Avatar, Body, Button, Input, Screen, Title } from '../components/ui';
import { api } from '../lib/api';
import { formatRuDate, maskRuDate, parseRuDate } from '../lib/dates';
import { useJustConnected } from '../lib/justConnected';
import { usePaired } from '../lib/queries';
import { keys, queryClient } from '../lib/queryClient';
import { useSession } from '../lib/session';
import { KEYBOARD_GAP } from '../lib/keyboard';
import { colors, fonts } from '../theme';

export default function Connected() {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  const [date, setDate] = useState(couple?.startedOn ? formatRuDate(couple.startedOn) : '');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: api.setStartedOn,
    onSuccess: (c) => {
      queryClient.setQueryData(keys.couple, c);
      finish();
    },
    onError: (e) => setError((e as Error).message),
  });

  function finish() {
    useJustConnected.getState().set(false);
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  }

  function submit() {
    const iso = parseRuDate(date);
    if (!iso) return setError('Введите дату в формате ДД.ММ.ГГГГ, не позже сегодняшней');
    setError(null);
    save.mutate(iso);
  }

  return (
    <Screen>
      <FloatingHearts />
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, padding: 24 }}
      >
        <View style={{ flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View entering={BounceIn.duration(900)} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Avatar who="me" name={me?.name} size={88} />
            <View style={{ marginHorizontal: -14, zIndex: 2, width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
              <HeartFill size={30} />
            </View>
            <Avatar who="partner" name={couple?.partner?.name} size={88} />
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(300).duration(600)} style={{ alignItems: 'center', marginTop: 24 }}>
            <Title style={{ textAlign: 'center' }}>Вы соединились!</Title>
            <Body style={{ textAlign: 'center', marginTop: 8 }}>
              {couple?.partner?.name ?? 'Партнёр'} теперь с вами в одном пространстве.
            </Body>
          </Animated.View>
        </View>
        <Animated.View entering={FadeInDown.delay(500).duration(600)} style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
            <IconCalendar size={18} color={colors.link} />
            <Text style={{ flexShrink: 1, textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>Когда вы начали встречаться?</Text>
          </View>
          <Input
            placeholder="14.02.2024"
            value={date}
            onChangeText={(t) => setDate(maskRuDate(t))}
            keyboardType="number-pad"
            accessibilityLabel="Дата начала отношений"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          {error && (
            <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} entering={FadeIn} style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.accent }}>
              {error}
            </Animated.Text>
          )}
          <Button title="Начать счёт дней" loading={save.isPending} onPress={submit} />
          <Pressable accessibilityRole="button" onPress={finish} style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.link }}>Позже</Text>
          </Pressable>
        </Animated.View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
