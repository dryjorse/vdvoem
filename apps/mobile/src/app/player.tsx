import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Text, TextInput } from '../components/text';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';
import { REACTIONS, type WatchControlInput } from '@vdvoem/shared';
import { IconBack, IconSend } from '../components/icons';
import { Curtain } from '../components/watch/Curtain';
import { REACTION_EMOJI, ReactionLayer } from '../components/watch/Reactions';
import type { VideoHandle } from '../components/watch/types';
import { VideoSurface } from '../components/watch/VideoSurface';
import { Tap } from '../components/ui';
import { api } from '../lib/api';
import { usePaired, useWatch } from '../lib/queries';
import { useWatchChat } from '../lib/watchChat';
import { keys, queryClient } from '../lib/queryClient';
import { getSocket, useLive } from '../lib/realtime';
import { useSession } from '../lib/session';
import { pip } from '../lib/pip';
import { useClock } from '../lib/watchBus';
import { useWatchProgress, useWatchSync } from '../lib/useWatchSync';
import { colors, fonts } from '../theme';

const DARK = '#1C0E20';

function fmt(t: number) {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export default function Player() {
  const { data: session } = useWatch();
  const couple = usePaired();
  const online = useLive((s) => s.partnerOnline);
  const handle = useRef<VideoHandle>(null);
  const introLeft = session ? session.anchorAt - (Date.now() + useClock.getState().offset) : 0;
  const [introDone, setIntroDone] = useState(introLeft <= 0);
  // Старт фильма привязан к серверному времени, а не к концу анимации шторки.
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

  if (!session) return <View style={{ flex: 1, backgroundColor: DARK }} />;

  // Сервисы без управления (Vimeo, Rutube…) запускаем ровно в момент старта, чтобы у обоих видео пошло одновременно.
  const surface = full || introDone ? <VideoSurface ref={handle} session={session} onSample={onSample} /> : <View style={{ flex: 1, backgroundColor: '#000' }} />;
  // В окне «картинка в картинке» показываем только видео.
  if (inPip) return <View style={{ flex: 1, backgroundColor: '#000' }}>{surface}</View>;

  return (
    <View style={{ flex: 1, backgroundColor: DARK }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
          <Tap accessibilityRole="button" accessibilityLabel="Свернуть" onPress={() => router.back()} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}>
            <IconBack size={20} color="#FFFFFF" />
          </Tap>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 16, color: '#FFFFFF' }}>
              {session.title || (isAudio ? 'Слушаем вместе' : 'Смотрим вместе')}
            </Text>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: online ? '#7FE0A8' : 'rgba(255,255,255,0.6)' }}>
              {couple?.partner?.name} {online ? (isAudio ? 'слушает с вами' : 'смотрит с вами') : 'не в сети'}
            </Text>
          </View>
          {canPip && (
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Картинка в картинке"
              onPress={() => (Platform.OS === 'android' ? pip.enter() : handle.current?.pip?.())}
              style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <Rect x={3} y={5} width={18} height={14} rx={2} />
                <Rect x={12} y={12} width={7} height={5} rx={1} fill="#FFFFFF" />
              </Svg>
            </Tap>
          )}
          <Pressable accessibilityRole="button" onPress={() => end.mutate()} hitSlop={8}>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 14, color: '#FF8FA8' }}>Завершить</Text>
          </Pressable>
        </View>

        <View style={{ width: '100%', aspectRatio: isAudio ? 16 / 10 : 16 / 9, backgroundColor: '#000' }}>
          {surface}
          {/* Касание по видео YouTube ставило паузу только у себя. Теперь это общая пауза/play. */}
          {full && !isAudio && session.provider !== 'file' && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Пауза или продолжить"
              onPress={() => control(useWatchProgress.getState().playing ? 'pause' : 'play')}
              style={StyleSheet.absoluteFill}
            />
          )}
          <ReactionLayer />
        </View>

        {full ? (
          <Controls control={control} />
        ) : (
          <Text style={{ marginHorizontal: 16, marginTop: 12, fontFamily: fonts.semibold, fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>
            Этот сервис не даёт управлять плеером: вы стартовали вместе, дальше пауза у каждого своя.
          </Text>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, paddingVertical: 12 }}>
          {REACTIONS.map((k) => (
            <Tap
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`Реакция ${k}`}
              onPress={() => getSocket()?.emit('watch:react', { kind: k, position: useWatchProgress.getState().time })}
              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontSize: 24 }}>{REACTION_EMOJI[k]}</Text>
            </Tap>
          ))}
        </View>

        <MiniChat sessionId={session?.id} placeholder={isAudio ? 'Комментарий к треку' : 'Комментарий к фильму'} />
      </SafeAreaView>
      {!introDone && introLeft > 0 && <Curtain durationMs={introLeft} onDone={() => {}} />}
    </View>
  );
}

