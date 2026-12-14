import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { SurfaceProps, VideoHandle } from './types';
import { youtubeHtml } from './youtubeHtml';

/** Веб-версия (для превью в браузере): та же страница в iframe. */
export const YouTubeSurface = forwardRef<VideoHandle, SurfaceProps>(function YouTubeSurface({ session, onProgress, onReady }, ref) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const post = (cmd: string, arg?: number) => frame.current?.contentWindow?.postMessage(JSON.stringify({ cmd, arg }), '*');
  useImperativeHandle(ref, () => ({ play: () => post('play'), pause: () => post('pause'), seek: (t) => post('seek', t) }));
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'ready') onReady();
        if (m.type === 'progress') onProgress({ time: m.time, duration: m.duration, playing: m.playing });
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, [onProgress, onReady]);
  return createElement('iframe', {
    ref: frame,
    srcDoc: youtubeHtml(session.videoId ?? ''),
    allow: 'autoplay; encrypted-media',
    style: { border: 0, width: '100%', height: '100%', background: '#000' },
  });
});
