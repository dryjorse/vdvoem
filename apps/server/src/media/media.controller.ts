import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Controller,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { diskStorage } from 'multer';
import { fileExtension, mediaKind, type UploadedMediaDto } from '@vdvoem/shared';
import { JwtGuard } from '../auth/jwt.guard.js';
import { config } from '../config.js';
import { CouplesService } from '../couples/couples.service.js';
import type { User } from '../db/schema.js';
import { MediaService } from './media.service.js';

/** То, что multer кладёт в req.file при записи на диск. */
interface DiskFile {
  originalname: string;
  mimetype: string;
  size: number;
  filename: string;
  path: string;
}

type UploadRequest = Request & { user?: User; coupleId?: string };

/** Имя файла с телефона приходит в latin1 (так устроен multipart); возвращаем кириллицу. */
function originalName(raw: string): string {
  const utf = Buffer.from(raw, 'latin1').toString('utf8');
  return Array.from(utf.includes('\uFFFD') ? raw : utf, (c) => (c.charCodeAt(0) < 32 ? '' : c)).join('').slice(0, 120);
}

function baseUrl(req: Request): string {
  if (config.media.publicUrl) return config.media.publicUrl.replace(/\/$/, '');
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol).split(',')[0].trim();
  return `${proto}://${req.get('host')}`;
}

/** Пара определяется до того, как multer начнёт писать файл: он кладёт его в папку пары. */
@Injectable()
class CoupleGuard implements CanActivate {
  constructor(@Inject(CouplesService) private readonly couples: CouplesService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    const couple = await this.couples.requireActive(req.user!.id);
    req.coupleId = couple.id;
    return true;
  }
}

@Controller('media')
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  /**
   * Загрузка своего видео или трека (multipart, поле file). Отдаёт прямую ссылку,
   * которую приложение передаёт в POST /watch, как обычную ссылку на .mp4 или .mp3.
   */
  @Post()
  @UseGuards(JwtGuard, CoupleGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: config.media.maxBytes, files: 1 },
      fileFilter: (req, file, cb) => {
        if (!mediaKind(originalName(file.originalname), file.mimetype)) {
          cb(new BadRequestException('Этот файл не получится смотреть вместе. Подойдут видео (mp4, mov, webm, mkv) и музыка (mp3, m4a, wav, ogg, flac)'), false);
          return;
        }
        cb(null, true);
      },
      storage: diskStorage({
        destination: (req, _file, cb) => {
          const dir = `${config.media.dir}/${(req as UploadRequest).coupleId}`;
          try {
            mkdirSync(dir, { recursive: true });
            cb(null, dir);
          } catch (e) {
            cb(e as Error, dir);
          }
        },
        filename: (_req, file, cb) => {
          const name = originalName(file.originalname);
          const kind = mediaKind(name, file.mimetype);
          const ext = fileExtension(name) ?? (kind === 'audio' ? 'mp3' : 'mp4');
          cb(null, `${randomBytes(18).toString('base64url')}.${ext}`);
        },
      }),
    }),
  )
  async upload(@UploadedFile() file: DiskFile | undefined, @Req() req: UploadRequest): Promise<UploadedMediaDto> {
    if (!file) throw new BadRequestException('Файл не пришёл. Попробуйте ещё раз');
    const coupleId = req.coupleId!;
    await this.media.afterUpload(coupleId, file.filename);
    const name = originalName(file.originalname);
    return {
      url: `${baseUrl(req)}/media/${coupleId}/${file.filename}`,
      name,
      size: file.size,
      kind: mediaKind(name, file.mimetype)!,
      expiresAt: Date.now() + config.media.ttlMs,
    };
  }

  /**
   * Раздача файла плееру. Без токена (плеер его не передаёт): ссылку не угадать,
   * в имени 18 случайных байт. Поддерживает Range, поэтому перемотка работает сразу.
   */
  @Get(':couple/:name')
  file(@Param('couple') couple: string, @Param('name') name: string, @Res() res: Response) {
    const path = this.media.filePath(couple, name);
    if (!path) throw new NotFoundException();
    res.sendFile(path, { maxAge: '1h', dotfiles: 'deny', acceptRanges: true }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ statusCode: 404, message: 'Файл уже удалён с сервера. Загрузите его ещё раз' });
    });
  }
}

@Module({ controllers: [MediaController], providers: [MediaService], exports: [MediaService] })
export class MediaModule {}
