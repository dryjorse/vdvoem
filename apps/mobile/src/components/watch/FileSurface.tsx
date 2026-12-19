import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { forwardRef, memo, useImperativeHandle, useRef } from 'react';
import type { PlayerState } from '@vdvoem/shared';
import type { SurfaceProps, VideoHandle } from './types';

function stateOf(p: VideoPlayer, ended: boolean): PlayerState {
  if (p.status === 'loading') return 'buffering';
  if (p.status === 'idle' || p.status === 'error') return 'idle';
  if (p.playing) return 'playing';
  return ended ? 'ended' : 'paused';
}

/** Прямая ссылка на .mp4 / .m3u8 / .webm: нативный плеер expo-video. Играет в фоне и в PiP. */
export const FileSurface = memo(
  forwardRef<VideoHandle, SurfaceProps>(function FileSurface({ session, onSample }, ref) {
    const view = useRef<VideoView>(null);
    const ended = useRef(false);
    const player = useVideoPlayer(session.url, (p) => {
      p.timeUpdateEventInterval = 0.5;
      // Звук не обрывается, если свернуть приложение; управление — в шторке и на экране блокировки.
      p.staysActiveInBackground = true;
      p.showNowPlayingNotification = true;
      p.preservesPitch = true;
    });
    const report = () =>
      onSample({ time: player.currentTime, duration: player.duration || null, state: stateOf(player, ended.current) });

    useImperativeHandle(ref, () => ({
      play: () => {
        ended.current = false;
        player.play();
      },
      pause: () => player.pause(),
      seek: (t) => {
        ended.current = false;
        player.currentTime = t;
      },
      setRate: (r) => {
        player.playbackRate = r;
      },
      pip: () => {
        view.current?.startPictureInPicture().catch(() => undefined);
      },
    }));

    useEventListener(player, 'statusChange', report);
    useEventListener(player, 'playingChange', report);
    useEventListener(player, 'timeUpdate', report);
    useEventListener(player, 'playToEnd', () => {
      ended.current = true;
      report();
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
  }),
);
