import { Image } from 'expo-image';
import { memo, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import type { ChatAttachment } from '@vdvoem/shared';
import { fileUrl } from '../../lib/api';
import type { LocalMessage } from '../../lib/messagesCache';
import { useUploads } from '../../lib/queries';
import { seekVoice, toggleVoice, useVoice } from '../../lib/voicePlayer';
import { colors, fonts } from '../../theme';
import { IconClose, IconFile, IconMusic, IconPauseFill, IconPlayFill } from '../icons';
import { Text } from '../text';

export const MEDIA_MAX_W = 240;
const MEDIA_MAX_H = 300;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} МБ`;
}

export function formatDuration(ms?: number): string {
  const s = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Размер превью фото/видео в ленте по их пропорциям. */
export function mediaBox(a: Pick<ChatAttachment, 'width' | 'height'>): { width: number; height: number } {
  const w = a.width || 4;
  const h = a.height || 3;
  let width = MEDIA_MAX_W;
  let height = (width * h) / w;
  if (height > MEDIA_MAX_H) {
    height = MEDIA_MAX_H;
    width = Math.max(140, (height * w) / h);
  }
  return { width: Math.round(width), height: Math.round(Math.max(110, height)) };
}

/** Кружок загрузки поверх вложения, с отменой. */
function UploadBadge({ m, onCancel, dark }: { m: LocalMessage; onCancel: (m: LocalMessage) => void; dark?: boolean }) {
  const part = useUploads((s) => (m.clientId ? s[m.clientId] : undefined));
  if (!m.pending || !m.upload) return null;
  if (part === undefined) {
    // Файл уже на сервере, ждём подтверждения сообщения.
    return (
      <View accessibilityLabel="Отправляется" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: dark ? 'rgba(28,14,32,0.6)' : 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Загрузка ${Math.round(part * 100)}%. Отменить`}
      onPress={() => onCancel(m)}
      hitSlop={8}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: dark ? 'rgba(28,14,32,0.6)' : 'rgba(255,255,255,0.25)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <ActivityIndicator color="#FFFFFF" style={{ position: 'absolute' }} size={40} />
      <IconClose size={16} color="#FFFFFF" />
      <Text style={{ position: 'absolute', bottom: -18, fontFamily: fonts.bold, fontSize: 11, color: dark ? '#FFFFFF' : 'rgba(255,255,255,0.9)' }}>
        {Math.round(part * 100)}%
      </Text>
    </Pressable>
  );
}

function Waveform({ wave, progress, color, dim, onSeek }: { wave: number[]; progress: number; color: string; dim: string; onSeek?: (part: number) => void }) {
  const [w, setW] = useState(0);
  const bars = useMemo(() => {
    const n = 32;
    if (!wave.length) return Array.from({ length: n }, (_, i) => 0.25 + 0.2 * Math.abs(Math.sin(i * 1.7)));
    return Array.from({ length: n }, (_, i) => wave[Math.floor((i * wave.length) / n)] ?? 0);
  }, [wave]);
  return (
    <Pressable
      accessibilityRole={onSeek ? 'adjustable' : undefined}
      accessibilityLabel="Перемотка"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
      accessibilityActions={onSeek ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
      onAccessibilityAction={(e) => onSeek?.(Math.min(1, Math.max(0, progress + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
      disabled={!onSeek}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      onPress={(e: GestureResponderEvent) => w && onSeek?.(Math.min(1, Math.max(0, e.nativeEvent.locationX / w)))}
      style={{ flex: 1, height: 30 }}
    >
      {/* Полоски не ловят касания: иначе locationX считается от полоски, а не от всей волны. */}
      <View pointerEvents="none" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {bars.map((v, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: Math.max(3, Math.round(4 + v * 24)),
              borderRadius: 2,
              backgroundColor: i / bars.length < progress ? color : dim,
            }}
          />
        ))}
      </View>
    </Pressable>
  );
}

/** Голосовое или трек: кнопка, волна, время. Играет один общий плеер. */
function VoiceRow({ m, a, mine, onCancel, onLongPress }: { m: LocalMessage; a: ChatAttachment; mine: boolean; onCancel: (m: LocalMessage) => void; onLongPress: () => void }) {
  const isCurrent = useVoice((s) => s.current === m.id);
  const playing = useVoice((s) => s.current === m.id && s.playing);
  const position = useVoice((s) => (s.current === m.id ? s.position : 0));
  const duration = useVoice((s) => (s.current === m.id && s.duration ? s.duration : (a.durationMs ?? 0) / 1000));
  const progress = duration ? position / duration : 0;
  const fg = mine ? '#FFFFFF' : colors.accent;
  const uploading = m.pending && !!m.upload;
  const music = a.kind === 'audio';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 236 }}>
      {uploading ? (
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: mine ? 'rgba(255,255,255,0.22)' : colors.pink, alignItems: 'center', justifyContent: 'center' }}>
          <UploadBadge m={m} onCancel={onCancel} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Пауза' : music ? `Слушать ${a.name}` : 'Слушать голосовое'}
          accessibilityHint={a.durationMs ? `Длительность ${formatDuration(a.durationMs)}` : undefined}
          onPress={() => void toggleVoice(m.id, fileUrl(a.url), a.durationMs)}
          onLongPress={onLongPress}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: mine ? '#FFFFFF' : colors.accent, alignItems: 'center', justifyContent: 'center' }}
        >
          {playing ? <IconPauseFill size={20} color={mine ? colors.accent : '#FFFFFF'} /> : <IconPlayFill size={20} color={mine ? colors.accent : '#FFFFFF'} />}
        </Pressable>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {music ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <IconMusic size={14} color={fg} />
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: fonts.bold, fontSize: 14, color: mine ? '#FFFFFF' : colors.text }}>
              {a.name}
            </Text>
          </View>
        ) : (
          <Waveform
            wave={a.waveform ?? []}
            progress={progress}
            color={fg}
            dim={mine ? 'rgba(255,255,255,0.4)' : colors.border}
            onSeek={isCurrent ? (p) => seekVoice(m.id, p) : undefined}
          />
        )}
        {music && (
          <View style={{ height: 4, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,0.35)' : colors.border, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(progress * 100)}%`, height: 4, backgroundColor: fg }} />
          </View>
        )}
        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: mine ? 'rgba(255,255,255,0.85)' : colors.textSecondary }}>
          {/* У музыки из файлов длительность заранее не знаем: показываем её только во время игры. */}
          {[isCurrent && position > 0 ? formatDuration(position * 1000) : a.durationMs || !music ? formatDuration(a.durationMs) : '', music ? formatSize(a.size) : '']
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
    </View>
  );
}

