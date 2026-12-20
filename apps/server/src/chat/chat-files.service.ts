import { BadRequestException, Inject, Injectable, Logger, PayloadTooLargeException, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { and, eq, isNull, lt, sql, sum } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { AttachmentKind, ChatAttachment, ChatFileMeta } from '@vdvoem/shared';
import { config } from '../config.js';
import { DB, type Db } from '../db/db.module.js';
import { chatFiles, messages, type ChatFile } from '../db/schema.js';
import { createFileStore, tmpUploadDir, type FileStore } from './file-store.js';

/** Что multer положил во временную папку. */
export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  path: string;
}

/** Загруженный, но так и не отправленный файл живёт час. */
const ORPHAN_TTL_MS = 3600_000;

/** Имя файла с телефона приходит в latin1 (так устроен multipart); возвращаем кириллицу. */
export function originalName(raw: string): string {
  const utf = Buffer.from(raw, 'latin1').toString('utf8');
  const name = Array.from(utf.includes('\uFFFD') ? raw : utf, (c) => (c.charCodeAt(0) < 32 ? '' : c)).join('');
  return name.trim().slice(-120) || 'файл';
}

function extension(name: string, mime: string): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name);
  if (m) return m[1].toLowerCase();
  const sub = mime.split('/')[1]?.split(/[;+]/)[0]?.toLowerCase();
  return sub && /^[a-z0-9]{1,8}$/.test(sub) ? sub : 'bin';
}

const AUDIO_EXT = /^(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|3gp|amr|caf)$/;
const IMAGE_EXT = /^(jpe?g|png|gif|webp|heic|heif|avif)$/;
const VIDEO_EXT = /^(mp4|mov|m4v|webm|mkv|3gp|avi)$/;

/** Подходит ли файл под заявленный вид: фото должно быть картинкой и т. д. */
function kindMatches(kind: AttachmentKind, mime: string, ext: string): boolean {
  if (kind === 'image') return mime.startsWith('image/') || IMAGE_EXT.test(ext);
  if (kind === 'video') return mime.startsWith('video/') || VIDEO_EXT.test(ext);
  if (kind === 'voice' || kind === 'audio') return mime.startsWith('audio/') || AUDIO_EXT.test(ext) || mime === 'video/webm';
  return true;
}

export const toAttachment = (f: ChatFile): ChatAttachment => ({
  id: f.id,
  kind: f.kind as AttachmentKind,
  url: `/chat/files/${f.storageKey}`,
  name: f.name,
  size: f.size,
  mime: f.mime,
  ...(f.width ? { width: f.width } : null),
  ...(f.height ? { height: f.height } : null),
  ...(f.durationMs != null ? { durationMs: f.durationMs } : null),
  ...(f.waveform ? { waveform: f.waveform } : null),
});

/**
 * Файлы чата. Загрузка идёт отдельно от сообщения (с прогрессом), сообщение потом
 * ссылается на файл по id. Неотправленные файлы удаляются через час.
 */
@Injectable()
export class ChatFilesService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ChatFiles');
  readonly store: FileStore = createFileStore();
  private timer?: ReturnType<typeof setInterval>;

  constructor(@Inject(DB) private readonly db: Db) {}

  async onModuleInit() {
    await mkdir(tmpUploadDir(), { recursive: true });
    this.log.log(`Файлы чата: ${this.store.kind === 's3' ? `S3 (${config.chatFiles.s3?.bucket})` : config.chatFiles.dir}`);
    this.timer = setInterval(() => void this.sweep().catch((e) => this.log.warn(`sweep: ${(e as Error).message}`)), 15 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async upload(userId: string, coupleId: string, file: IncomingFile, meta: ChatFileMeta): Promise<ChatAttachment> {
    try {
      const name = originalName(file.originalname);
      const mime = (file.mimetype || 'application/octet-stream').slice(0, 120);
      const ext = extension(name, mime);
      if (!kindMatches(meta.kind, mime, ext)) throw new BadRequestException('Файл не похож на то, что вы отправляете');
      const key = `${coupleId}/${randomBytes(18).toString('base64url')}.${ext}`;
      // Квоту проверяем и место занимаем под замком пары: параллельные загрузки не проскочат лимит.
      const row = await this.db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'chat-files:' + coupleId}))`);
        const [used] = await tx
          .select({ total: sum(chatFiles.size) })
          .from(chatFiles)
          .where(eq(chatFiles.coupleId, coupleId));
        if (Number(used?.total ?? 0) + file.size > config.chatFiles.coupleQuotaBytes) {
          throw new PayloadTooLargeException(
            `Место для файлов в чате закончилось (${Math.round(config.chatFiles.coupleQuotaBytes / 1048576)} МБ). Удалите старые фото или файлы`,
          );
        }
        const [r] = await tx
          .insert(chatFiles)
          .values({
            coupleId,
            uploaderId: userId,
            storageKey: key,
            kind: meta.kind,
            name,
            mime,
            size: file.size,
            width: meta.width,
            height: meta.height,
            durationMs: meta.durationMs,
            waveform: meta.waveform,
          })
          .returning();
        return r;
      });
      // Запись есть до самого файла: если сохранить не удалось, убираем её, и ничего не теряется без учёта.
      try {
        await this.store.put(key, file.path, mime);
      } catch (e) {
        await this.db.delete(chatFiles).where(eq(chatFiles.id, row.id));
        throw e;
      }
      return toAttachment(row);
    } finally {
      await rm(file.path, { force: true });
    }
  }

  /** Файл, который ещё не прикреплён ни к одному сообщению, этого человека и этой пары. */
  async claimable(userId: string, coupleId: string, id: string): Promise<ChatFile> {
    const [row] = await this.db
      .select({ f: chatFiles })
      .from(chatFiles)
      .leftJoin(messages, eq(messages.attachmentId, chatFiles.id))
      .where(and(eq(chatFiles.id, id), eq(chatFiles.coupleId, coupleId), eq(chatFiles.uploaderId, userId), isNull(messages.id)));
    if (!row) throw new BadRequestException('Файл не найден. Загрузите его ещё раз');
    return row.f;
  }

  async byKey(key: string): Promise<ChatFile | undefined> {
    return this.db.query.chatFiles.findFirst({ where: eq(chatFiles.storageKey, key) });
  }

  async remove(id: string): Promise<void> {
    const [row] = await this.db.delete(chatFiles).where(eq(chatFiles.id, id)).returning();
    if (row) await this.store.remove(row.storageKey).catch((e) => this.log.warn(`remove ${row.storageKey}: ${(e as Error).message}`));
  }

  /** Удаляет загруженные, но не отправленные файлы. */
  async sweep(now = Date.now()): Promise<number> {
    const orphans = await this.db
      .select({ id: chatFiles.id })
      .from(chatFiles)
      .where(
        and(
          lt(chatFiles.createdAt, new Date(now - ORPHAN_TTL_MS)),
          sql`not exists (select 1 from ${messages} where ${messages.attachmentId} = ${chatFiles.id})`,
        ),
      );
    for (const o of orphans) await this.remove(o.id);
    // Остатки оборванных загрузок во временной папке.
    const tmp = tmpUploadDir();
    for (const n of await readdir(tmp).catch(() => [] as string[])) {
      const st = await stat(join(tmp, n)).catch(() => null);
      if (st && now - st.mtimeMs > ORPHAN_TTL_MS) await rm(join(tmp, n), { force: true });
    }
    return orphans.length;
  }
}
