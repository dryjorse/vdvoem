import { createElement, forwardRef, useImperativeHandle } from 'react';
import { embedUrl } from './embedUrl';
import type { SurfaceProps, VideoHandle } from './types';

export const EmbedSurface = forwardRef<VideoHandle, SurfaceProps>(function EmbedSurface({ session, onReady }, ref) {
  useImperativeHandle(ref, () => ({ play() {}, pause() {}, seek() {} }));
  return createElement('iframe', {
    src: embedUrl(session),
    onLoad: onReady,
    allow: 'autoplay; fullscreen',
    style: { border: 0, width: '100%', height: '100%', background: '#000' },
  });
});
