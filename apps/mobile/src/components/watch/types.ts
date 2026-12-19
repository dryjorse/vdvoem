import type { PlayerSample, SyncPlayer, WatchSessionDto } from '@vdvoem/shared';

/** Единый интерфейс плеера: синхронизатору всё равно, YouTube это или файл. */
export interface VideoHandle extends SyncPlayer {
  /** Нативная «картинка в картинке» (только для видеофайлов на iOS). */
  pip?(): void;
}

export interface SurfaceProps {
  session: WatchSessionDto;
  /** Плеер сообщает о себе раз в ~0,5 с и сразу при смене состояния (играет, пауза, подгрузка). */
  onSample: (s: PlayerSample) => void;
}
