import { normalizeInviteCode, renderInvitePage } from './links/invite-page.js';

describe('ссылки-приглашения', () => {
  it('принимает только настоящие коды', () => {
    expect(normalizeInviteCode('k7m2qx')).toBe('K7M2QX');
    expect(normalizeInviteCode('K7M2Q')).toBeNull();
    expect(normalizeInviteCode('K7M2Q0')).toBeNull();
    expect(normalizeInviteCode('<scrip')).toBeNull();
    expect(normalizeInviteCode(undefined)).toBeNull();
  });

  it('страница ведёт в приложение и предлагает установку', () => {
    const html = renderInvitePage({
      code: 'K7M2QX',
      pageUrl: 'https://example.com/j/K7M2QX',
      downloadUrl: 'https://example.com/download',
      androidPackage: 'app.vdvoem',
      scheme: 'vdvoem',
    });
    expect(html).toContain('href="vdvoem://j/K7M2QX"');
    expect(html).toContain('intent://j/K7M2QX#Intent;scheme=vdvoem;package=app.vdvoem;');
    expect(html).toContain(encodeURIComponent('https://example.com/j/K7M2QX?noapp=1'));
    expect(html).toContain('href="https://example.com/download"');
  });

  it('без кода и без файла не ломается', () => {
    const html = renderInvitePage({ code: null, pageUrl: 'https://e.com/j', downloadUrl: null, androidPackage: 'app.vdvoem', scheme: 'vdvoem' });
    expect(html).not.toContain('Открыть в приложении</a>');
    expect(html).toContain('прислать файл приложения');
  });
});
