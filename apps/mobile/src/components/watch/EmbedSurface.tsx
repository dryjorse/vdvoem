import { forwardRef, useImperativeHandle } from 'react';
import { WebView } from './WebViewCompat';
import { useEmbedSrc } from './useEmbedSrc';
import type { SurfaceProps, VideoHandle } from './types';

/**
 * Сервисы без API управления: только синхронный старт, дальше каждый управляет сам.
 * Плеер монтирует эту поверхность в момент старта (после интро), поэтому видео у обоих
 * начинает грузиться одновременно; опоздавший начинает с текущей секунды, где сервис это умеет.
 */
export const EmbedSurface = forwardRef<VideoHandle, SurfaceProps>(function EmbedSurface({ session }, ref) {
  useImperativeHandle(ref, () => ({ play() {}, pause() {}, seek() {} }));
  const uri = useEmbedSrc(session);
  return (
    <WebView
      source={{ uri }}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      style={{ flex: 1, backgroundColor: '#000' }}
    />
  );
});
