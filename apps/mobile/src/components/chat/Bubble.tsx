import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut, LinearTransition } from 'react-native-reanimated';
import { attachmentLabel, type AttachmentKind, type MessageQuote } from '@vdvoem/shared';
import { Attachment } from './Attachment';
import type { LocalMessage } from '../../lib/messagesCache';
import { hhmm } from '../../lib/time';
import { colors, fonts, gradients } from '../../theme';
import { IconTicks } from '../icons';
import { Text } from '../text';

export const KIND_EMOJI: Record<AttachmentKind, string> = { image: '📷', video: '🎬', voice: '🎤', audio: '🎵', file: '📎' };

const R = 20;
const TIGHT = 6;

export interface BubbleProps {
  m: LocalMessage;
  mine: boolean;
  /** Предыдущее (более старое) сообщение того же автора и того же дня. */
  joinTop: boolean;
  /** Следующее (более новое) сообщение того же автора и того же дня. */
  joinBottom: boolean;
  highlighted?: boolean;
  nameOf: (senderId: string) => string;
  onLongPress: (m: LocalMessage) => void;
  onRetry: (m: LocalMessage) => void;
  onDiscard: (m: LocalMessage) => void;
  onQuotePress: (q: MessageQuote) => void;
  onOpenAttachment: (m: LocalMessage) => void;
  onCancelUpload: (m: LocalMessage) => void;
}

/** Цитата сообщения, на которое ответили: в пузыре и над полем ввода. */
export function Quote({ q, name, onDark, onPress }: { q: MessageQuote; name: string; onDark?: boolean; onPress?: () => void }) {
  const body = (
    <View
      style={{
        borderLeftWidth: 3,
        borderLeftColor: onDark ? '#FFFFFF' : colors.accent,
        backgroundColor: onDark ? 'rgba(255,255,255,0.16)' : colors.pink,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 6,
        marginBottom: 6,
      }}
    >
      <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 13, color: onDark ? '#FFFFFF' : colors.accent }}>
        {name}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          fontFamily: q.deleted ? fonts.regular : fonts.semibold,
          fontStyle: q.deleted ? 'italic' : 'normal',
          fontSize: 13,
          color: onDark ? 'rgba(255,255,255,0.9)' : colors.textSecondary,
        }}
      >
        {q.deleted ? 'Сообщение удалено' : `${q.kind ? `${KIND_EMOJI[q.kind]} ` : ''}${q.text}`}
      </Text>
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`Ответ на сообщение: ${q.text}`} onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** Ширина блока «изм. 12:34 ✓✓» в пикселях (шрифт 11, цифры моноширинные по ширине в Manrope). */
function metaWidth(m: LocalMessage, mine: boolean): number {
  const deleted = !!m.deletedAt;
  return 32 + (m.editedAt && !deleted ? 27 : 0) + (mine && !deleted ? 19 : 0);
}

function Meta({ m, mine, onDark }: { m: LocalMessage; mine: boolean; onDark?: boolean }) {
  const onAccent = onDark ?? (mine && !m.deletedAt);
  const color = onAccent ? 'rgba(255,255,255,0.85)' : colors.textSecondary;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color }}>
        {m.editedAt && !m.deletedAt ? 'изм. ' : ''}
        {hhmm(m.createdAt)}
      </Text>
      {mine && !m.deletedAt && (
        m.pending ? (
          <Text style={{ fontSize: 11, color }}>🕓</Text>
        ) : (
          <IconTicks size={11} color={m.readAt ? '#FFFFFF' : 'rgba(255,255,255,0.7)'} read={!!m.readAt} />
        )
      )}
    </View>
  );
}

/**
 * Пузырь сообщения. Время и галочки стоят в правом нижнем углу на одной строке с концом текста
 * (как в Telegram): в текст добавлен прозрачный «запас» такой же ширины.
 */
