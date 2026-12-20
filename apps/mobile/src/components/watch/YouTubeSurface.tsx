import { forwardRef, memo, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../text';
import { fonts } from '../../theme';
import { WebView, type WebViewHandle } from './WebViewCompat';
import type { SurfaceProps, VideoHandle } from './types';
import { youtubeErrorText } from './youtubeErrors';
import { youtubeHtml } from './youtubeHtml';

const BASE_URL = 'https://vdvoem.app';
/** Переходы, которые увели бы WebView с нашей страницы: страница ролика, канала, приложение, магазин. */
const LEAVE_RE = /^(intent|vnd\.youtube|youtube|market):|^https?:\/\/(www\.|m\.)?(youtube\.com\/(watch|shorts|channel|c\/|user\/|@)|youtu\.be\/)/i;

/**
 * YouTube через официальный IFrame API во WebView. Управление только нашими кнопками:
 * сам WebView касаний не получает (pointerEvents="none" здесь и щит внутри страницы),
 * поэтому у YouTube нет своей паузы по касанию и второго пульта.
 */
export const YouTubeSurface = memo(
  forwardRef<VideoHandle, SurfaceProps>(function YouTubeSurface({ session, onSample }, ref) {
    const web = useRef<WebViewHandle>(null);
    const [error, setError] = useState<string | null>(null);
    const run = (cmd: string, arg?: number) =>
      web.current?.injectJavaScript(`window.cmd && window.cmd(${JSON.stringify(cmd)}, ${arg ?? 'undefined'}); true;`);

    useImperativeHandle(ref, () => ({
      play: () => run('play'),
      pause: () => run('pause'),
      seek: (t) => run('seek', t),
      // YouTube принимает скорость шагами 0.05 (0.95, 1.05, 1.1): небольшое расхождение правим ей, без перемоток.
      setRate: (r) => run('rate', r),
    }));

    // Один и тот же объект: новый source на каждом рендере перезагружал бы страницу с видео.
    const source = useMemo(() => ({ html: youtubeHtml(session.videoId ?? ''), baseUrl: BASE_URL }), [session.videoId]);

    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <View pointerEvents="none" style={{ flex: 1 }}>
          <WebView
            ref={web}
            source={source}
            originWhitelist={['*']}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
            allowsLinkPreview={false}
            setSupportMultipleWindows={false}
            scrollEnabled={false}
            overScrollMode="never"
            bounces={false}
            // Страница не должна уходить на youtube.com или в приложение YouTube (ссылки из плеера).
            // Остальное разрешаем: на Android isTopFrame не передаётся, и разрешающий список мог бы закрыть сам iframe.
            onShouldStartLoadWithRequest={(r) => !LEAVE_RE.test(r.url)}
            style={{ flex: 1, backgroundColor: '#000' }}
            onMessage={(e) => {
              try {
                const m = JSON.parse(e.nativeEvent.data);
                if (m.type === 'sample') {
                  if (error && m.state === 'playing') setError(null);
                  onSample({ time: m.time, duration: m.duration, state: m.state });
                }
                if (m.type === 'error') setError(youtubeErrorText(m.code));
              } catch {
                /* посторонние сообщения игнорируем */
              }
            }}
          />
        </View>
        {error && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.85)' }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: '#FFFFFF', textAlign: 'center' }}>{error}</Text>
          </View>
        )}
      </View>
    );
  }),
);
