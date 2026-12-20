/**
 * Доля загруженного файла (0…1) по событиям `xhr.upload.onprogress`.
 *
 * На Android React Native считает каждый отправленный байт дважды, поэтому `loaded`
 * доходит до 2 × `total` (отсюда было «173%»). Причина в ProgressRequestBody.kt
 * (проверено в react-native 0.88.2): поток обёрнут в FilterOutputStream, у которого
 * write(byte[], off, len) сам вызывает переопределённый write(int) на каждый байт,
 * и счётчик растёт и там, и там. При обновлении React Native это стоит перепроверить.
 *
 * Сверху значение всегда ограничено: не больше 99%, пока сервер не ответил, и никогда
 * не уменьшается. 100% показывать нечестно, пока файл не принят сервером.
 */
export const UPLOAD_PROGRESS_CAP = 0.99;

export function createUploadProgress(bytesCountedTwice: boolean) {
  let last = 0;
  return (loaded: number, total: number): number => {
    if (!Number.isFinite(loaded) || !Number.isFinite(total) || total <= 0 || loaded < 0) return last;
    const part = loaded / total / (bytesCountedTwice ? 2 : 1);
    last = Math.max(last, Math.min(part, UPLOAD_PROGRESS_CAP));
    return last;
  };
}
