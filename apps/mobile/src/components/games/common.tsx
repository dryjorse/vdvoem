import * as Haptics from 'expo-haptics';
import { useCallback, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, MAX_FONT_SCALE } from '../text';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import type { GameKind } from '@vdvoem/shared';
import { sendMove } from '../../lib/games';
import { colors, fonts } from '../../theme';
import { HeartFill } from '../icons';

/** Цвета и значки игр из дизайна раздела «Игры». */
export const GAME_STYLE: Record<GameKind, { bg: string; ink: string; icon: string }> = {
  who: { bg: '#FFE3D8', ink: '#D63A62', icon: 'M8 8a3 3 0 1 0 0-.01M16 8a3 3 0 1 0 0-.01M3 20c0-3 2.2-5 5-5s5 2 5 5M11 20c0-3 2.2-5 5-5s5 2 5 5' },
  draw: { bg: '#FFF0D2', ink: '#C2641C', icon: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3' },
  truth: { bg: '#F7E1F4', ink: '#A8246E', icon: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z' },
  compat: { bg: '#ECE3FF', ink: '#6A44C9', icon: 'M9 12a5 5 0 1 1 0-.01M15 12a5 5 0 1 1 0-.01' },
  sea: { bg: '#FFDDE4', ink: '#B8296E', icon: 'M3 16h18l-2 4H5zM7 16V9h10v7M12 9V4l4 3' },
  ttt: { bg: '#FFE9DF', ink: '#D63A62', icon: 'M5 5l5 5M10 5l-5 5M17.5 4.5a3 3 0 1 0 0 .01M14 14l5 5M19 14l-5 5M4 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0' },
  roulette: { bg: '#FDE8D0', ink: '#B35418', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M3 12h18' },
};

export function GameIcon({ kind, size = 40 }: { kind: GameKind; size?: number }) {
  const st = GAME_STYLE[kind];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke={st.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <Path d={st.icon} />
      </Svg>
    </View>
  );
}

export function HeartsPill({ hearts }: { hearts: number | undefined }) {
  return (
    <View
      accessibilityLabel={`Сердечки пары: ${hearts ?? 0}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.surface, shadowColor: colors.accent, shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 6 }, elevation: 2 }}
    >
      <HeartFill size={18} />
      <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} key={hearts} entering={ZoomIn.springify()} style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
        {hearts ?? 0}
      </Animated.Text>
    </View>
  );
}

/** Ход с обработкой ошибки: ошибка показывается под игрой и исчезает при следующем ходе. */
export function useMove(id: string) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const move = useCallback(
    async (m: unknown) => {
      setError(null);
      setBusy(true);
      try {
        await sendMove(id, m);
        Haptics.selectionAsync().catch(() => {});
      } catch (e) {
        setError((e as Error).message);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      } finally {
        setBusy(false);
      }
    },
    [id],
  );
  return { move, error, busy };
}

export function MoveError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} entering={FadeIn} accessibilityLiveRegion="polite" style={{ textAlign: 'center', fontFamily: fonts.bold, fontSize: 14, color: colors.accent }}>
      {error}
    </Animated.Text>
  );
}

/** Плашка «чей ход». */
export function TurnBanner({ mine, partnerName, text }: { mine: boolean; partnerName?: string; text?: string }) {
  return (
    <Animated.View
      key={String(mine) + (text ?? '')}
      entering={FadeIn.duration(300)}
      style={{ alignSelf: 'center', maxWidth: '100%', flexShrink: 1, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: mine ? colors.accent : colors.soft }}
    >
      <Text style={{ textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 14, color: mine ? '#FFFFFF' : colors.textSecondary }}>
        {text ?? (mine ? 'Ваш ход' : `Ходит ${partnerName ?? 'партнёр'}`)}
      </Text>
    </Animated.View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: colors.surface, borderRadius: 22, padding: 16, shadowColor: colors.accent, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 3 }, style]}>
      {children}
    </View>
  );
}
