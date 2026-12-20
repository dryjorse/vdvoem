import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

/**
 * Поворот экрана и нижняя панель — нативные модули, добавленные в этой версии.
 * Подключаем лениво: на старой сборке без них плеер работает, просто без полного экрана.
 */
function native<T>(load: () => T): T | null {
  try {
    return load();
  } catch {
    return null;
  }
}
const Orientation = native(() => require('expo-screen-orientation') as typeof import('expo-screen-orientation'));
const NavigationBar = Platform.OS === 'android' ? native(() => require('expo-navigation-bar') as typeof import('expo-navigation-bar')) : null;

const lock = (o: 'landscape' | 'portrait') => {
  if (!Orientation) return;
  const L = Orientation.OrientationLock;
  native(() => Orientation.lockAsync(o === 'landscape' ? L.LANDSCAPE : L.PORTRAIT_UP).catch(() => undefined));
};

/** Нижняя панель Android (кнопки или полоска жестов): в полном экране прячем, свайп от края вернёт её. */
const navBar = (visible: boolean) => {
  if (!NavigationBar) return;
  native(() => NavigationBar.setVisibilityAsync(visible ? 'visible' : 'hidden').catch(() => undefined));
};

/** Полноэкранный режим: поворачиваем в ландшафт, прячем всё, кроме видео и панели. */
function useFullscreen() {
  const [fs, setFs] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (fs) lock('landscape');
    else if (was.current) lock('portrait');
    if (fs || was.current) navBar(!fs);
    was.current = fs;
  }, [fs]);
  // Уходим с плеера — возвращаем телефон в портрет и системные кнопки.
  useEffect(() => () => {
    if (!was.current) return;
    lock('portrait');
    navBar(true);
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

  // Старт фильма привязан к серверному времени, а не к концу анимации занавеса.
  // Считаем прямо при отрисовке, чтобы ни на кадр не показать видео раньше занавеса.
  // Момент старта по часам телефона фиксируем один раз на сеанс: если смещение часов уточнится
  // посреди интро, занавес не исчезнет раньше времени (он сам тоже считает от этого же момента).
  const introKey = session ? `${session.id}:${session.anchorAt}` : '';
  const startAt = useRef({ key: '', localAt: 0 });
  if (session && startAt.current.key !== introKey) {
    startAt.current = { key: introKey, localAt: session.anchorAt - useClock.getState().offset };
  }
  const [doneKey, setDoneKey] = useState('');
  const introDone = !session || doneKey === introKey || startAt.current.localAt <= Date.now();
  useEffect(() => {
    if (!session) return;
    const key = introKey;
    const id = setTimeout(() => setDoneKey(key), Math.max(0, startAt.current.localAt - Date.now()));
    return () => clearTimeout(id);
  }, [introKey]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const curtain = !introDone && (
    <Curtain
      key={`${session.id}:${session.anchorAt}`}
      startsAt={startAt.current.localAt}
      title={title}
      subtitle={`${myName} и ${partnerName} ${isAudio ? 'слушают' : 'смотрят'} вместе`}
      myName={myName}
      partnerName={partnerName}
    />
  );

  // В окне «картинка в картинке» — только видео, без панели; в полном экране — видео и панель.
  const big = (fs && canFullscreen) || inPip;
  // Одно и то же дерево в обоих режимах: видео не пересоздаётся (иначе плеер грузится заново и мигает).
  return (
    <View style={{ flex: 1, backgroundColor: big ? '#000' : DARK }}>
      <StatusBar hidden={big} style="light" />
      <View style={{ flex: 1, paddingTop: big ? 0 : insets.top, paddingBottom: big ? 0 : insets.bottom }}>
        {!big && (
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
        )}

        <View style={big ? { flex: 1 } : { width: '100%', aspectRatio: isAudio ? 16 / 10 : 16 / 9, backgroundColor: '#000' }}>
          {surface}
          {!inPip && <ReactionLayer />}
          {/* Касания по видео (и по YouTube тоже) — в нашу панель: пауза и перемотка общие. */}
          {full && !isAudio && !inPip && (
            <View style={big ? { position: 'absolute', top: 0, left: insets.left, right: insets.right, bottom: insets.bottom } : { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
              <PlayerOverlay
                key={big ? 'fs' : 'inline'}
                control={control}
                fullscreen={big}
                top={
                  big ? (
                    <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      {/* Название по центру экрана, независимо от ширины плашки слева */}
                      <View pointerEvents="none" style={{ position: 'absolute', left: 190, right: 190, alignItems: 'center' }}>
                        <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 15, color: '#FFFFFF' }}>
                          {title}
                        </Text>
                      </View>
                      <PartnerPill name={partnerName} online={online} playing={playing} />
                      <GlassButton label="Выйти из полноэкранного режима" onPress={() => setFs(false)}>
                        <IconShrink />
                      </GlassButton>
                    </View>
                  ) : undefined
                }
                bottomRight={
                  !big && canFullscreen ? (
                    <GlassButton label="Во весь экран" size={36} onPress={() => setFs(true)} style={{ backgroundColor: 'transparent' }}>
                      <IconExpand />
                    </GlassButton>
                  ) : undefined
                }
                bottomBelow={big ? <ReactionBar compact /> : undefined}
              />
            </View>
          )}
        </View>

        {!big && isAudio && full && (
          <View style={{ height: 132 }}>
            <PlayerOverlay control={control} fullscreen={false} pinned bare />
          </View>
        )}
        {!big && !full && <NoControlNote />}
        {!big && (
          <View style={{ paddingVertical: 12 }}>
            <ReactionBar />
          </View>
        )}
        {!big && <MiniChat sessionId={session.id} placeholder={isAudio ? 'Комментарий к треку' : 'Комментарий к фильму'} />}
      </View>
      {!inPip && curtain}
    </View>
  );
}
