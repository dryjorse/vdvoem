import { useMutation } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../../components/text';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { detectVideo, type WatchSessionDto } from '@vdvoem/shared';
import { IconCheck, IconLink, IconPlay } from '../../components/icons';
import { Mood } from '../../components/Mood';
import { PulseRing } from '../../components/PulseRing';
import { Avatar, Body, Button, Input, Screen, Title, s as ui } from '../../components/ui';
import { api } from '../../lib/api';
import { usePaired, useWatch } from '../../lib/queries';
import { keys, queryClient } from '../../lib/queryClient';
import { getSocket, useLive } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { colors, fonts, gradients } from '../../theme';
import { KEYBOARD_GAP } from '../../lib/keyboard';

const SERVICES = [
  { name: 'YouTube', full: true },
  { name: 'Видеофайл .mp4 / .m3u8', full: true },
  { name: 'Музыка .mp3 / .m4a (играет в фоне)', full: true },
  { name: 'Rutube', full: false },
  { name: 'VK Видео', full: false },
  { name: 'Vimeo', full: false },
  { name: 'Twitch', full: false },
];

export default function Watch() {
  const q = useWatch();
  const session = q.data;

  // Как только оба готовы, переходим в плеер.
  useEffect(() => {
    if (session?.stage === 'playing') router.push('/player');
  }, [session?.stage, session?.id]);

  if (q.isPending) {
    return (
      <Screen edges={['top']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }
  return session && session.stage !== 'ended' ? <Lobby session={session} /> : <Start />;
}

function Start() {
  const [url, setUrl] = useState('');
  const detected = useMemo(() => (url.trim() ? detectVideo(url) : null), [url]);
  const start = useMutation({
    mutationFn: api.startWatch,
    onSuccess: (w) => queryClient.setQueryData(keys.watch, w),
  });

  return (
    <Screen edges={['top']}>
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}>
        <Animated.View entering={FadeInDown.duration(550)}>
          <Title style={{ fontSize: 24 }}>Смотреть вместе</Title>
          <Body style={{ fontSize: 15, marginTop: 4 }}>Вставьте ссылку на фильм или трек, и он пойдёт у вас обоих одновременно</Body>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(550)}>
          <LinearGradient colors={gradients.watch} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ borderRadius: 28, padding: 20, gap: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              <Mood mood="love" size={84} />
              <Mood mood="think" size={84} />
            </View>
            <Input
              placeholder="Ссылка на видео или .mp3"
              value={url}
              onChangeText={setUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="Ссылка на видео"
              returnKeyType="go"
              onSubmitEditing={() => detected && start.mutate(url)}
            />
            {url.trim() !== '' && (
              <Animated.View entering={FadeIn} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <View style={{ flexShrink: 1, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: colors.surface, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  {detected ? <IconCheck size={14} color={colors.online} /> : <IconLink size={14} color={colors.accent} />}
                  <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.extrabold, fontSize: 13, color: colors.text }}>
                    {detected ? detected.label : 'Не похоже на ссылку'}
                  </Text>
                </View>
                {detected && (
                  <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.textMuted }}>
                    {detected.sync === 'full' ? 'Пауза и перемотка у обоих' : 'Одновременный старт'}
                  </Text>
                )}
              </Animated.View>
            )}
            {start.isError && <Text style={{ fontFamily: fonts.bold, color: colors.accent }}>{(start.error as Error).message}</Text>}
            <Button
              title="Позвать смотреть"
              icon={<IconPlay size={18} color="#FFFFFF" />}
              disabled={!detected}
              loading={start.isPending}
              onPress={() => start.mutate(url)}
            />
          </LinearGradient>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).duration(550)} style={[ui.card, { padding: 16, gap: 10 }]}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>Что можно смотреть</Text>
          {SERVICES.map((s) => (
            <View key={s.name} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text }}>{s.name}</Text>
              <Text style={{ flexShrink: 1, maxWidth: '50%', textAlign: 'right', fontFamily: fonts.bold, fontSize: 13, color: s.full ? colors.online : colors.textSecondary }}>
                {s.full ? 'полная синхронизация' : 'синхронный старт'}
              </Text>
            </View>
          ))}
        </Animated.View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function ReadyBadge({ ready }: { ready: boolean }) {
  return ready ? (
    <Animated.View entering={ZoomIn.springify()} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#DDF5E8' }}>
      <IconCheck size={13} color={colors.online} />
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, color: '#1F7A4C' }}>Готов</Text>
    </Animated.View>
  ) : (
    <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: colors.soft }}>
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, color: colors.textSecondary }}>Ждём…</Text>
    </View>
  );
}

function Lobby({ session }: { session: WatchSessionDto }) {
  const me = useSession((s) => s.me);
  const couple = usePaired();
  const online = useLive((s) => s.partnerOnline);
  const iAmReady = !!me && session.ready.includes(me.id);
  const partnerReady = !!couple?.partner && session.ready.includes(couple.partner.id);
  const label = detectVideo(session.url)?.label ?? 'Видео';
  const cancel = useMutation({ mutationFn: api.endWatch, onSuccess: () => queryClient.setQueryData(keys.watch, null) });

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}>
        <Animated.View entering={FadeInDown.duration(550)}>
          <Title style={{ fontSize: 24 }}>Скоро начнём</Title>
          <Body style={{ fontSize: 15, marginTop: 4 }}>Фильм стартует, когда вы оба нажмёте «Я готов»</Body>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(550)} style={[ui.card, { padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center' }]}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}>
            <IconPlay color={colors.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>
              {session.title || label}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
              {session.url}
            </Text>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).duration(550)}>
          <LinearGradient colors={gradients.invite} style={{ borderRadius: 24, padding: 20, flexDirection: 'row', justifyContent: 'space-around', gap: 12 }}>
            {[
              { who: 'me' as const, name: me?.name, ready: iAmReady, mood: 'love' as const },
              { who: 'partner' as const, name: couple?.partner?.name, ready: partnerReady, mood: 'think' as const },
            ].map((p) => (
              <View key={p.who} style={{ flex: 1, alignItems: 'center', gap: 10 }}>
                <View style={{ width: 96, height: 96, alignItems: 'center', justifyContent: 'center' }}>
                  {p.ready && <PulseRing size={96} color={colors.online} />}
                  <Mood mood={p.ready ? p.mood : 'sleep'} size={86} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
                  <Avatar who={p.who} name={p.name} size={24} ring="transparent" />
                  <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
                    {p.name}
                  </Text>
                </View>
                <ReadyBadge ready={p.ready} />
              </View>
            ))}
          </LinearGradient>
        </Animated.View>

        {!online && !partnerReady && (
          <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
            {couple?.partner?.name} сейчас не в приложении. Напишите в чат, что ждёте
          </Text>
        )}

        <Button
          title={iAmReady ? 'Я не готов' : 'Я готов'}
          variant={iAmReady ? 'soft' : 'primary'}
          onPress={() => getSocket()?.emit('watch:ready', !iAmReady)}
        />
        <Pressable accessibilityRole="button" onPress={() => cancel.mutate()} style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.link }}>Отменить просмотр</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
