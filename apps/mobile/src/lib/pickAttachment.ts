import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { CHAT_FILE_MAX_MB } from '@vdvoem/shared';
import type { Attach } from './queries';

export type PickSource = 'gallery' | 'camera' | 'file';

export class PickError extends Error {}

const tooBig = (size?: number | null) => !!size && size > CHAT_FILE_MAX_MB * 1024 * 1024;
const bigText = (size: number) =>
  `Файл весит ${Math.round(size / 1024 / 1024)} МБ, а в чат можно до ${CHAT_FILE_MAX_MB} МБ`;

/** Выбрать фото/видео из галереи, снять на камеру или выбрать любой файл. null — передумали. */
export async function pickAttachment(source: PickSource): Promise<Attach | null> {
  if (source === 'file') {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return null;
    const a = res.assets[0];
    if (tooBig(a.size)) throw new PickError(bigText(a.size!));
    const mime = a.mimeType || 'application/octet-stream';
    return {
      file: { uri: a.uri, name: a.name || 'Файл', mimeType: mime, file: a.file },
      // Музыку показываем плеером, остальное — файлом.
      kind: mime.startsWith('audio/') ? 'audio' : 'file',
      size: a.size ?? 0,
    };
  }

  const perm =
    source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new PickError(source === 'camera' ? 'Разрешите доступ к камере в настройках телефона' : 'Разрешите доступ к фото в настройках телефона');
  }
  const opts: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images', 'videos'],
    // Сжимаем фото: в чате 2–3 МБ вместо 10, разница на экране не видна.
    quality: 0.8,
    videoMaxDuration: 600,
    exif: false,
  };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  if (tooBig(a.fileSize)) throw new PickError(bigText(a.fileSize!));
  const video = a.type === 'video' || a.mimeType?.startsWith('video/');
  const mime = a.mimeType || (video ? 'video/mp4' : 'image/jpeg');
  const ext = mime.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') || (video ? 'mp4' : 'jpg');
  return {
    // iOS пережимает HEIC в JPEG, а имя оставляет «IMG_1234.HEIC» — подставляем настоящее расширение.
    file: { uri: a.uri, name: `${(a.fileName || `${video ? 'video' : 'photo'}-${Date.now()}`).replace(/\.[^.]+$/, '')}.${ext}`, mimeType: mime, file: a.file },
    kind: video ? 'video' : 'image',
    size: a.fileSize ?? 0,
    width: a.width || undefined,
    height: a.height || undefined,
    durationMs: video && a.duration ? a.duration : undefined,
  };
}
