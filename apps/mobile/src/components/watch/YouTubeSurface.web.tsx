import { createElement, forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { SurfaceProps, VideoHandle } from './types';
import { youtubeHtml } from './youtubeHtml';

/** Веб-версия (для превью в браузере): та же страница в iframe. */
export const YouTubeSurface = memo(
  forwardRef<VideoHandle, SurfaceProps>(function YouTubeSurface({ session, onSample }, ref) {
    const frame = useRef<HTMLIFrameElement | null>(null);
    const post = (cmd: string, arg?: number) => frame.current?.contentWindow?.postMessage(JSON.stringify({ cmd, arg }), '*');
    useImperativeHandle(ref, () => ({ play: () => post('play'), pause: () => post('pause'), seek: (t) => post('seek', t), setRate: (r) => post('rate', r) }));
    useEffect(() => {
      const h = (e: MessageEvent) => {
        if (e.source !== frame.current?.contentWindow) return;
        try {
          const m = JSON.parse(e.data);
          if (m.type === 'sample') onSample({ time: m.time, duration: m.duration, state: m.state });
        } catch {
          /* ignore */
        }
      };
      window.addEventListener('message', h);
      return () => window.removeEventListener('message', h);
    }, [onSample]);
    // Для проверки в браузере без доступа к YouTube можно подставить свою реализацию API.
    const apiSrc = (globalThis as { __VDVOEM_YT_API__?: string }).__VDVOEM_YT_API__;
    const html = useMemo(() => youtubeHtml(session.videoId ?? '', apiSrc), [session.videoId, apiSrc]);
    return createElement('iframe', {
      ref: frame,
      srcDoc: html,
      allow: 'autoplay; encrypted-media',
      // Как в приложении: касания до плеера YouTube не доходят, управление только нашими кнопками.
      style: { border: 0, width: '100%', height: '100%', background: '#000', pointerEvents: 'none' },
    });
  }),
);
