import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { forwardRef, useEffect, useImperativeHandle } from 'react';
import type { PlayerState } from '@vdvoem/shared';
import { View } from 'react-native';
import { Text } from '../text';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, cancelAnimation } from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { usePaired } from '../../lib/queries';
import { fonts } from '../../theme';
import { Mood } from '../Mood';
import type { SurfaceProps, VideoHandle } from './types';

/**
 * Музыка вместе: аудиофайл или поток играет синхронно у обоих и не останавливается,
 * когда приложение свёрнуто или экран заблокирован. На экране блокировки — плеер с паузой.
 */
export const AudioSurface = forwardRef<VideoHandle, SurfaceProps>(function AudioSurface({ session, onSample }, ref) {
  const player = useAudioPlayer(session.url, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const partner = usePaired()?.partner?.name;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => undefined);
    try {
      player.setActiveForLockScreen(true, {
        title: session.title || 'Наша музыка',
        artist: partner ? `Слушаем с ${partner}` : 'Вдвоём',
      });
    } catch {
      // старые устройства без медиасессии: просто играем
    }
    return () => {
      try {
        player.setActiveForLockScreen(false);
      } catch {}
    };
  }, [player, session.title, partner]);

  useImperativeHandle(ref, () => ({
    play: () => player.play(),
    pause: () => player.pause(),
    seek: (t) => {
      player.seekTo(t).catch(() => undefined);
    },
    setRate: (r) => {
      try {
        player.setPlaybackRate(r);
      } catch {}
    },
  }));

  // Пауза с экрана блокировки или из наушников видна синхронизатору как смена состояния,
  // которую он не заказывал, — он сам отправит её партнёру.
  useEffect(() => {
    const state: PlayerState = !status.isLoaded
      ? 'idle'
      : status.isBuffering
        ? 'buffering'
        : status.playing
          ? 'playing'
          : status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.25)
            ? 'ended'
            : 'paused';
    onSample({ time: status.currentTime, duration: status.duration || null, state });
  }, [status, onSample]);

  // Пластинка крутится, пока играет музыка.
  const spin = useSharedValue(0);
  useEffect(() => {
    if (status.playing) spin.value = withRepeat(withTiming(spin.value + 360, { duration: 6000, easing: Easing.linear }), -1);
    else cancelAnimation(spin);
  }, [status.playing, spin]);
  const disc = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C0E20' }}>
      <Animated.View style={[{ position: 'absolute' }, disc]}>
        <Svg width={190} height={190} aria-hidden>
          <Defs>
            <RadialGradient id="v" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#3A1D3F" />
              <Stop offset="1" stopColor="#120812" />
            </RadialGradient>
          </Defs>
          <Circle cx={95} cy={95} r={94} fill="url(#v)" />
          {[80, 66, 52].map((r) => (
            <Circle key={r} cx={95} cy={95} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={1} fill="none" />
          ))}
          <Circle cx={95} cy={95} r={30} fill="#D63A62" />
          <Circle cx={95} cy={95} r={4} fill="#1C0E20" />
        </Svg>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 8, left: 12, flexDirection: 'row', alignItems: 'flex-end' }}>
        <Mood mood={status.playing ? 'love' : 'sleep'} size={62} />
      </View>
      <View style={{ position: 'absolute', bottom: 8, right: 12 }}>
        <Mood mood={status.playing ? 'miss' : 'sleep'} size={62} />
      </View>
      {status.isBuffering && (
        <Text style={{ position: 'absolute', top: 10, fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.7)' }}>Загружаем трек…</Text>
      )}
    </View>
  );
});
