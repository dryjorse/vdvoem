import { router } from 'expo-router';
import { colors, shadow } from '../theme';
import { IconBack } from './icons';
import { Tap } from './ui';

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel="Назад"
      onPress={onPress ?? (() => router.back())}
      style={{
        width: 44,
        height: 44,
        borderRadius: 14,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        ...shadow.card,
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 6 },
      }}
    >
      <IconBack size={20} />
    </Tap>
  );
}