function FileRow({ m, a, mine, onOpen, onCancel, onLongPress }: { m: LocalMessage; a: ChatAttachment; mine: boolean; onOpen: () => void; onCancel: (m: LocalMessage) => void; onLongPress: () => void }) {
  const uploading = m.pending && !!m.upload;
  const ext = /\.([a-z0-9]{1,5})$/i.exec(a.name)?.[1]?.toUpperCase();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Файл ${a.name}, ${formatSize(a.size)}. Открыть`}
      disabled={uploading}
      accessibilityState={{ disabled: uploading }}
      onPress={onOpen}
      // Долгое нажатие на вложение открывает то же меню, что и на пузыре.
      onLongPress={onLongPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, width: 236 }}
    >
      <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: mine ? 'rgba(255,255,255,0.22)' : colors.pink, alignItems: 'center', justifyContent: 'center' }}>
        {uploading ? (
          <UploadBadge m={m} onCancel={onCancel} />
        ) : (
          <>
            <IconFile size={24} color={mine ? '#FFFFFF' : colors.accent} />
            {!!ext && (
              <Text style={{ position: 'absolute', bottom: 5, fontFamily: fonts.extrabold, fontSize: 8, color: mine ? '#FFFFFF' : colors.accent }}>{ext}</Text>
            )}
          </>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ fontFamily: fonts.bold, fontSize: 14, color: mine ? '#FFFFFF' : colors.text }}>
          {a.name}
        </Text>
        {/* Справа в этой строке лежит время сообщения — текст до него не доходит. */}
        <Text numberOfLines={1} style={{ paddingRight: 56, fontFamily: fonts.semibold, fontSize: 12, color: mine ? 'rgba(255,255,255,0.85)' : colors.textSecondary }}>
          {formatSize(a.size)}
          {m.upload?.error ? ` · ${m.upload.error}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function MediaTile({ m, a, onOpen, onCancel, onLongPress }: { m: LocalMessage; a: ChatAttachment; onOpen: () => void; onCancel: (m: LocalMessage) => void; onLongPress: () => void }) {
  const box = mediaBox(a);
  const uploading = m.pending && !!m.upload;
  const video = a.kind === 'video';
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={video ? `Видео ${formatDuration(a.durationMs)}. Открыть` : 'Фото. Открыть'}
      disabled={uploading}
      accessibilityState={{ disabled: uploading }}
      onPress={onOpen}
      // Долгое нажатие на вложение открывает то же меню, что и на пузыре.
      onLongPress={onLongPress}
      style={{ ...box, borderRadius: 16, overflow: 'hidden', backgroundColor: '#2B1230' }}
    >
      {video ? (
        // Кадр видео в ленте не грузим: только плитка с длительностью (экономит трафик).
        <View style={{ flex: 1, backgroundColor: '#3A1D3F' }} />
      ) : (
        <Image source={{ uri: fileUrl(a.url) }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={150} recyclingKey={a.id} accessibilityIgnoresInvertColors />
      )}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        {uploading ? (
          <UploadBadge m={m} onCancel={onCancel} dark />
        ) : video ? (
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(28,14,32,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <IconPlayFill size={24} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      {video && (
        <View style={{ position: 'absolute', left: 8, top: 8, backgroundColor: 'rgba(28,14,32,0.6)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: '#FFFFFF' }}>{formatDuration(a.durationMs)}</Text>
        </View>
      )}
    </Pressable>
  );
}

export interface AttachmentProps {
  m: LocalMessage;
  mine: boolean;
  onOpen: (m: LocalMessage) => void;
  onCancel: (m: LocalMessage) => void;
  onLongPress: (m: LocalMessage) => void;
}

/** Вложение внутри пузыря. */
export const Attachment = memo(function Attachment({ m, mine, onOpen, onCancel, onLongPress }: AttachmentProps) {
  const a = m.attachment;
  if (!a) return null;
  // Пока сообщение не отправлено, меню нет (как и у самого пузыря).
  const long = () => {
    if (!m.pending && !m.failed) onLongPress(m);
  };
  if (a.kind === 'image' || a.kind === 'video') return <MediaTile m={m} a={a} onOpen={() => onOpen(m)} onCancel={onCancel} onLongPress={long} />;
  if (a.kind === 'voice' || a.kind === 'audio') return <VoiceRow m={m} a={a} mine={mine} onCancel={onCancel} onLongPress={long} />;
  return <FileRow m={m} a={a} mine={mine} onOpen={() => onOpen(m)} onCancel={onCancel} onLongPress={long} />;
});
