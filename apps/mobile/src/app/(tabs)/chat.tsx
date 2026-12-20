import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Text, TextInput } from '../../components/text';
import Animated, { FadeIn, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { MOOD_META } from '@vdvoem/shared';
import { CallIcon, ICONS } from '../../components/call/CallControls';
import { IconSend } from '../../components/icons';
import { Mood } from '../../components/Mood';
import { TypingDots } from '../../components/TypingDots';
import { Avatar, Screen, Tap } from '../../components/ui';
import { startCall } from '../../lib/calls';
import { markReadUpTo, useMessages, usePaired, useSendMessage, useStatuses } from '../../lib/queries';
import { useAppActive } from '../../lib/appActive';
import { setChatVisible, type LocalMessage } from '../../lib/messagesCache';
import { getSocket, useLive } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { hhmm } from '../../lib/time';
import { colors, fonts, gradients } from '../../theme';

function Bubble({ m, mine, onRetry }: { m: LocalMessage; mine: boolean; onRetry: () => void }) {
  const meta = (
    <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: mine ? 'rgba(255,255,255,0.8)' : colors.textSecondary, alignSelf: 'flex-end', marginTop: 2 }}>
      {hhmm(m.createdAt)}
      {mine ? (m.pending ? ' · …' : m.readAt ? ' · ✓✓' : ' · ✓') : ''}
    </Text>
  );
  const text = (
    <Text selectable style={{ fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: mine ? '#FFFFFF' : colors.text }}>
      {m.text}
    </Text>
  );
  return (
    <Animated.View
      entering={FadeInUp.springify().damping(16)}
      layout={LinearTransition}
      style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', marginVertical: 3 }}
    >
      {mine ? (
        <LinearGradient
          colors={gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderBottomRightRadius: 6, opacity: m.pending ? 0.75 : 1 }}
        >
          {text}
          {meta}
        </LinearGradient>
      ) : (
        <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderBottomLeftRadius: 6, backgroundColor: colors.surface }}>
          {text}
          {meta}
        </View>
      )}
      {m.failed && (
        <Pressable accessibilityRole="button" onPress={onRetry} hitSlop={8}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.accent, textAlign: 'right', marginTop: 4 }}>
            Не отправлено. Повторить
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

