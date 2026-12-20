import { detectVideo, expectedPosition, isUploadedMedia, mediaKind, type WatchSessionDto } from '@vdvoem/shared';

describe('распознавание ссылок', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'youtube', 'dQw4w9WgXcQ', 'full'],
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ', 'full'],
    ['https://m.youtube.com/shorts/abcDEF12345', 'youtube', 'abcDEF12345', 'full'],
    ['https://cdn.example.com/movie.mp4', 'file', null, 'full'],
    ['https://example.com/stream/index.m3u8', 'file', null, 'full'],
    ['https://cdn.example.com/songs/our-song.mp3', 'audio', null, 'full'],
    ['https://cdn.example.com/a/track.M4A?x=1', 'audio', null, 'full'],
    ['https://cdn.example.com/home/Наш%20отпуск.MKV', 'file', null, 'full'],
    ['http://10.0.2.2:3000/media/0c49939d-145c/HsCxolFJIZe_3Fe3TcF1dpmr.mov', 'file', null, 'full'],
    ['https://vimeo.com/76979871', 'vimeo', '76979871', 'start'],
    ['https://rutube.ru/video/abc123def/', 'rutube', 'abc123def', 'start'],
    ['https://vkvideo.ru/video-1_2', 'vk', null, 'start'],
    ['https://www.kinopoisk.ru/film/1', 'other', null, 'start'],
  ])('%s', (url, provider, videoId, sync) => {
    expect(detectVideo(url)).toMatchObject({ provider, videoId, sync });
  });
  it('отклоняет мусор', () => {
    expect(detectVideo('привет')).toBeNull();
    expect(detectVideo('javascript:alert(1)')).toBeNull();
    expect(detectVideo('https://youtube.com/feed')).toBeNull();
  });
});

describe('свои файлы', () => {
  it('понимает, видео это или музыка, по расширению или типу', () => {
    expect(mediaKind('Отпуск.MP4')).toBe('video');
    expect(mediaKind('song.flac')).toBe('audio');
    expect(mediaKind('без расширения', 'audio/mpeg')).toBe('audio');
    expect(mediaKind('doc.pdf', 'application/pdf')).toBeNull();
  });
  it('узнаёт ссылку на загруженный файл', () => {
    expect(isUploadedMedia('https://vdvoem-api.onrender.com/media/0c49939d-145c/HsCxolFJIZe_3Fe3TcF1dpmr.mp3')).toBe(true);
    expect(isUploadedMedia('https://cdn.example.com/movie.mp4')).toBe(false);
  });
});

describe('ожидаемая позиция', () => {
  const base = { playing: true, position: 10, anchorAt: 1_000_000 } as WatchSessionDto;
  it('идёт вперёд при воспроизведении', () => expect(expectedPosition(base, 1_005_000)).toBe(15));
  it('стоит на паузе', () => expect(expectedPosition({ ...base, playing: false }, 1_005_000)).toBe(10));
  it('ждёт интро, если якорь в будущем', () => expect(expectedPosition(base, 990_000)).toBe(10));
  it('учитывает разницу часов', () => expect(expectedPosition(base, 1_000_000, 2000)).toBe(12));
});
