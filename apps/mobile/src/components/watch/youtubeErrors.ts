/** Понятный текст для кода ошибки YouTube IFrame API (onError) или 'api' — скрипт YouTube не загрузился. */
export function youtubeErrorText(code: unknown): string {
  switch (code) {
    case 'api':
      return 'Не удалось загрузить YouTube. Проверьте интернет и откройте видео ещё раз.';
    case 2:
      return 'YouTube не понял ссылку на видео. Попробуйте скопировать её заново.';
    case 5:
      return 'Это видео не играет во встроенном плеере на этом телефоне.';
    case 100:
      return 'Видео не найдено: его удалили или сделали приватным.';
    case 101:
    case 150:
      return 'Автор запретил показывать это видео в других приложениях. Выберите другое видео.';
    case 152:
    case 153:
      return 'YouTube отказался показывать видео во встроенном плеере. Попробуйте другое видео.';
    default:
      return `YouTube не может показать это видео (ошибка ${String(code)}).`;
  }
}
