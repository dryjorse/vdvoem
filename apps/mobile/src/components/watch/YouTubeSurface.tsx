import { forwardRef, memo, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView, type WebViewHandle } from './WebViewCompat';
import type { SurfaceProps, VideoHandle } from './types';
import { youtubeHtml } from './youtubeHtml';

/**
 * YouTube через официальный IFrame API во WebView, без собственных контролов YouTube.
 * Скорость не меняем (YouTube даёт только 0.25-шаги), расхождение правится перемоткой по порогу.
 */
export const YouTubeSurface = memo(
  forwardRef<VideoHandle, SurfaceProps>(function YouTubeSurface({ session, onSample }, ref) {
    const web = useRef<WebViewHandle>(null);
    const run = (cmd: string, arg?: number) =>
      web.current?.injectJavaScript(`window.cmd && window.cmd(${JSON.stringify(cmd)}, ${arg ?? 'undefined'}); true;`);

    useImperativeHandle(ref, () => ({
      play: () => run('play'),
      pause: () => run('pause'),
      seek: (t) => run('seek', t),
    }));

    // Один и тот же объект: новый source на каждом рендере перезагружал бы страницу с видео.
    const source = useMemo(() => ({ html: youtubeHtml(session.videoId ?? ''), baseUrl: 'https://vdvoem.app' }), [session.videoId]);

    return (
      <WebView
        ref={web}
        source={source}
        originWhitelist={['*']}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        scrollEnabled={false}
        style={{ flex: 1, backgroundColor: '#000' }}
        onMessage={(e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.type === 'sample') onSample({ time: m.time, duration: m.duration, state: m.state });
          } catch {
            /* посторонние сообщения игнорируем */
          }
        }}
      />
    );
  }),
);
