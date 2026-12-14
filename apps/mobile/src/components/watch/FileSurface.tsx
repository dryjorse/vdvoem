import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { forwardRef, useImperativeHandle } from 'react';
import type { SurfaceProps, VideoHandle } from './types';

/** Прямая ссылка на .mp4 / .m3u8 / .webm: нативный плеер expo-video. */
export const FileSurface = forwardRef<VideoHandle, SurfaceProps>(function FileSurface({ session, onProgress, onReady }, ref) {
  const player = useVideoPlayer(session.url, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.staysActiveInBackground = false;
  });

  useImperativeHandle(ref, () => ({
    play: () => player.play(),
    pause: () => player.pause(),
    seek: (t) => {
      player.currentTime = t;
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
      player={player}
      nativeControls={false}
      contentFit="contain"
      allowsPictureInPicture
      style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
    />
  );
});
