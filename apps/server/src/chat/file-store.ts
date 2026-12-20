import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { config } from '../config.js';

/** Где лежат файлы чата. Ключ — «<пара>/<случайное имя>.<расширение>». */
export interface FileStore {
  readonly kind: 'disk' | 's3';
  /** Забрать файл из временной папки multer. */
  put(key: string, tmpPath: string, mime: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Путь на диске (для disk) — отдаём сами, с Range. */
  localPath?(key: string): Promise<string | null>;
  /** Временная прямая ссылка (для s3) — клиент идёт по редиректу. */
  signedUrl?(key: string, downloadName: string, mime: string): Promise<string>;
}

/** Что можно показывать прямо в приложении. Остальное (HTML, SVG, PDF…) отдаём только скачиванием. */
const INLINE = /^(image\/(jpeg|png|gif|webp|heic|heif|avif)|video\/|audio\/)/;

/** Тип и способ отдачи: HTML или SVG с чужим типом не должен исполняться ни у нас, ни в бакете. */
export function served(mime: string, name: string): { inline: boolean; type: string; disposition: string } {
  const inline = INLINE.test(mime);
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return {
    inline,
    type: inline ? mime : 'application/octet-stream',
    disposition: `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
}

export const SAFE_KEY = /^[\w-]{1,64}\/[\w-]{16,64}\.[a-z0-9]{1,8}$/;

export class DiskStore implements FileStore {
  readonly kind = 'disk' as const;
  constructor(private readonly root: string) {}

  private path(key: string): string | null {
    if (!SAFE_KEY.test(key)) return null;
    const p = resolve(this.root, key);
    return p.startsWith(resolve(this.root) + sep) ? p : null;
  }

  async put(key: string, tmpPath: string): Promise<void> {
    const dest = this.path(key);
    if (!dest) throw new Error('bad key');
    await mkdir(dirname(dest), { recursive: true });
    // rename не работает между разными дисками — тогда копируем.
    await rename(tmpPath, dest).catch(async () => {
      await copyFile(tmpPath, dest);
      await rm(tmpPath, { force: true });
    });
  }

  async remove(key: string): Promise<void> {
    const p = this.path(key);
    if (p) await rm(p, { force: true });
  }

  async localPath(key: string): Promise<string | null> {
    const p = this.path(key);
    if (!p) return null;
    return (await stat(p).catch(() => null))?.isFile() ? p : null;
  }
}

export class S3Store implements FileStore {
  readonly kind = 's3' as const;
  private readonly s3: S3Client;
  constructor(private readonly opts: NonNullable<typeof config.chatFiles.s3>) {
    this.s3 = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: opts.forcePathStyle,
      // Новые SDK по умолчанию шлют контрольные суммы потоком (aws-chunked) — многие
      // S3-совместимые хранилища этого не понимают. Считаем их только там, где обязательно.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  }

  async put(key: string, tmpPath: string, mime: string): Promise<void> {
    const { size } = await stat(tmpPath);
    try {
      await this.s3.send(
        new PutObjectCommand({ Bucket: this.opts.bucket, Key: key, Body: createReadStream(tmpPath), ContentType: served(mime, '').type, ContentLength: size }),
      );
    } finally {
      await rm(tmpPath, { force: true });
    }
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.opts.bucket, Key: key }));
  }

  signedUrl(key: string, downloadName: string, mime: string): Promise<string> {
    const how = served(mime, downloadName);
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({
        Bucket: this.opts.bucket,
        Key: key,
        ResponseContentDisposition: how.disposition,
        ResponseContentType: how.type,
      }),
      { expiresIn: 3600 },
    );
  }
}

export function createFileStore(): FileStore {
  return config.chatFiles.s3 ? new S3Store(config.chatFiles.s3) : new DiskStore(config.chatFiles.dir);
}

export const tmpUploadDir = () => join(config.chatFiles.dir, '.incoming');
