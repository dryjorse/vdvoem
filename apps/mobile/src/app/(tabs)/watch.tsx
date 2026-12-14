import { ComingSoon } from '../../components/ComingSoon';
import { gradients } from '../../theme';

export default function Watch() {
  return (
    <ComingSoon
      title="Смотреть вместе"
      lead="Фильмы и видео синхронно, даже если вы в разных городах"
      moods={['love', 'think']}
      grad={gradients.watch}
      points={[
        { title: 'Полная синхронизация', text: 'YouTube, VK Видео, Rutube, Twitch, Vimeo и свои файлы: пауза и перемотка у обоих одновременно.' },
        { title: 'Интро со шторкой', text: 'Ваши персонажи стягивают шторку перед каждым сеансом.' },
        { title: 'Голос, камера и реакции', text: 'Окошки с лицами, чат поверх фильма и «моменты» на таймлайне.' },
      ]}
    />
  );
}