export default function Chat() {
  const params = useLocalSearchParams<{ draft?: string }>();
  const me = useSession((s) => s.me);
  const couple = usePaired();
  const { partner: partnerStatus } = useStatuses();
  const { partnerOnline, partnerTyping } = useLive();
  const q = useMessages();
  const send = useSendMessage();
  const focused = useIsFocused();
  const narrow = useWindowDimensions().width < 380;
  const [text, setText] = useState('');
  const typingSent = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (params.draft) setText(params.draft);
  }, [params.draft]);

  const items = useMemo(() => (q.data?.pages ?? []).flatMap((p) => p.items as LocalMessage[]), [q.data]);

  // Отмечаем прочитанным, пока чат на экране: при открытии, при новом сообщении
  // партнёра и при возврате в приложение. Свёрнутое приложение ничего не «читает».
  const active = useAppActive();
  const myId = me?.id;
  const lastIncoming = myId ? items.find((m) => m.senderId !== myId) : undefined;
  const unread = lastIncoming && !lastIncoming.readAt ? lastIncoming : null;
  const visible = focused && active;
  useEffect(() => {
    setChatVisible(visible);
    return () => setChatVisible(false);
  }, [visible]);
  useEffect(() => {
    if (visible && myId && unread) markReadUpTo(myId, unread);
  }, [visible, myId, unread?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function onChange(t: string) {
    setText(t);
    const s = getSocket();
    if (!s) return;
    if (!typingSent.current && t) {
      typingSent.current = true;
      s.emit('chat:typing', true);
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      typingSent.current = false;
      s.emit('chat:typing', false);
    }, 2500);
  }

  function submit() {
    const t = text.trim();
    if (!t) return;
    setText('');
    clearTimeout(typingTimer.current);
    typingSent.current = false;
    getSocket()?.emit('chat:typing', false);
    send(t);
  }

  const name = couple?.partner?.name ?? 'Партнёр';
  const sub = partnerTyping
    ? 'печатает…'
    : partnerOnline
      ? 'в сети'
      : partnerStatus
        ? partnerStatus.text || MOOD_META[partnerStatus.mood].label
        : 'не в сети';

  return (
    <Screen edges={['top']} glow="none">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: narrow ? 8 : 12, paddingHorizontal: narrow ? 16 : 20, paddingVertical: 12, backgroundColor: colors.bg }}>
        <View>
          <Avatar who="partner" name={name} />
          {partnerOnline && (
            <View style={{ position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, backgroundColor: colors.online, borderWidth: 2.5, borderColor: colors.bg }} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.display, fontSize: 18, color: colors.text }}>
            {name}
          </Text>
          <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 13, color: partnerTyping || partnerOnline ? colors.online : colors.textSecondary }}>
            {sub}
          </Text>
        </View>
        {partnerStatus && !narrow && <Mood mood={partnerStatus.mood} size={40} />}
        {(['audio', 'video'] as const).map((k) => (
          <Tap
            key={k}
            accessibilityRole="button"
            accessibilityLabel={k === 'video' ? 'Видеозвонок' : 'Позвонить'}
            onPress={() => startCall(k === 'video')}
            style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}
          >
            <CallIcon d={k === 'video' ? ICONS.video : ICONS.phone} size={20} color={colors.accent} />
          </Tap>
        ))}
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {q.isPending ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : items.length === 0 && !partnerTyping ? (
          // Пустое состояние вне перевёрнутого списка: иначе на Android оно отражается зеркально.
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 }}>
            <Mood mood="love" size={110} />
            <Text style={{ textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 17, color: colors.text }}>Здесь начнётся ваша переписка</Text>
            <Text style={{ textAlign: 'center', fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary }}>Напишите что-нибудь тёплое</Text>
          </View>
        ) : (
          <FlatList
            inverted
            data={items}
            keyExtractor={(m) => m.clientId ?? m.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
            renderItem={({ item }) => (
              <Bubble m={item} mine={item.senderId === me?.id} onRetry={() => send(item.text, item)} />
            )}
            onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
            onEndReachedThreshold={0.3}
            ListHeaderComponent={
              partnerTyping ? (
                <Animated.View entering={FadeIn} style={{ alignSelf: 'flex-start', backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, marginVertical: 3 }}>
                  <TypingDots />
                </Animated.View>
              ) : undefined
            }
          />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 16, paddingVertical: 10 }}>
          <TextInput
            value={text}
            onChangeText={onChange}
            placeholder="Сообщение"
            placeholderTextColor="#B9909B"
            accessibilityLabel="Сообщение"
            multiline
            // На вебе многострочное поле по умолчанию в две строки — выше кнопки отправки.
            {...(Platform.OS === 'web' ? { numberOfLines: 1 } : null)}
            maxLength={4000}
            style={{
              flex: 1,
              minHeight: 48,
              maxHeight: 120,
              borderRadius: 24,
              backgroundColor: colors.surface,
              borderWidth: 1.5,
              borderColor: colors.border,
              paddingHorizontal: 18,
              paddingTop: 13,
              paddingBottom: 13,
              fontFamily: fonts.semibold,
              fontSize: 15,
              lineHeight: 20,
              color: colors.text,
            }}
          />
          <Tap accessibilityRole="button" accessibilityLabel="Отправить" disabled={!text.trim()} onPress={submit} style={{ borderRadius: 24, opacity: text.trim() ? 1 : 0.5 }}>
            <LinearGradient colors={gradients.accent} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }}>
              <IconSend size={20} color="#FFFFFF" />
            </LinearGradient>
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
