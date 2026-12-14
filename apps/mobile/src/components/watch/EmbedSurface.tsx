import { forwardRef, useImperativeHandle } from 'react';
import { WebView } from 'react-native-webview';
import { embedUrl } from './embedUrl';
import type { SurfaceProps, VideoHandle } from './types';

/** Сервисы без API управления: только синхронный старт, дальше каждый управляет сам. */
export const EmbedSurface = forwardRef<VideoHandle, SurfaceProps>(function EmbedSurface({ session, onReady }, ref) {
  useImperativeHandle(ref, () => ({ play() {}, pause() {}, seek() {} }));
  return (
    <WebView
      source={{ uri: embedUrl(session) }}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      onLoadEnd={onReady}
      style={{ flex: 1, backgroundColor: '#000' }}
    />
  );
});
