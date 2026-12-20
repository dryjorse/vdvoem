import {
  BadRequestException,
  Body,
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  Inject,
  Injectable,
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
import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { diskStorage } from 'multer';
import { ChatFileMetaSchema, type ChatAttachment, type ChatFileMeta } from '@vdvoem/shared';
import { JwtGuard } from '../auth/jwt.guard.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { config } from '../config.js';
import { CouplesService } from '../couples/couples.service.js';
import type { User } from '../db/schema.js';
import { ChatFilesService, type IncomingFile } from './chat-files.service.js';
import { served, tmpUploadDir } from './file-store.js';

type UploadRequest = Request & { user?: User; coupleId?: string };

@Injectable()
class CoupleGuard implements CanActivate {
  constructor(@Inject(CouplesService) private readonly couples: CouplesService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<UploadRequest>();
    req.coupleId = (await this.couples.requireActive(req.user!.id)).id;
    return true;
  }
}

/** Картинки, видео и звук показываем прямо в приложении, остальное — только скачать. */

@Controller('chat/files')
export class ChatFilesController {
  constructor(@Inject(ChatFilesService) private readonly files: ChatFilesService) {}

  /** Загрузка вложения (multipart: file + kind, width, height, durationMs, waveform). */
  @Post()
  @UseGuards(JwtGuard, CoupleGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: config.chatFiles.maxBytes, files: 1, fields: 10 },
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = tmpUploadDir();
          try {
            mkdirSync(dir, { recursive: true });
            cb(null, dir);
          } catch (e) {
            cb(e as Error, dir);
          }
        },
      }),
    }),
  )
  async upload(
    @UploadedFile() file: IncomingFile | undefined,
    @Body() body: unknown,
    @Req() req: UploadRequest,
  ): Promise<ChatAttachment> {
    if (!file) throw new BadRequestException('Файл не пришёл. Попробуйте ещё раз');
    // Проверяем поля здесь, а не пайпом: при ошибке временный файл надо сразу стереть.
    let meta: ChatFileMeta;
    try {
      meta = new ZodPipe(ChatFileMetaSchema).transform(body);
    } catch (e) {
      await rm(file.path, { force: true });
      throw e;
    }
    return this.files.upload(req.user!.id, req.coupleId!, file, meta);
  }

  /**
   * Раздача без токена (картинки и плееры его не передают): в ссылке 18 случайных байт.
   * Удалённый вместе с сообщением файл больше не отдаётся.
   */
  @Get(':couple/:name')
  async file(@Param('couple') couple: string, @Param('name') name: string, @Res() res: Response) {
    const row = await this.files.byKey(`${couple}/${name}`);
    if (!row) throw new NotFoundException('Файл удалён');
    const how = served(row.mime, row.name);
    // Загруженный HTML или SVG не должен исполняться на домене сервера.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; sandbox");
    if (this.files.store.signedUrl) return res.redirect(302, await this.files.store.signedUrl(row.storageKey, row.name, row.mime));
    const path = await this.files.store.localPath!(row.storageKey);
    if (!path) throw new NotFoundException('Файл пропал с сервера');
    res.setHeader('Content-Disposition', how.disposition);
    // private и без immutable: удалённый у обоих файл не должен жить в общих кэшах.
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(path, { cacheControl: false, acceptRanges: true, headers: { 'Content-Type': how.type } }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ statusCode: 404, message: 'Файл пропал с сервера' });
    });
  }
}
