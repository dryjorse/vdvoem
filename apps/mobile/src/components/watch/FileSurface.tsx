import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { SurfaceProps, VideoHandle } from './types';

/** Прямая ссылка на .mp4 / .m3u8 / .webm: нативный плеер expo-video. Играет в фоне и в PiP. */
export const FileSurface = forwardRef<VideoHandle, SurfaceProps>(function FileSurface({ session, onProgress, onReady }, ref) {
  const view = useRef<VideoView>(null);
  const player = useVideoPlayer(session.url, (p) => {
    p.timeUpdateEventInterval = 0.5;
    // Звук не обрывается, если свернуть приложение; управление — в шторке и на экране блокировки.
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
  });

  useImperativeHandle(ref, () => ({
    play: () => player.play(),
    pause: () => player.pause(),
    seek: (t) => {
      player.currentTime = t;
    },
    pip: () => {
      view.current?.startPictureInPicture().catch(() => undefined);
    },
  }));

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') onReady();
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    onProgress({ time: currentTime, duration: player.duration || null, playing: player.playing });
  });

  return (
    <VideoView
      ref={view}
      player={player}
      nativeControls={false}
      contentFit="contain"
      allowsPictureInPicture
      startsPictureInPictureAutomatically
      style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
    />
  );
});
