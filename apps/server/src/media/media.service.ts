import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';

interface StoredFile {
  path: string;
  size: number;
  mtimeMs: number;
}

/** Имя папки пары и имя файла: только безопасные символы, без «..» и слэшей. */
export const SAFE_DIR = /^[\w-]{1,64}$/;
export const SAFE_FILE = /^[\w-]{16,64}\.[a-z0-9]{1,5}$/;

/**
 * Временное хранилище своих файлов для совместного просмотра.
 * У каждой пары своя папка и в ней один файл: новый заменяет старый.
 * Файлы старше TTL и самые старые сверх общего лимита удаляются.
 */
@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Media');
  private timer?: ReturnType<typeof setInterval>;

  get dir(): string {
    return config.media.dir;
  }

  async onModuleInit() {
    await mkdir(this.dir, { recursive: true });
    await this.sweep().catch(() => undefined);
    this.timer = setInterval(() => void this.sweep().catch(() => undefined), 15 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  coupleDir(coupleId: string): string {
    return join(this.dir, coupleId);
  }

  filePath(coupleId: string, name: string): string | null {
    if (!SAFE_DIR.test(coupleId) || !SAFE_FILE.test(name)) return null;
    return join(this.dir, coupleId, name);
  }

  /** После загрузки: убрать прошлые файлы этой пары и уложиться в общий лимит. */
  async afterUpload(coupleId: string, keep: string): Promise<void> {
    const dir = this.coupleDir(coupleId);
    for (const name of await readdir(dir).catch(() => [] as string[])) {
      if (name !== keep) await rm(join(dir, name), { force: true });
    }
    await this.sweep(join(dir, keep));
  }

  async remove(path: string): Promise<void> {
    await rm(path, { force: true });
  }

  /** Удаляет просроченные файлы, а если места всё равно больше лимита — самые старые. */
  async sweep(protect?: string): Promise<void> {
    const now = Date.now();
    const files: StoredFile[] = [];
    for (const d of await readdir(this.dir).catch(() => [] as string[])) {
      const dir = join(this.dir, d);
      const names = await readdir(dir).catch(() => null);
      if (!names) continue;
      for (const n of names) {
        const path = join(dir, n);
        const st = await stat(path).catch(() => null);
        if (!st?.isFile()) continue;
        if (path !== protect && now - st.mtimeMs > config.media.ttlMs) {
          await rm(path, { force: true });
          continue;
        }
        files.push({ path, size: st.size, mtimeMs: st.mtimeMs });
      }
      if (!(await readdir(dir).catch(() => [])).length) await rm(dir, { recursive: true, force: true });
    }
    let total = files.reduce((a, f) => a + f.size, 0);
    for (const f of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (total <= config.media.totalBytes) break;
      if (f.path === protect) continue;
      await rm(f.path, { force: true });
      total -= f.size;
      this.log.log(`Удалён старый файл ради места: ${f.path}`);
    }
  }
}
