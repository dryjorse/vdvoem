import { createElement, forwardRef, useImperativeHandle } from 'react';
import { useEmbedSrc } from './useEmbedSrc';
import type { SurfaceProps, VideoHandle } from './types';

export const EmbedSurface = forwardRef<VideoHandle, SurfaceProps>(function EmbedSurface({ session }, ref) {
  useImperativeHandle(ref, () => ({ play() {}, pause() {}, seek() {} }));
  return createElement('iframe', {
    src: useEmbedSrc(session),
    allow: 'autoplay; fullscreen',
    style: { border: 0, width: '100%', height: '100%', background: '#000' },
  });
});