/** Полоса прогресса и кнопки. Перерисовываются сами по себе, а не весь экран с чатом. */
const Controls = memo(function Controls({ control }: { control: (a: WatchControlInput['action'], position?: number) => void }) {
  const { time, duration, playing } = useWatchProgress();
  const [barW, setBarW] = useState(0);
  const dur = duration ?? 0;
  const pct = dur > 0 ? Math.min(1, time / dur) : 0;
  const now = () => useWatchProgress.getState().time;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel="Позиция просмотра"
        onPress={(e) => {
          if (dur && barW) control('seek', (e.nativeEvent.locationX / barW) * dur);
        }}
        onLayout={(e) => setBarW(e.nativeEvent.layout.width)}
        style={{ height: 18, justifyContent: 'center' }}
      >
        <View style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: colors.accent }} />
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.7)', width: 64 }}>{fmt(time)}</Text>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Tap accessibilityRole="button" accessibilityLabel="Назад на 10 секунд" onPress={() => control('seek', Math.max(0, now() - 10))} style={ctl}>
            <Text style={ctlText}>−10</Text>
          </Tap>
          <Tap
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Пауза' : 'Играть'}
            onPress={() => control(useWatchProgress.getState().playing ? 'pause' : 'play')}
            style={[ctl, { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent }]}
          >
            <Text style={[ctlText, { fontSize: 20 }]}>{playing ? '❚❚' : '▶'}</Text>
          </Tap>
          <Tap accessibilityRole="button" accessibilityLabel="Вперёд на 10 секунд" onPress={() => control('seek', now() + 10)} style={ctl}>
            <Text style={ctlText}>+10</Text>
          </Tap>
        </View>
        <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.7)', width: 64, textAlign: 'right' }}>{dur ? fmt(dur) : '--:--'}</Text>
      </View>
    </View>
  );
});

const ctl = { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center' as const, justifyContent: 'center' as const };
const ctlText = { fontFamily: fonts.extrabold, fontSize: 15, color: '#FFFFFF' };

/** Переписка прямо под фильмом — своя у каждого сеанса, в основной чат не попадает. */
const MiniChat = memo(function MiniChat({ sessionId, placeholder }: { sessionId?: string; placeholder: string }) {
  const { items: all, send, myId } = useWatchChat(sessionId);
  const [text, setText] = useState('');
  // Список перевёрнут: новые снизу, значит первым элементом идёт самое новое.
  const items = useMemo(() => [...all].reverse(), [all]);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)' }}>
      {items.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
          <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 13, color: 'rgba(255,255,255,0.55)' }}>
            Чат этого просмотра. Он не попадёт в основную переписку и исчезнет, когда закончите.
          </Text>
        </View>
      ) : (
        <FlatList
          inverted
          data={items}
          keyExtractor={(m) => m.clientId ?? m.id}
          contentContainerStyle={{ padding: 14, gap: 6 }}
          renderItem={({ item }) => {
            const mine = item.senderId === myId;
            return (
              <Pressable
                accessibilityRole={item.failed ? 'button' : undefined}
                accessibilityLabel={item.failed ? `Не отправлено: ${item.text}. Повторить` : undefined}
                disabled={!item.failed}
                onPress={() => send(item.text, item)}
                style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', opacity: item.pending ? 0.6 : 1 }}
              >
                <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: mine ? colors.accent : 'rgba(255,255,255,0.14)' }}>
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' }}>{item.text}</Text>
                </View>
                {item.failed && (
                  <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: '#FF9FB5', textAlign: 'right', marginTop: 2 }}>Не отправлено. Повторить</Text>
                )}
              </Pressable>
            );
          }}
        />
      )}
      <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor="rgba(255,255,255,0.45)"
          accessibilityLabel="Сообщение"
          onSubmitEditing={() => {
            if (text.trim()) send(text.trim());
            setText('');
          }}
          returnKeyType="send"
          style={{ flex: 1, minHeight: 44, paddingVertical: 10, borderRadius: 22, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 14 }}
        />
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Отправить"
          onPress={() => {
            if (text.trim()) send(text.trim());
            setText('');
          }}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
        >
          <IconSend size={18} color="#FFFFFF" />
        </Tap>
      </View>
    </KeyboardAvoidingView>
  );
});
