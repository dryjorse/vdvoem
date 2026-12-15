import { View } from 'react-native';
import { Text } from '../text';
import Svg, { G, Path } from 'react-native-svg';
import { fonts } from '../../theme';
import { Tap } from '../ui';

export const ICONS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  micOff: 'M3 3l18 18M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.6 5.3M19 11a7 7 0 0 1-.5 2.6M12 18v3',
  cam: 'M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3zM16 11l5-3v8l-5-3',
  camOff: 'M3 3l18 18M3 7h4M10 7h4a2 2 0 0 1 2 2v3M16 15a2 2 0 0 1-2 2H3V7M16 11l5-3v8l-3-1.8',
  flip: 'M4 8V5h3M20 16v3h-3M4 5l4 4M20 19l-4-4M7 12a5 5 0 0 1 9-3M17 12a5 5 0 0 1-9 3',
  speaker: 'M4 9h4l5-4v14l-5-4H4zM17 8a5 5 0 0 1 0 8M19.5 5.5a9 9 0 0 1 0 13',
  earpiece: 'M4 9h4l5-4v14l-5-4H4z',
  hangup: 'hangup',
  phone: 'M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  video: 'M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3zM16 11l5-3v8l-5-3',
} as const;

export function CallIcon({ d, size = 26, color = '#FFFFFF', fill }: { d: string; size?: number; color?: string; fill?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? color : 'none'} stroke={fill ? 'none' : color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d === ICONS.hangup ? (
        // Трубка, повёрнутая «положить».
        <G rotation={135} origin="12, 12">
          <Path d={ICONS.phone} fill={color} stroke="none" />
        </G>
      ) : (
        <Path d={d} />
      )}
    </Svg>
  );
}

export function RoundButton({
  icon,
  label,
  onPress,
  bg = 'rgba(255,255,255,0.18)',
  size = 64,
  active,
  disabled,
  fill,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  bg?: string;
  size?: number;
  active?: boolean;
  disabled?: boolean;
  fill?: boolean;
}) {
  return (
    <View style={{ alignItems: 'center', gap: 6, opacity: disabled ? 0.5 : 1 }}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: !!active, disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: active ? '#FFFFFF' : bg, alignItems: 'center', justifyContent: 'center' }}
      >
        <CallIcon d={icon} color={active ? '#3A1D3F' : '#FFFFFF'} fill={fill} />
      </Tap>
      <Text
        numberOfLines={2}
        maxFontSizeMultiplier={1.15}
        style={{ maxWidth: Math.max(size + 24, 84), textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, color: 'rgba(255,255,255,0.85)' }}
      >
        {label}
      </Text>
    </View>
  );
}
