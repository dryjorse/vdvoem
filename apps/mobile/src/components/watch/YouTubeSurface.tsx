import { forwardRef, useImperativeHandle, useRef } from 'react';
import { WebView, type WebViewHandle } from './WebViewCompat';
import type { SurfaceProps, VideoHandle } from './types';
import { youtubeHtml } from './youtubeHtml';

/** YouTube через официальный IFrame API во WebView, без собственных контролов YouTube. */
export const YouTubeSurface = forwardRef<VideoHandle, SurfaceProps>(function YouTubeSurface({ session, onProgress, onReady }, ref) {
  const web = useRef<WebViewHandle>(null);
  const run = (cmd: string, arg?: number) =>
    web.current?.injectJavaScript(`window.cmd(${JSON.stringify(cmd)}, ${arg ?? 'undefined'}); true;`);

  useImperativeHandle(ref, () => ({
    play: () => run('play'),
    pause: () => run('pause'),
    seek: (t) => run('seek', t),
  }));

  return (
    <WebView
      ref={web}
      source={{ html: youtubeHtml(session.videoId ?? ''), baseUrl: 'https://vdvoem.app' }}
      originWhitelist={['*']}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo={false}
      scrollEnabled={false}
      style={{ flex: 1, backgroundColor: '#000' }}
      onMessage={(e) => {
        try {
          const m = JSON.parse(e.nativeEvent.data);
          if (m.type === 'ready') onReady();
          if (m.type === 'progress') onProgress({ time: m.time, duration: m.duration, playing: m.playing });
        } catch {
          /* посторонние сообщения игнорируем */
        }
      }}
    />
  );
});
