import { useMutation, useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text, TextInput, MAX_FONT_SCALE } from '../components/text';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line } from 'react-native-svg';
import { INVITE_CODE_LENGTH } from '@vdvoem/shared';
import { IconCopy, IconLink, IconShare } from '../components/icons';
import { PulseRing } from '../components/PulseRing';
import { Segmented } from '../components/Segmented';
import { Avatar, Body, Button, Label, Screen, Tap, Title, Toast, s as ui } from '../components/ui';
import { api } from '../lib/api';
import { INVITE_URL_BASE } from '../lib/config';
import { useJustConnected } from '../lib/justConnected';
import { usePendingInvite } from '../lib/pendingInvite';
import { keys, queryClient } from '../lib/queryClient';
import { useSession } from '../lib/session';
import { colors, fonts, gradients } from '../theme';
import { KEYBOARD_GAP } from '../lib/keyboard';

type Tab = 'mine' | 'enter';

export default function Invite() {
  const pending = usePendingInvite();
  const [tab, setTab] = useState<Tab>(pending.code ? 'enter' : 'mine');
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const { me, signOut } = useSession();
  // Ссылка могла прийти, когда экран уже открыт: переключаемся на ввод кода.
  useEffect(() => {
    if (pending.code) setTab('enter');
  }, [pending.code]);

  return (
    <Screen glow="right">
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>Шаг 3 из 3</Label>
          <Pressable accessibilityRole="button" onPress={signOut} hitSlop={10}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.link }}>Выйти</Text>
          </Pressable>
        </View>
        <Animated.View entering={FadeInDown.duration(550)} style={{ marginTop: 18 }}>
          <Title>Пригласите пару</Title>
          <Body style={{ marginTop: 8 }}>
            Отправьте код или ссылку. Как только партнёр присоединится, у вас появится общее пространство.
          </Body>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(80).duration(550)} style={{ marginTop: 20 }}>
          <Segmented
            options={[
              { key: 'mine', label: 'Мой код' },
              { key: 'enter', label: 'У меня есть код' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </Animated.View>
        {tab === 'mine' ? (
          <MyCode myName={me?.name} onToast={setToast} />
        ) : (
          <EnterCode key={pending.code ?? ''} initial={pending.code ?? ''} onDone={() => pending.set(null)} />
        )}
      </KeyboardAwareScrollView>
      <Toast text={toast} onHide={hideToast} />
    </Screen>
  );
}

function MyCode({ myName, onToast }: { myName?: string; onToast: (t: string) => void }) {
  const invite = useQuery({ queryKey: ['invite'], queryFn: api.invite });
  const code = invite.data?.inviteCode;
  const link = code ? `${INVITE_URL_BASE}/${code}` : '';

  return (
    <View style={{ flex: 1, gap: 16, marginTop: 18 }}>
      <Animated.View entering={FadeInDown.duration(500)} style={[ui.card, { padding: 20, gap: 16, borderRadius: 24 }]}>
        <Label>Ваш код приглашения</Label>
        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityLabel={code ? `Код ${code.split('').join(' ')}` : 'Загружаем код'}>
          {Array.from({ length: INVITE_CODE_LENGTH }).map((_, i) => (
            <Animated.View key={`${code}-${i}`} entering={code ? ZoomIn.delay(150 + i * 70).springify() : undefined} style={{ flex: 1 }}>
              <LinearGradient
                colors={['#FFF0EA', '#FFE0E7']}
                style={{ height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.accentDeep }}>{code?.[i] ?? '·'}</Text>
              </LinearGradient>
            </Animated.View>
          ))}
        </View>
        {invite.isError && (
          <Pressable onPress={() => invite.refetch()}>
            <Text style={{ fontFamily: fonts.bold, color: colors.accent }}>
              {(invite.error as Error).message}. Нажмите, чтобы повторить
            </Text>
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            style={{ flex: 1 }}
            title="Поделиться ссылкой"
            disabled={!code}
            icon={<IconShare size={18} color="#FFFFFF" />}
            onPress={() => Share.share({ message: `Присоединяйся ко мне во «Вдвоём»: ${link}` })}
          />
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Скопировать код"
            disabled={!code}
            onPress={async () => {
              await Clipboard.setStringAsync(code!);
              onToast(`Код ${code} скопирован`);
            }}
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              borderWidth: 1.5,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IconCopy size={20} color={colors.link} />
          </Tap>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(160).duration(500)} style={{ flex: 1, minHeight: 230 }}>
        <LinearGradient
          colors={gradients.invite}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ flex: 1, borderRadius: 24, padding: 20, alignItems: 'center', justifyContent: 'center', gap: 14 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
              <PulseRing size={64} />
              <Avatar who="me" name={myName} size={64} ring="transparent" />
            </View>
            <Svg width={56} height={10} aria-hidden>
              <Line x1={4} y1={5} x2={52} y2={5} stroke="#E98AA2" strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 6" />
            </Svg>
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                borderWidth: 2.5,
                borderStyle: 'dashed',
                borderColor: '#E98AA2',
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.link }}>?</Text>
            </View>
          </View>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.text }}>Ждём вашу половинку</Text>
          <Text style={{ fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.textMuted, textAlign: 'center' }}>
            Когда партнёр введёт код, мы сразу соединим вас.
          </Text>
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