export const Bubble = memo(function Bubble({ m, mine, joinTop, joinBottom, highlighted, nameOf, onLongPress, onRetry, onDiscard, onQuotePress, onOpenAttachment, onCancelUpload }: BubbleProps) {
  const deleted = !!m.deletedAt;
  // Со стороны автора углы между сообщениями одной серии острее — так видно, что это одна серия.
  const top = joinTop ? TIGHT : R;
  const bottom = joinBottom ? TIGHT : R;
  const radius = mine
    ? { borderTopLeftRadius: R, borderBottomLeftRadius: R, borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopRightRadius: R, borderBottomRightRadius: R, borderTopLeftRadius: top, borderBottomLeftRadius: bottom };

  const textColor = mine ? '#FFFFFF' : colors.text;
  const att = deleted ? null : m.attachment;
  const media = att?.kind === 'image' || att?.kind === 'video';
  const hasText = deleted || !!m.text;
  const content = (
    <View>
      {m.replyTo && !deleted && (
        <View style={media ? { paddingHorizontal: 6, paddingTop: 2 } : null}>
          <Quote q={m.replyTo} name={nameOf(m.replyTo.senderId)} onDark={mine} onPress={() => onQuotePress(m.replyTo!)} />
        </View>
      )}
      {att && (
        <View style={hasText ? { marginBottom: 6 } : null}>
          <Attachment m={m} mine={mine} onOpen={onOpenAttachment} onCancel={onCancelUpload} onLongPress={onLongPress} />
          {/* У фото без подписи время лежит прямо на картинке. */}
          {media && !hasText && (
            <View style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(28,14,32,0.55)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Meta m={m} mine={mine} onDark />
            </View>
          )}
        </View>
      )}
      {(hasText || !media) && (
        <View style={media ? { paddingHorizontal: 9, paddingBottom: 4 } : null}>
          {hasText ? (
            <Text
        selectable={!deleted}
        style={{
          fontFamily: deleted ? fonts.regular : fonts.semibold,
          fontStyle: deleted ? 'italic' : 'normal',
          fontSize: 15,
          lineHeight: 21,
          color: deleted ? colors.textSecondary : textColor,
        }}
      >
        {deleted ? 'Сообщение удалено' : m.text}
        {/* Запас под время и галочки, чтобы они не наезжали на последнюю строку. */}
        <View style={{ width: metaWidth(m, mine) + 8, height: 10 }} />
            </Text>
          ) : (
            // Голосовое или файл без подписи: время в правом нижнем углу, на строке с длительностью или размером.
            null
          )}
          <View style={{ position: 'absolute', right: media ? 9 : 0, bottom: media ? 5 : 1 }}>
            <Meta m={m} mine={mine} />
          </View>
        </View>
      )}
    </View>
  );

  const box = media
    ? { padding: 3, ...radius }
    : { paddingHorizontal: 13, paddingTop: att ? 10 : 8, paddingBottom: 8, ...radius };
  return (
    <Animated.View
      entering={m.pending ? FadeInUp.springify().damping(16) : undefined}
      layout={LinearTransition}
      style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', marginTop: joinTop ? 2 : 8 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${mine ? 'Вы' : nameOf(m.senderId)}: ${deleted ? 'сообщение удалено' : [att ? attachmentLabel(att) : '', m.text].filter(Boolean).join('. ')}. ${hhmm(m.createdAt)}${
          mine && !deleted ? (m.pending ? ', отправляется' : m.readAt ? ', прочитано' : ', доставлено') : ''
        }${m.editedAt && !deleted ? ', изменено' : ''}`}
        accessibilityHint="Ответить, изменить, скопировать, переслать или удалить"
        delayLongPress={350}
        disabled={deleted || !!m.pending || !!m.failed}
        onLongPress={() => onLongPress(m)}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        {mine && !deleted ? (
          <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[box, { opacity: m.pending ? 0.8 : 1 }]}>
            {content}
          </LinearGradient>
        ) : (
          <View
            style={[
              box,
              deleted ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border } : { backgroundColor: colors.surface },
            ]}
          >
            {content}
          </View>
        )}
        {highlighted && (
          // Сообщение, к которому перешли по цитате, коротко вспыхивает.
          <Animated.View
            pointerEvents="none"
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(600)}
            style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,181,71,0.38)' }, radius]}
          />
        )}
      </Pressable>
      {m.failed && (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary }}>Не отправлено.</Text>
          <Pressable accessibilityRole="button" onPress={() => onRetry(m)} hitSlop={8}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.accent }}>Повторить</Text>
          </Pressable>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>·</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Удалить неотправленное" onPress={() => onDiscard(m)} hitSlop={8}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>Удалить</Text>
          </Pressable>
        </View>
      )}
    </Animated.View>
  );
});

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** «Сегодня», «Вчера», «12 декабря», «3 марта 2025». */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

export function DayDivider({ iso }: { iso: string }) {
  return (
    <View style={{ alignItems: 'center', marginTop: 14, marginBottom: 4 }}>
      <View style={{ backgroundColor: colors.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>{dayLabel(iso)}</Text>
      </View>
    </View>
  );
}
