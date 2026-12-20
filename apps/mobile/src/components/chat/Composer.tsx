import { LinearGradient } from 'expo-linear-gradient';
import { forwardRef, useEffect, useState } from 'react';
import { Platform, Pressable, View, type TextInputInstance } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import type { MessageQuote } from '@vdvoem/shared';
import { colors, fonts, gradients } from '../../theme';
import type { Attach } from '../../lib/queries';
import { IconCheck, IconClip, IconClose, IconEdit, IconMic, IconReply, IconSend } from '../icons';
import { VoiceRecorder } from './VoiceRecorder';
import { Text, TextInput } from '../text';
import { Tap } from '../ui';

export type ComposerMode = { kind: 'reply'; quote: MessageQuote; name: string } | { kind: 'edit'; quote: MessageQuote } | null;

interface Props {
  value: string;
  onChange: (t: string) => void;
  onSubmit: () => void;
  mode: ComposerMode;
  onCancelMode: () => void;
  /** Скрепка: выбрать фото, видео или файл. */
  onAttach: () => void;
  /** Записанное голосовое. */
  onVoice: (a: Attach) => void;
  onError: (text: string) => void;
  /** Экран чата открыт и приложение на переднем плане. */
  active?: boolean;
}

const LINE = 20;
const PAD = 13;
const MAX_LINES = 5;

/** Поле ввода чата: растёт до пяти строк, над ним — плашка ответа или редактирования. */
export const Composer = forwardRef<TextInputInstance, Props>(function Composer(
  { value, onChange, onSubmit, mode, onCancelMode, onAttach, onVoice, onError, active = true },
  ref,
) {
  // На вебе многострочное поле само не растёт — считаем высоту по содержимому.
  const [h, setH] = useState(LINE);
  const [focused, setFocused] = useState(false);
  const [recording, setRecording] = useState(false);
  // Ушли на другую вкладку (вкладки не размонтируются) — запись отменяется.
  useEffect(() => {
    if (!active) setRecording(false);
  }, [active]);
  const can = !!value.trim();
  const editing = mode?.kind === 'edit';

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10 }}>
      {mode && (
        <Animated.View
          entering={FadeInDown.duration(160)}
          exiting={FadeOutDown.duration(120)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingLeft: 6,
            paddingBottom: 8,
          }}
        >
          {editing ? <IconEdit size={20} color={colors.accent} /> : <IconReply size={20} color={colors.accent} />}
          <View
            style={{
              flex: 1,
              minWidth: 0,
              borderLeftWidth: 3,
              borderLeftColor: colors.accent,
              paddingLeft: 10,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: fonts.bold,
                fontSize: 13,
                color: colors.accent,
              }}
            >
              {editing ? 'Редактирование' : `Ответ: ${mode.name}`}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: fonts.semibold,
                fontSize: 13,
                color: colors.textSecondary,
              }}
            >
              {mode.quote.deleted ? 'Сообщение удалено' : mode.quote.text}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Отменить редактирование' : 'Отменить ответ'}
            onPress={onCancelMode}
            hitSlop={10}
            style={{
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <IconClose size={18} color={colors.textSecondary} />
          </Pressable>
        </Animated.View>
      )}
      {recording ? (
        <VoiceRecorder
          onDone={(a) => {
            setRecording(false);
            onVoice(a);
          }}
          onCancel={() => setRecording(false)}
          onError={onError}
        />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          {!editing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Прикрепить фото, видео или файл"
              onPress={onAttach}
              hitSlop={4}
              style={({ pressed }) => ({
                width: 44,
                height: 48,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <IconClip size={24} color={colors.textSecondary} />
            </Pressable>
          )}
          <TextInput
            ref={ref}
            value={value}
            onChangeText={onChange}
            placeholder="Сообщение"
            placeholderTextColor="#B9909B"
            accessibilityLabel="Сообщение"
            multiline
            maxLength={4000}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            {...(Platform.OS === 'web'
              ? {
                  numberOfLines: 1,
                  // The box is 3px taller than its text (border), so scrollHeight never drops below it: subtract
                  // the same 3px and ignore tiny changes, otherwise the height feeds itself and React loops.
                  onContentSizeChange: (e: { nativeEvent: { contentSize: { height: number } } }) => {
                    const next = Math.min(LINE * MAX_LINES, Math.max(LINE, Math.round(e.nativeEvent.contentSize.height - PAD * 2 - 3)));
                    setH((prev) => (Math.abs(prev - next) < 2 ? prev : next));
                  },
                }
              : null)}
            style={{
              flex: 1,
              minHeight: 48,
              maxHeight: LINE * MAX_LINES + PAD * 2,
              ...(Platform.OS === 'web' ? { height: h + PAD * 2 + 3 } : null),
              borderRadius: 24,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: focused ? colors.accent : colors.border,
              // Без чёрной рамки фокуса браузера: фокус показывает цвет рамки.
              ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
              paddingHorizontal: 18,
              paddingTop: PAD,
              paddingBottom: PAD,
              fontFamily: fonts.semibold,
              fontSize: 15,
              lineHeight: LINE,
              color: colors.text,
            }}
          />
          {!can && !editing ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Записать голосовое"
              onPress={() => setRecording(true)}
              style={{ borderRadius: 24 }}
            >
              <LinearGradient
                colors={gradients.accent}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <IconMic size={22} color="#FFFFFF" />
              </LinearGradient>
            </Tap>
          ) : (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Сохранить' : 'Отправить'}
              accessibilityState={{ disabled: !can }}
              disabled={!can}
              onPress={onSubmit}
              style={{ borderRadius: 24 }}
            >
              <LinearGradient
                colors={can ? gradients.accent : ([colors.soft, colors.soft] as const)}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {editing ? (
                  <IconCheck size={22} color={can ? '#FFFFFF' : colors.accent} />
                ) : (
                  <IconSend size={20} color={can ? '#FFFFFF' : colors.accent} />
                )}
              </LinearGradient>
            </Tap>
          )}
        </View>
      )}
    </View>
  );
});
