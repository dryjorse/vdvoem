import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text, MAX_FONT_SCALE } from '../components/text';
import Animated, { FadeIn, FadeInUp, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isLiveCall } from '@vdvoem/shared';
import { ICONS, RoundButton } from '../components/call/CallControls';
import { CallRoom } from '../components/call/CallRoom';
import { Mood } from '../components/Mood';
import { PulseRing } from '../components/PulseRing';
import { acceptCall, hangupCall, startCall, useCall } from '../lib/calls';
import { usePaired } from '../lib/queries';
import { useSession } from '../lib/session';
import { fonts } from '../theme';

const BG = ['#2B1230', '#5A1F4A', '#8E2A5E'] as const;
const ringSound = require('../../assets/sounds/ring.wav');
const ringbackSound = require('../../assets/sounds/ringback.wav');

function duration(fromIso: string | null, now: number) {
  if (!fromIso) return '';
  const s = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Гудки: входящий звонок или ожидание ответа. */
function useRinging(kind: 'in' | 'out' | null) {
  const player = useAudioPlayer(kind === 'in' ? ringSound : ringbackSound);
  useEffect(() => {
    if (!kind) return;
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
    player.loop = true;
    player.seekTo(0);
    player.play();
    return () => {
      player.pause();
    };
  }, [kind, player]);
}

export default function CallScreen() {
  useKeepAwake();
  const { call, join, error, busy, enabled } = useCall();
  const me = useSession((s) => s.me);
  const partner = usePaired()?.partner;
  const name = partner?.name ?? 'Партнёр';
  const [now, setNow] = useState(Date.now());

  const live = isLiveCall(call);
  const incoming = !!call && call.status === 'ringing' && call.callerId !== me?.id;
  const outgoing = !!call && call.status === 'ringing' && call.callerId === me?.id;
  useRinging(incoming ? 'in' : outgoing ? 'out' : null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Звонок закончился: показываем итог и закрываем экран.
  useEffect(() => {
    if (live || error) return;
    const t = setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/chat')), call ? 1600 : 0);
    return () => clearTimeout(t);
  }, [live, call, error]);

  const endedText =
    call?.status === 'declined'
      ? call.callerId === me?.id ? `${name} не может ответить` : 'Вы отклонили звонок'
      : call?.status === 'missed'
        ? call.callerId === me?.id ? 'Не дозвонились' : 'Пропущенный звонок'
        : `Звонок завершён${call?.answeredAt && call.endedAt ? ` · ${duration(call.answeredAt, Date.parse(call.endedAt))}` : ''}`;

  if (call?.status === 'active' && join) {
    return (
      <LinearGradient colors={BG} style={{ flex: 1 }}>
        <CallRoom url={join.url} token={join.token} video={call.video} partnerName={name} subtitle={duration(call.answeredAt, now)} onHangup={hangupCall} />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={BG} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 40 }}>
        <Animated.View entering={FadeInUp.duration(500)} style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: 'rgba(255,255,255,0.75)' }}>
            {call?.video ? 'Видеозвонок' : 'Аудиозвонок'}
          </Text>
          <Text
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ fontFamily: fonts.display, fontSize: 30, color: '#FFFFFF', textAlign: 'center', paddingHorizontal: 24 }}
          >
            {name}
          </Text>
          <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} key={String(call?.status) + String(error)} entering={FadeIn} style={{ fontFamily: fonts.bold, fontSize: 16, color: 'rgba(255,255,255,0.85)', textAlign: 'center', paddingHorizontal: 24 }}>
            {error
              ? error
              : incoming
                ? 'Звонит вам'
                : outgoing
                  ? 'Звоним…'
                  : call?.status === 'active'
                    ? 'Подключаемся…'
                    : endedText}
          </Animated.Text>
        </Animated.View>

        <Animated.View entering={ZoomIn.springify().damping(14)} style={{ width: 240, height: 240, alignItems: 'center', justifyContent: 'center' }}>
          {(incoming || outgoing) && <PulseRing size={230} color="#FF8FA6" />}
          <Mood mood={live ? (incoming ? 'miss' : 'love') : error ? 'think' : 'sleep'} size={190} />
        </Animated.View>

        {error ? (
          <View style={{ flexDirection: 'row', gap: 40 }}>
            <RoundButton icon={ICONS.hangup} label="Закрыть" bg="#E5484D" fill onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))} />
            {enabled !== false && (
              <RoundButton icon={call?.video ? ICONS.video : ICONS.phone} label="Ещё раз" bg="#3BB273" onPress={() => startCall(!!call?.video)} />
            )}
          </View>
        ) : incoming ? (
          <View style={{ flexDirection: 'row', gap: 72 }}>
            <RoundButton icon={ICONS.hangup} label="Отклонить" bg="#E5484D" size={72} fill onPress={hangupCall} />
            <RoundButton icon={call.video ? ICONS.video : ICONS.phone} label="Ответить" bg="#3BB273" size={72} disabled={busy} onPress={acceptCall} />
          </View>
        ) : live ? (
          <RoundButton icon={ICONS.hangup} label={outgoing ? 'Отменить' : 'Завершить'} bg="#E5484D" size={72} fill onPress={hangupCall} />
        ) : (
          <View style={{ height: 96 }} />
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}
