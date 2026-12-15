import { Controller, Get, Logger, Module, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { config } from '../config.js';
import { normalizeInviteCode, renderInvitePage } from './invite-page.js';

const APP_SCHEME = 'vdvoem';

/** Адрес сервера так, как его видит браузер (Render стоит за прокси). */
function origin(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
  return `${proto}://${req.get('host')}`;
}

/**
 * Ссылки-приглашения. Если приложение установлено и App Links подтверждены,
 * Android открывает /j/<код> сразу в приложении и сюда запрос не приходит.
 * Иначе показываем страницу с кнопкой «Открыть в приложении» и установкой.
 */
@Controller()
export class LinksController {
  private readonly log = new Logger('Links');
  private latestApk: { id: number; at: number } | null = null;

  @Get('.well-known/assetlinks.json')
  assetLinks() {
    return [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: config.links.androidPackage,
          sha256_cert_fingerprints: config.links.androidCertSha256,
        },
      },
    ];
  }

  @Get(['.well-known/apple-app-site-association', 'apple-app-site-association'])
  appleAppSiteAssociation(@Res() res: Response) {
    const team = config.links.appleTeamId;
    if (!team) return res.status(404).json({ message: 'APPLE_TEAM_ID не задан' });
    return res.type('application/json').send({
      applinks: {
        apps: [],
        details: [{ appIDs: [`${team}.${config.links.iosBundleId}`], components: [{ '/': '/j/*' }] }],
      },
    });
  }

  @Get(['j', 'j/:code'])
  invitePage(@Param('code') raw: string | undefined, @Req() req: Request, @Res() res: Response) {
    const code = normalizeInviteCode(raw);
    const base = origin(req);
    const hasDownload = !!(config.links.appDownloadUrl || config.links.githubToken);
    res
      .status(code ? 200 : 404)
      .type('html')
      .set('Cache-Control', 'no-store')
      .send(
        renderInvitePage({
          code,
          pageUrl: `${base}/j${code ? `/${code}` : ''}`,
          downloadUrl: hasDownload ? `${base}/download` : null,
          androidPackage: config.links.androidPackage,
          scheme: APP_SCHEME,
        }),
      );
  }

  /** Установка приложения: заданная ссылка или APK из последнего релиза на GitHub. */
  @Get('download')
  async download(@Res() res: Response) {
    if (config.links.appDownloadUrl) return res.redirect(302, config.links.appDownloadUrl);
    try {
      const url = await this.githubApkUrl();
      if (url) return res.redirect(302, url);
    } catch (e) {
      this.log.warn(`Не удалось получить APK с GitHub: ${(e as Error).message}`);
    }
    return res.status(404).type('text/plain; charset=utf-8').send('Файл приложения пока недоступен. Попросите партнёра прислать APK.');
  }

  /**
   * Репозиторий приватный, поэтому файл релиза отдаётся только с токеном.
   * GitHub отвечает редиректом на временную ссылку, её и отдаём браузеру.
   */
  private async githubApkUrl(): Promise<string | null> {
    const { githubToken: token, githubRepo: repo } = config.links;
    if (!token) return null;
    const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'vdvoem-api', 'X-GitHub-Api-Version': '2022-11-28' };
    if (!this.latestApk || Date.now() - this.latestApk.at > 5 * 60_000) {
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { ...headers, Accept: 'application/vnd.github+json' },
      });
      if (!r.ok) throw new Error(`releases/latest: ${r.status}`);
      const release = (await r.json()) as { assets?: { id: number; name: string }[] };
      const apk = release.assets?.find((a) => a.name.endsWith('.apk'));
      if (!apk) return null;
      this.latestApk = { id: apk.id, at: Date.now() };
    }
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${this.latestApk.id}`, {
      headers: { ...headers, Accept: 'application/octet-stream' },
      redirect: 'manual',
    });
    const location = r.headers.get('location');
    if (!location) throw new Error(`asset: ${r.status}`);
    return location;
  }
}

@Module({ controllers: [LinksController] })
export class LinksModule {}
