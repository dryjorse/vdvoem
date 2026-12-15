import { AudioSession, isTrackReference, LiveKitRoom, registerGlobals, useLocalParticipant, useRemoteParticipants, useTracks, VideoTrack } from '@livekit/react-native';
import { Track } from 'livekit-client';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '../text';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '../../theme';
import { Mood } from '../Mood';
import { ICONS, RoundButton } from './CallControls';

registerGlobals();

export type CallRoomProps = {
  url: string;
  token: string;
  video: boolean;
  partnerName: string;
  /** Подпись под именем: таймер разговора или статус соединения. */
  subtitle: string;
  onHangup: () => void;
};

/** Сама комната звонка на LiveKit: видео/аудио, кнопки управления. */
export function CallRoom(p: CallRoomProps) {
  useEffect(() => {
    let stopped = false;
    (async () => {
      await AudioSession.configureAudio({
        android: { preferredOutputList: p.video ? ['speaker'] : ['earpiece', 'headset', 'bluetooth'], audioTypeOptions: {} as never },
        ios: { defaultOutput: p.video ? 'speaker' : 'earpiece' },
      }).catch(() => undefined);
      if (!stopped) await AudioSession.startAudioSession();
    })();
    return () => {
      stopped = true;
      AudioSession.stopAudioSession();
    };
  }, [p.video]);

  return (
    <LiveKitRoom serverUrl={p.url} token={p.token} connect audio video={p.video} options={{ adaptiveStream: { pixelDensity: 'screen' } }}>
      <RoomView {...p} />
    </LiveKitRoom>
  );
}

function RoomView({ video, partnerName, subtitle, onHangup }: CallRoomProps) {
  const insets = useSafeAreaInsets();
  const tracks = useTracks([Track.Source.Camera]);
  const remotes = useRemoteParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const [speaker, setSpeaker] = useState(video);

  const remoteCam = tracks.find((t) => isTrackReference(t) && !t.participant.isLocal && !t.publication.isMuted);
  const localCam = tracks.find((t) => isTrackReference(t) && t.participant.isLocal && !t.publication.isMuted);
  const partnerHere = remotes.length > 0;
  const speaking = remotes.some((r) => r.isSpeaking);

  const toggleSpeaker = async () => {
    const next = !speaker;
    setSpeaker(next);
    await AudioSession.selectAudioOutput(
      Platform.OS === 'ios' ? (next ? 'force_speaker' : 'default') : next ? 'speaker' : 'earpiece',
    ).catch(() => undefined);
  };

  const flip = () => {
    const pub = localParticipant.getTrackPublication(Track.Source.Camera);
    const mst = pub?.track?.mediaStreamTrack as unknown as { _switchCamera?: () => void } | undefined;
    mst?._switchCamera?.();
  };

  return (
    <View style={{ flex: 1 }}>
      {remoteCam && isTrackReference(remoteCam) ? (
        <Animated.View entering={FadeIn.duration(500)} style={{ position: 'absolute', inset: 0 }}>
          <VideoTrack trackRef={remoteCam} style={{ flex: 1 }} objectFit="cover" />
        </Animated.View>
      ) : (
        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <Animated.View entering={ZoomIn.springify()} style={{ transform: [{ scale: speaking ? 1.08 : 1 }] }}>
            <Mood mood={partnerHere ? 'love' : 'think'} size={170} />
          </Animated.View>
        </View>
      )}

      <View style={{ position: 'absolute', top: insets.top + 24, left: 24, right: 24, alignItems: 'center' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontFamily: fonts.display, fontSize: 26, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,.35)', textShadowRadius: 8 }}>
          {partnerName}
        </Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: 'rgba(255,255,255,0.85)', marginTop: 4 }}>
          {partnerHere ? subtitle : 'Соединяем…'}
        </Text>
      </View>

      {localCam && isTrackReference(localCam) && (
        <Animated.View
          entering={ZoomIn.springify()}
          style={{ position: 'absolute', right: 16, top: insets.top + 96, width: 110, height: 160, borderRadius: 20, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,.7)' }}
        >
          <VideoTrack trackRef={localCam} style={{ flex: 1 }} objectFit="cover" mirror zOrder={1} />
        </Animated.View>
      )}

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 28, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-start' }}>
        <RoundButton
          icon={isMicrophoneEnabled ? ICONS.mic : ICONS.micOff}
          label={isMicrophoneEnabled ? 'Микрофон' : 'Без звука'}
          active={!isMicrophoneEnabled}
          onPress={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
        />
        <RoundButton
          icon={isCameraEnabled ? ICONS.cam : ICONS.camOff}
          label="Камера"
          active={isCameraEnabled}
          onPress={() => localParticipant.setCameraEnabled(!isCameraEnabled)}
        />
        {isCameraEnabled ? (
          <RoundButton icon={ICONS.flip} label="Повернуть" onPress={flip} />
        ) : (
          <RoundButton icon={speaker ? ICONS.speaker : ICONS.earpiece} label="Динамик" active={speaker} onPress={toggleSpeaker} />
        )}
        <RoundButton icon={ICONS.hangup} label="Завершить" bg="#E5484D" fill onPress={onHangup} />
      </View>
    </View>
  );
}
