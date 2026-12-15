import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, View } from 'react-native';
import { Text } from './text';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, gradients } from '../theme';
import { IconChat, IconGame, IconHome, IconPlay, IconWidgets } from './icons';

const TABS: Record<string, { label: string; Icon: typeof IconHome }> = {
  home: { label: 'Главная', Icon: IconHome },
  status: { label: 'Статус', Icon: IconWidgets },
  watch: { label: 'Смотреть', Icon: IconPlay },
  chat: { label: 'Чат', Icon: IconChat },
  games: { label: 'Игры', Icon: IconGame },
};

function Item({ name, focused, onPress, badge }: { name: string; focused: boolean; onPress: () => void; badge?: number }) {
  const { label, Icon } = TABS[name] ?? TABS.home;
  const pill = useAnimatedStyle(() => ({
    opacity: withSpring(focused ? 1 : 0),
    transform: [{ scale: withSpring(focused ? 1 : 0.6, { damping: 14 }) }],
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flex: 1, alignItems: 'center', gap: 4, paddingTop: 10 }}
    >
      <View style={{ width: 48, height: 32, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', inset: 0, borderRadius: 12, overflow: 'hidden' }, pill]}>
          <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }} />
        </Animated.View>
        <View style={{ zIndex: 1 }}>
          <Icon size={20} color={focused ? '#FFFFFF' : colors.textSecondary} />
        </View>
        {!!badge && (
          <View
            style={{
              zIndex: 2,
              position: 'absolute',
              top: -4,
              right: 2,
              minWidth: 18,
              height: 18,
              paddingHorizontal: 5,
              borderRadius: 9,
              backgroundColor: colors.accent,
              borderWidth: 2,
              borderColor: colors.surface,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text maxFontSizeMultiplier={1} style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 10 }}>
              {badge > 99 ? '99+' : badge}
            </Text>
          </View>
        )}
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        maxFontSizeMultiplier={1.15}
        style={{ paddingHorizontal: 2, fontFamily: focused ? fonts.extrabold : fonts.bold, fontSize: 11, color: focused ? colors.text : colors.textSecondary }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function TabBar({ state, navigateToTab, unread = 0 }: BottomTabBarProps & { unread?: number }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingBottom: Math.max(insets.bottom, 12),
        shadowColor: colors.accent,
        shadowOpacity: 0.1,
        shadowRadius: 15,
        shadowOffset: { width: 0, height: -8 },
        elevation: 12,
      }}
    >
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        return (
          <Item
            key={route.key}
            name={route.name}
            focused={focused}
            badge={route.name === 'chat' && !focused ? unread : undefined}
            onPress={() => {
              if (focused) return;
              Haptics.selectionAsync().catch(() => {});
              navigateToTab(route.key);
            }}
          />
        );
      })}
    </View>
  );
}
