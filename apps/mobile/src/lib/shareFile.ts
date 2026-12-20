import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { ChatAttachment } from '@vdvoem/shared';
import { fileUrl } from './api';

/** Безопасное имя для файла в кэше. */
// oxlint-disable-next-line no-control-regex -- управляющие символы в имени файла заменяем намеренно
const safe = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(-100) || 'file';

/**
 * Открыть или переслать вложение: скачиваем в кэш и показываем системное меню
 * «Поделиться» (там же «Открыть в…», «Сохранить в Файлы», другие мессенджеры).
 */
const inFlight = new Map<string, Promise<void>>();

/** Одновременно одно скачивание на файл: двойное нажатие не качает его дважды. */
export function shareAttachment(a: ChatAttachment): Promise<void> {
  const running = inFlight.get(a.id);
  if (running) return running;
  const job = doShare(a).finally(() => inFlight.delete(a.id));
  inFlight.set(a.id, job);
  return job;
}

async function doShare(a: ChatAttachment): Promise<void> {
  const url = fileUrl(a.url);
  const dir = new Directory(Paths.cache, 'chat-files', a.id);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, safe(a.name));
  // Готовый файл берём из кэша, только если он докачан целиком; иначе качаем заново во временный и переносим.
  if (target.exists && a.size && target.size !== a.size) target.delete();
  let file = target;
  if (!target.exists) {
    const part = new File(dir, `${Date.now()}.part`);
    try {
      await File.downloadFileAsync(url, part);
      await part.move(target);
    } catch (e) {
      if (part.exists) part.delete();
      throw e;
    }
    file = target;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('На этом устройстве нельзя поделиться файлом');
  await Sharing.shareAsync(file.uri, { mimeType: a.mime, dialogTitle: a.name });
}
