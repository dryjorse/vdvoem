import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { forwardRef, useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type TextInputInstance, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { Text, TextInput } from './text';
import Animated, {
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { colors, fonts, gradients, shadow } from '../theme';
import { HeartFill } from './icons';

/* ---------- Текст ---------- */

export function Title({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.title, style]} />;
}
export function Body({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.body, style]} />;
}
export function Label({ style, ...p }: TextProps) {
  return <Text {...p} style={[s.label, style]} />;
}

/* ---------- Экран с тёплым свечением ---------- */

export function Glow({ size = 420, top, left, right }: { size?: number; top: number; left?: number; right?: number }) {
  return (
    <Svg
      pointerEvents="none"
      width={size}
      height={size}
      style={{ position: 'absolute', top, left, right }}
      aria-hidden
    >
      <Defs>
        <RadialGradient id="g" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={colors.glow} stopOpacity={1} />
          <Stop offset="0.7" stopColor={colors.glow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#g)" />
    </Svg>
  );
}

export function Screen({
  children,
  edges = ['top', 'bottom'],
  glow = 'left',
  style,
}: {
  children: ReactNode;
  edges?: Edge[];
  glow?: 'left' | 'right' | 'none';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, overflow: 'hidden' }}>
      {glow === 'left' && <Glow top={-170} left={-120} />}
      {glow === 'right' && <Glow size={440} top={-150} right={-170} />}
      <SafeAreaView edges={edges} style={[{ flex: 1 }, style]}>
        {children}
      </SafeAreaView>
    </View>
  );
}

/* ---------- Нажимаемая поверхность с пружинкой ---------- */

const APressable = Animated.createAnimatedComponent(Pressable);

export function Tap({ style, onPressIn, onPressOut, children, ...p }: PressableProps & { style?: StyleProp<ViewStyle> }) {
  const k = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: k.value }] }));
  return (
    <APressable
      {...p}
      onPressIn={(e) => {
        k.value = withSpring(0.96, { damping: 15, stiffness: 400 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        k.value = withSpring(1, { damping: 12, stiffness: 300 });
        onPressOut?.(e);
      }}
      style={[style, a]}
    >
      {children}
    </APressable>
  );
}

/* ---------- Кнопки ---------- */

export function Button({
  title,
  onPress,
  loading,
  disabled,
  icon,
  variant = 'primary',
  style,
}: {
  title: string;
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  variant?: 'primary' | 'soft' | 'white';
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || loading;
  const content = (
    <>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#FFFFFF' : colors.accent} />
      ) : (
        <>
          {icon}
          <Text
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={[s.btnText, variant !== 'primary' && { color: colors.accentDeep }]}
          >
            {title}
          </Text>
        </>
      )}
    </>
  );
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.();
      }}
      style={[
        { borderRadius: 18, opacity: disabled ? 0.55 : 1 },
        variant === 'primary' && shadow.button,
        style,
      ]}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btn}>
          {content}
        </LinearGradient>
      ) : (
        <View style={[s.btn, { backgroundColor: variant === 'soft' ? colors.soft : colors.surface }]}>{content}</View>
      )}
    </Tap>
  );
}

/* ---------- Поле ввода ---------- */

export const Input = forwardRef<TextInputInstance, TextInputProps & { label?: string }>(function Input(
  { label, style, onFocus, onBlur, ...p },
  ref,
) {
  const focus = useSharedValue(0);
  const a = useAnimatedStyle(() => ({
    borderColor: focus.value ? colors.accent : colors.border,
    shadowOpacity: focus.value * 0.15,
  }));
  return (
    <View style={{ gap: 8 }}>
      {label ? <Label style={{ color: colors.text }}>{label}</Label> : null}
      <Animated.View style={[s.inputBox, a]}>
        <TextInput
          ref={ref}
          placeholderTextColor="#B9909B"
          accessibilityLabel={label}
          {...p}
          onFocus={(e) => {
            focus.value = 1;
            onFocus?.(e);
          }}
          onBlur={(e) => {
            focus.value = 0;
            onBlur?.(e);
          }}
          style={[s.input, style]}
        />
      </Animated.View>
    </View>
  );
});

/* ---------- Аватар-инициал ---------- */

export function Avatar({
  name,
  who,
  size = 44,
  ring = colors.bg,
  style,
}: {
  name?: string | null;
  who: 'me' | 'partner';
  size?: number;
  ring?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <LinearGradient
      colors={who === 'me' ? gradients.me : gradients.partner}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: size > 40 ? 3 : 2.5,
          borderColor: ring,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Text style={{ fontFamily: fonts.extrabold, fontSize: size * 0.36, color: colors.text }}>
        {(name ?? '?').slice(0, 1).toUpperCase()}
      </Text>
    </LinearGradient>
  );
}

/* ---------- Тост ---------- */

export function Toast({ text, onHide, bottom = 28 }: { text: string | null; onHide: () => void; bottom?: number }) {
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(onHide, 2200);
    return () => clearTimeout(t);
  }, [text, onHide]);
  if (!text) return null;
  return (
    <Animated.View
      entering={FadeInDown.springify().damping(16)}
      exiting={FadeOutDown}
      accessibilityLiveRegion="polite"
      style={[s.toast, { bottom }]}
    >
      <HeartFill size={20} color="#FF7AA8" />
      <Text style={{ flex: 1, color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 14 }}>{text}</Text>
    </Animated.View>
  );
}

export const s = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.textSecondary },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.textSecondary },
  btn: {
    // minHeight, а не height: длинная подпись или крупный системный шрифт переносятся на вторую строку, а не обрезаются.
    minHeight: 56,
    paddingVertical: 10,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
  },
  btnText: { flexShrink: 1, textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 16, color: '#FFFFFF' },
  inputBox: {
    borderWidth: 1.5,
    borderRadius: 18,
    backgroundColor: colors.surface,
    shadowColor: colors.accent,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  input: {
    minHeight: 54,
    paddingVertical: 12,
    paddingHorizontal: 16,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.toast,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    shadowColor: colors.toast,
    shadowOpacity: 0.3,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 16 },
    elevation: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    ...shadow.card,
  },
});
