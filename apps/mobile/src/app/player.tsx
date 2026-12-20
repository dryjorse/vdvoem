import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/text';
import { Curtain } from '../components/watch/Curtain';
import { MiniChat } from '../components/watch/MiniChat';
import {
  GlassButton,
  IconDown,
  IconExpand,
  IconPip,
  IconShrink,
  NoControlNote,
  PartnerPill,
  PlayerOverlay,
  ReactionBar,
} from '../components/watch/PlayerChrome';
import { ReactionLayer } from '../components/watch/Reactions';
import type { VideoHandle } from '../components/watch/types';
import { VideoSurface } from '../components/watch/VideoSurface';
import { api } from '../lib/api';
import { pip } from '../lib/pip';
import { usePaired, useWatch } from '../lib/queries';
import { keys, queryClient } from '../lib/queryClient';
import { useLive } from '../lib/realtime';
import { useSession } from '../lib/session';
import { useWatchProgress, useWatchSync } from '../lib/useWatchSync';
import { useClock } from '../lib/watchBus';
import { fonts } from '../theme';

const DARK = '#1C0E20';

const lock = (o: ScreenOrientation.OrientationLock) => {
  ScreenOrientation.lockAsync(o).catch(() => undefined);
};

/** Полноэкранный режим: поворачиваем в ландшафт, прячем всё, кроме видео и панели. */
function useFullscreen() {
  const [fs, setFs] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (fs) lock(ScreenOrientation.OrientationLock.LANDSCAPE);
    else if (was.current) lock(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    was.current = fs;
  }, [fs]);
  // Уходим с плеера — возвращаем телефон в портрет.
  useEffect(() => () => {
    if (was.current) lock(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  }, []);
  // Системная «Назад» в полном экране сначала выходит из него.
  useEffect(() => {
    if (!fs || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFs(false);
      return true;
    });
    return () => sub.remove();
  }, [fs]);
  return [fs, setFs] as const;
}

