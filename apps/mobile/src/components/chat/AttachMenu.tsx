import { Modal, Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHAT_FILE_MAX_MB } from '@vdvoem/shared';
import type { PickSource } from '../../lib/pickAttachment';
import { colors, fonts } from '../../theme';
import { IconCamera, IconFile, IconImage } from '../icons';
import { Text } from '../text';

const ITEMS: { source: PickSource; label: string; hint: string; Icon: typeof IconImage; bg: string }[] = [
  { source: 'gallery', label: 'Фото или видео', hint: 'Из галереи', Icon: IconImage, bg: '#FFE2D6' },
  { source: 'camera', label: 'Камера', hint: 'Снять сейчас', Icon: IconCamera, bg: '#EDE3FF' },
  { source: 'file', label: 'Файл или музыка', hint: 'Документы, PDF, MP3', Icon: IconFile, bg: '#FFF0D2' },
];

/** Что прикрепить: три крупные кнопки в нижнем листе. */
export function AttachMenu({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (s: PickSource) => void }) {
  const insets = useSafeAreaInsets();
  if (!open) return null;
  // В браузере камеры через этот выбор нет — там она же галерея.
  const items = Platform.OS === 'web' ? ITEMS.filter((i) => i.source !== 'camera') : ITEMS;
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, backgroundColor: 'rgba(43,18,48,0.45)', justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Закрыть" style={{ flex: 1 }} onPress={onClose} />
        <Animated.View
          entering={SlideInDown.springify().damping(20)}
          accessibilityViewIsModal
          style={{ backgroundColor: colors.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) + 8, paddingHorizontal: 16 }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 14 }} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {items.map(({ source, label, hint, Icon, bg }) => (
              <Pressable
                key={source}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={() => {
                  onClose();
                  // iOS не показывает окно выбора, пока закрывается Modal, — ждём конца анимации.
                  // В браузере, наоборот, выбор файла должен начаться сразу в обработчике нажатия.
                  if (Platform.OS === 'ios') setTimeout(() => onPick(source), 400);
                  else onPick(source);
                }}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 112,
                  borderRadius: 20,
                  backgroundColor: bg,
                  padding: 12,
                  justifyContent: 'space-between',
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={22} color={colors.accent} />
                </View>
                <View>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 14, color: colors.text }}>
                    {label}
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary }}>
                    {hint}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
          <Text style={{ textAlign: 'center', marginTop: 12, fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary }}>
            До {CHAT_FILE_MAX_MB} МБ за раз
          </Text>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
