import type { WatchSessionDto } from '@vdvoem/shared';

/** Единый интерфейс плеера: синхронизатору всё равно, YouTube это или файл. */
export interface VideoHandle {
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** Нативная «картинка в картинке» (только для видеофайлов на iOS). */
  pip?(): void;
}

export interface SurfaceProps {
  session: WatchSessionDto;
  /** Плеер сообщает свою позицию примерно раз в полсекунды. */
  onProgress: (p: { time: number; duration: number | null; playing: boolean }) => void;
  onReady: () => void;
  /** Пауза/плей пришли не из приложения (экран блокировки, наушники): сообщить партнёру. */
  onExternalControl?: (action: 'play' | 'pause', position: number) => void;
}