function EnterCode({ initial, onDone }: { initial: string; onDone: () => void }) {
  const [code, setCode] = useState(initial);
  const join = useMutation({
    mutationFn: (c: string) => api.join(c),
    onSuccess: (couple) => {
      onDone();
      useJustConnected.getState().set(true);
      queryClient.setQueryData(keys.couple, couple);
    },
  });
  const ready = code.length === INVITE_CODE_LENGTH;

  useEffect(() => {
    if (initial.length === INVITE_CODE_LENGTH) join.mutate(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ flex: 1, marginTop: 22 }}>
      <Animated.View entering={FadeInDown.duration(500)} style={{ gap: 8 }}>
        <Label style={{ color: colors.text }}>Код партнёра</Label>
        <TextInput
          accessibilityLabel="Код партнёра"
          value={code}
          onChangeText={(t) => setCode(t.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, INVITE_CODE_LENGTH))}
          placeholder="K7M2QX"
          placeholderTextColor="#E7C3CC"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={INVITE_CODE_LENGTH}
          returnKeyType="go"
          onSubmitEditing={() => ready && join.mutate(code)}
          style={{
            height: 64,
            borderRadius: 18,
            borderWidth: 1.5,
            borderColor: join.isError ? colors.accent : colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 18,
            fontFamily: fonts.display,
            fontSize: 22,
            letterSpacing: 6,
            color: colors.text,
          }}
        />
        {join.isError && (
          <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} entering={FadeIn} style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.accent }}>
            {(join.error as Error).message}
          </Animated.Text>
        )}
        <Body style={{ fontSize: 14, lineHeight: 21, marginTop: 4 }}>
          Попросите партнёра открыть «Вдвоём» и нажать «Мой код».
        </Body>
      </Animated.View>
      <Animated.View
        entering={FadeInDown.delay(120).duration(500)}
        style={[ui.card, { marginTop: 22, padding: 16, borderRadius: 20, flexDirection: 'row', gap: 14, alignItems: 'center' }]}
      >
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
          <IconLink color={colors.accent} />
        </View>
        <Text style={{ flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted }}>
          <Text style={{ fontFamily: fonts.extrabold, color: colors.text }}>Есть ссылка? </Text>
          Просто откройте её, подключение произойдёт автоматически.
        </Text>
      </Animated.View>
      <View style={{ flex: 1, minHeight: 24 }} />
      <Button title="Подключиться" disabled={!ready} loading={join.isPending} onPress={() => join.mutate(code)} />
    </View>
  );
}
