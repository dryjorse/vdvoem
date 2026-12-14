import type { Ref } from 'react';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';

/** Только injectJavaScript: остальное приложению не нужно. */
export interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

// Типы react-native-webview 14 ещё не согласованы с React 19.3 (props выводятся как never).
export const WebView = RNWebView as unknown as (props: WebViewProps & { ref?: Ref<WebViewHandle> }) => React.ReactElement;
