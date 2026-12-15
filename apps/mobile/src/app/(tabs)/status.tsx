import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../../components/text';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { daysTogether, MOOD_META, MOODS, type Mood as MoodKey } from '@vdvoem/shared';
import { IconCheck, IconPhone } from '../../components/icons';
import { Mood } from '../../components/Mood';
import { Body, Button, Input, Screen, Tap, Title, Toast, s as ui } from '../../components/ui';
import { usePaired, useSetStatus, useStatuses } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { ago } from '../../lib/time';
import { colors, fonts, gradients } from '../../theme';
import { KEYBOARD_GAP } from '../../lib/keyboard';

const PRESETS = MOODS.filter((m) => m !== 'custom');

export default function Status() {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  const { mine, partner } = useStatuses();
  const setStatus = useSetStatus();
  const [mood, setMood] = useState<MoodKey>(mine?.mood ?? 'miss');
  const [own, setOwn] = useState(mine?.mood === 'custom' ? (mine.text ?? '') : '');
  const [customText, setCustomText] = useState<string | null>(mine?.mood === 'custom' ? mine.text : null);
  const [flip, setFlip] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const partnerName = couple?.partner?.name ?? 'партнёр';
  const narrow = useWindowDimensions().width < 380;

  useEffect(() => {
    if (mine) setMood(mine.mood);
  }, [mine?.mood]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (m: MoodKey, text: string | null = null) => {
    setMood(m);
    setCustomText(text);
    setFlip((n) => n + 1);
  };
  const label = mood === 'custom' ? customText || 'Свой статус' : mood === 'miss' ? 'Скучаю по тебе' : MOOD_META[mood].label;

  return (
    <Screen edges={['top']} glow="none">
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}>
        <Animated.View entering={FadeInDown.duration(550)}>
          <Title style={{ fontSize: 24 }}>Мой статус</Title>
          <Body style={{ fontSize: 15, marginTop: 4 }}>Так {partnerName} увидит его на экране телефона</Body>
        </Animated.View>

        {/* Превью виджета */}
        <Animated.View entering={FadeInDown.delay(80).duration(550)}>
          <LinearGradient
            colors={gradients.widget}
            locations={[0, 0.55, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ minHeight: 214, borderRadius: 28, padding: 18, flexDirection: 'row', gap: 14, overflow: 'hidden' }}
          >
            <Animated.View
              key={flip}
              entering={ZoomIn.springify().damping(14)}
              style={{ width: '50%', maxWidth: 150, minHeight: 150, borderRadius: 28, backgroundColor: colors.surface, padding: 14, justifyContent: 'space-between' }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Mood mood={mood} size={62} />
                <View style={{ width: 12, height: 12, marginTop: 4, borderRadius: 6, backgroundColor: MOOD_META[mood].color }} />
              </View>
              <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 15, lineHeight: 18, color: colors.text }}>
                {label}
              </Text>
              <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
                {me?.name} · только что
              </Text>
            </Animated.View>
            <View style={{ flex: 1, gap: 12 }}>
              <View style={{ minHeight: 69, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' }}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text }}>
                  {couple?.startedOn ? daysTogether(couple.startedOn).toLocaleString('ru-RU') : '—'}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
                  дней вместе
                </Text>
              </View>
              <View style={{ minHeight: 69, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {!narrow && <Mood mood={partner?.mood ?? 'custom'} size={46} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
                    {couple?.partner?.name}
                  </Text>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 13, lineHeight: 15, color: colors.text }}>
                    {partner ? partner.text || MOOD_META[partner.mood].label : '—'}
                  </Text>
                </View>
              </View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Выбор настроения */}
        <Animated.View entering={FadeInDown.delay(160).duration(550)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {PRESETS.map((m) => {
            const selected = mood === m;
            return (
              <Tap
                key={m}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => pick(m)}
                style={{
                  width: '48%',
                  flexGrow: 1,
                  minHeight: 54,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  backgroundColor: colors.surface,
                  borderWidth: 2,
                  borderColor: selected ? colors.accent : colors.chipBorder,
                  ...(selected ? { ...ui.card, shadowOpacity: 0.18 } : {}),
                }}
              >
                <Mood mood={m} size={36} />
                <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.text }}>
                  {MOOD_META[m].label}
                </Text>
              </Tap>
            );
          })}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(240).duration(550)} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input
              placeholder="Свой статус: «Купил пиццу»"
              value={own}
              onChangeText={setOwn}
              maxLength={60}
              accessibilityLabel="Свой статус"
              returnKeyType="done"
              onSubmitEditing={() => own.trim() && pick('custom', own.trim())}
            />
          </View>
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Применить свой статус"
            onPress={() => own.trim() && pick('custom', own.trim())}
            style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}
          >
            <IconCheck size={20} color={colors.link} />
          </Tap>
        </Animated.View>

        <Button
          title="Отправить статус"
          loading={setStatus.isPending}
          onPress={() =>
            setStatus.mutate(
              { mood, text: mood === 'custom' ? (customText ?? undefined) : undefined },
              {
                onSuccess: () => setToast(`Готово! ${partnerName} уже видит ваш статус`),
                onError: (e) => setToast((e as Error).message),
              },
            )
          }
        />
        {mine && (
          <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
            Последний раз обновлён {ago(mine.updatedAt)}
          </Text>
        )}

        <View style={[ui.card, { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 18 }]}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#ECE3FF', alignItems: 'center', justifyContent: 'center' }}>
            <IconPhone size={20} color="#6A44C9" />
          </View>
          <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted }}>
            <Text style={{ fontFamily: fonts.extrabold, color: colors.text }}>Виджет «Вдвоём». </Text>
            {Platform.OS === 'ios'
              ? 'Удерживайте палец на экране «Домой», нажмите «+» и найдите «Вдвоём»: там статус ' + partnerName + ' и дни вместе'
              : 'Удерживайте палец на рабочем столе, откройте «Виджеты» и найдите «Вдвоём»: там статус ' + partnerName + ' и дни вместе'}
          </Text>
        </View>
      </KeyboardAwareScrollView>
      <Toast text={toast} onHide={hideToast} bottom={20} />
    </Screen>
  );
}
