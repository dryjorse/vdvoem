import { ComingSoon } from '../../components/ComingSoon';
import { gradients } from '../../theme';

export default function Games() {
  return (
    <ComingSoon
      title="Игры для двоих"
      lead="Короткие партии, в которые удобно играть на расстоянии"
      moods={['busy', 'hungry']}
      grad={gradients.games}
      points={[
        { title: 'Крестики-нолики и морской бой', text: 'Ходы в реальном времени или по очереди, когда удобно.' },
        { title: 'Квиз «Насколько ты меня знаешь»', text: 'Вопросы друг о друге с подсчётом совпадений.' },
        { title: 'Рисовалка', text: 'Один рисует, второй угадывает.' },
      ]}
    />
  );
}
