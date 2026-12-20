import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, Share, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { attachmentLabel, type ChatAttachment, type MessageDto } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { IconCopy, IconEdit, IconReply, IconShare, IconTrash } from '../icons';
import { Text } from '../text';

export type MenuAction = 'reply' | 'edit' | 'delete';

interface Props {
  m: MessageDto | null;
  mine: boolean;
  onClose: () => void;
  onAction: (a: MenuAction, m: MessageDto) => void;
  onToast: (text: string) => void;
  onShareFile: (a: ChatAttachment) => void;
}

function Row({ label, Icon, danger, onPress }: { label: string; Icon: typeof IconReply; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 52,
        paddingHorizontal: 20,
        backgroundColor: pressed ? colors.soft : 'transparent',
      })}
    >
      <Icon size={22} color={danger ? colors.accent : colors.text} />
      <Text style={{ fontFamily: fonts.bold, fontSize: 16, color: danger ? colors.accent : colors.text }}>{label}</Text>
    </Pressable>
  );
}

/** Действия с сообщением по долгому нажатию. Удаление подтверждается здесь же, без системного окна. */
export function MessageMenu({ m, mine, onClose, onAction, onToast, onShareFile }: Props) {
  const insets = useSafeAreaInsets();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    setConfirm(false);
    if (m) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [m]);
  if (!m) return null;

  const act = (a: MenuAction) => {
    onClose();
    onAction(a, m);
  };

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View
        entering={FadeIn.duration(150)}
        style={{ flex: 1, backgroundColor: 'rgba(43,18,48,0.45)', justifyContent: 'flex-end' }}
      >
        <Pressable accessibilityLabel="Закрыть" style={{ flex: 1 }} onPress={onClose} />
        <Animated.View
          entering={SlideInDown.springify().damping(20)}
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 12) + 4,
          }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 10 }} />
          <View
            style={{
              alignSelf: mine ? 'flex-end' : 'flex-start',
              maxWidth: '82%',
              marginHorizontal: 20,
              marginBottom: 10,
              paddingHorizontal: 13,
              paddingVertical: 8,
              borderRadius: 18,
              backgroundColor: mine ? colors.accent : colors.soft,
            }}
          >
            <Text numberOfLines={3} style={{ fontFamily: fonts.semibold, fontSize: 14, color: mine ? '#FFFFFF' : colors.text }}>
              {[m.attachment ? attachmentLabel(m.attachment) : '', m.text].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {confirm ? (
            <View style={{ paddingHorizontal: 20, paddingTop: 4, gap: 10 }}>
              <Text style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.text }}>Удалить у обоих?</Text>
              <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary }}>
                Сообщение исчезнет и у партнёра. Вместо него останется пометка «Сообщение удалено».
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setConfirm(false)}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    borderRadius: 16,
                    backgroundColor: colors.soft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.text }}>Отмена</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => act('delete')}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    borderRadius: 16,
                    backgroundColor: colors.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' }}>Удалить</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <Row label="Ответить" Icon={IconReply} onPress={() => act('reply')} />
              {!!m.text && (
                <Row
                  label="Копировать"
                  Icon={IconCopy}
                  onPress={() => {
                    onClose();
                    Clipboard.setStringAsync(m.text).then(
                      () => onToast('Скопировано'),
                      () => undefined,
                    );
                  }}
                />
              )}
              <Row
                label="Переслать"
                Icon={IconShare}
                onPress={() => {
                  onClose();
                  // Файл пересылаем файлом (скачивается и открывается системное меню).
                  if (m.attachment) return onShareFile(m.attachment);
                  // Системное меню «Поделиться»: в другой мессенджер, заметки, почту.
                  if (Platform.OS === 'web' && !(navigator as { share?: unknown }).share) {
                    Clipboard.setStringAsync(m.text).then(
                      () => onToast('Скопировано — вставьте, куда нужно'),
                      () => undefined,
                    );
                  } else Share.share({ message: m.text }).catch(() => undefined);
                }}
              />
              {mine && !!m.text && <Row label="Изменить" Icon={IconEdit} onPress={() => act('edit')} />}
              {mine && <Row label="Удалить" Icon={IconTrash} danger onPress={() => setConfirm(true)} />}
            </>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
