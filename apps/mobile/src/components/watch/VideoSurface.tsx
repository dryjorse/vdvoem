import { forwardRef, memo } from 'react';
import { AudioSurface } from './AudioSurface';
import { EmbedSurface } from './EmbedSurface';
import { FileSurface } from './FileSurface';
import type { SurfaceProps, VideoHandle } from './types';
import { YouTubeSurface } from './YouTubeSurface';

export const VideoSurface = memo(
  forwardRef<VideoHandle, SurfaceProps>(function VideoSurface(props, ref) {
  if (props.session.provider === 'youtube') return <YouTubeSurface ref={ref} {...props} />;
  if (props.session.provider === 'audio') return <AudioSurface ref={ref} {...props} />;
  if (props.session.provider === 'file') return <FileSurface ref={ref} {...props} />;
  return <EmbedSurface ref={ref} {...props} />;
  }),
);
