import type { ChatAttachment } from '@vdvoem/shared';
import { fileUrl } from './api';

/** В браузере файл просто открывается (или скачивается) в новой вкладке. */
export async function shareAttachment(a: ChatAttachment): Promise<void> {
  window.open(fileUrl(a.url), '_blank', 'noopener');
}