export default function Player() {
  const { data: session } = useWatch();
  const couple = usePaired();
  const myName = useSession((s) => s.me?.name) ?? 'Вы';
  const partnerName = couple?.partner?.name ?? 'Партнёр';
  const online = useLive((s) => s.partnerOnline);
  const playing = useWatchProgress((s) => s.playing);
  const handle = useRef<VideoHandle>(null);
  const insets = useSafeAreaInsets();
  const [fs, setFs] = useFullscreen();

  const introLeft = session ? session.anchorAt - (Date.now() + useClock.getState().offset) : 0;
  const [introDone, setIntroDone] = useState(introLeft <= 0);
  // Старт фильма привязан к серверному времени, а не к концу анимации занавеса.
  useEffect(() => {
    if (!session) return;
    const left = session.anchorAt - (Date.now() + useClock.getState().offset);
    if (left <= 0) return setIntroDone(true);
    setIntroDone(false);
    const id = setTimeout(() => setIntroDone(true), left);
    return () => clearTimeout(id);
  }, [session?.id, session?.anchorAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const full = session?.sync === 'full';
  const isAudio = session?.provider === 'audio';
  const canFullscreen = !isAudio && full;
  const inPip = pip.useIsInPip();
  const canPip = !isAudio && (pip.available() || (Platform.OS === 'ios' && session?.provider === 'file'));
  // Свернули приложение во время фильма — он продолжается в маленьком окне (Android).
  useEffect(() => {
    if (isAudio) return;
    pip.setAuto(true);
    return () => {
      pip.setAuto(false);
    };
  }, [isAudio]);

  // Сеанс завершён (нами или партнёром): закрываем плеер.
  useEffect(() => {
    if (session === null || session?.stage === 'ended') router.back();
  }, [session]);

  // Вся синхронизация — в WatchSync: серверное состояние, пороги, без эха и петель play/pause.
  const { onSample, control } = useWatchSync(session, handle);
  const end = useMutation({
    mutationFn: api.endWatch,
    onSuccess: () => queryClient.setQueryData(keys.watch, null),
  });
  const enterPip = useCallback(() => (Platform.OS === 'android' ? pip.enter() : handle.current?.pip?.()), []);

  if (!session) return <View style={{ flex: 1, backgroundColor: DARK }} />;

  const title = session.title || (isAudio ? 'Слушаем вместе' : 'Смотрим вместе');
  // Сервисы без управления (Vimeo, Rutube…) запускаем ровно в момент старта, чтобы у обоих видео пошло одновременно.
  const surface = full || introDone ? <VideoSurface ref={handle} session={session} onSample={onSample} /> : <View style={{ flex: 1, backgroundColor: '#000' }} />;
  // В окне «картинка в картинке» показываем только видео.
  if (inPip) return <View style={{ flex: 1, backgroundColor: '#000' }}>{surface}</View>;

  const curtain = !introDone && (
    <Curtain
      key={`${session.id}:${session.anchorAt}`}
      anchorAt={session.anchorAt}
      title={title}
      subtitle={`${myName} и ${partnerName} ${isAudio ? 'слушают' : 'смотрят'} вместе`}
      myName={myName}
      partnerName={partnerName}
    />
  );

  if (fs && canFullscreen) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <StatusBar hidden style="light" />
        {surface}
        <ReactionLayer />
        <View style={{ position: 'absolute', top: 0, bottom: 0, left: insets.left, right: insets.right }}>
          <PlayerOverlay
            control={control}
            fullscreen
            top={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <PartnerPill name={partnerName} online={online} playing={playing} />
                <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontFamily: fonts.display, fontSize: 15, color: '#FFFFFF' }}>
                  {title}
                </Text>
                <GlassButton label="Выйти из полноэкранного режима" onPress={() => setFs(false)}>
                  <IconShrink />
                </GlassButton>
              </View>
            }
            bottomBelow={<ReactionBar compact />}
          />
        </View>
        {curtain}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: DARK }}>
      <StatusBar style="light" />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
          <GlassButton label="Свернуть плеер" size={40} onPress={() => router.back()} style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
            <IconDown />
          </GlassButton>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 15, color: '#FFFFFF' }}>
              {title}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: online ? '#5EE09A' : 'rgba(255,255,255,0.4)' }} />
              <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 12, color: online ? '#9BEBC0' : 'rgba(255,255,255,0.6)' }}>
                {partnerName} {online ? (isAudio ? 'слушает с вами' : 'смотрит с вами') : 'не в сети'}
              </Text>
            </View>
          </View>
          {canPip && (
            <GlassButton label="Картинка в картинке" size={40} onPress={enterPip} style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
              <IconPip />
            </GlassButton>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Завершить просмотр для обоих"
            onPress={() => end.mutate()}
            hitSlop={6}
            style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,143,168,0.3)' : 'rgba(255,143,168,0.16)' })}
          >
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: '#FFB3C4' }}>Завершить</Text>
          </Pressable>
        </View>

        <View style={{ width: '100%', aspectRatio: isAudio ? 16 / 10 : 16 / 9, backgroundColor: '#000' }}>
          {surface}
          <ReactionLayer />
          {/* Касания по видео (и по YouTube тоже) — в нашу панель: пауза и перемотка общие. */}
          {full && !isAudio && (
            <PlayerOverlay
              control={control}
              fullscreen={false}
              bottomRight={
                canFullscreen ? (
                  <GlassButton label="Во весь экран" size={36} onPress={() => setFs(true)} style={{ backgroundColor: 'transparent' }}>
                    <IconExpand />
                  </GlassButton>
                ) : undefined
              }
            />
          )}
        </View>

        {isAudio && full && (
          <View style={{ height: 132 }}>
            <PlayerOverlay control={control} fullscreen={false} pinned bare />
          </View>
        )}
        {!full && <NoControlNote />}

        <View style={{ paddingVertical: 12 }}>
          <ReactionBar />
        </View>

        <MiniChat placeholder={isAudio ? 'Комментарий к треку' : 'Комментарий к фильму'} />
      </SafeAreaView>
      {curtain}
    </View>
  );
}
