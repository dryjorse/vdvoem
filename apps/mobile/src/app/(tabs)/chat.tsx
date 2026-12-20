import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, useWindowDimensions, View, type TextInputInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { FadeIn } from 'react-native-reanimated';
import { MOOD_META, type MessageDto, type MessageQuote } from '@vdvoem/shared';
import { CallIcon, ICONS } from '../../components/call/CallControls';
import { Bubble, DayDivider, dayKey } from '../../components/chat/Bubble';
import { Composer, type ComposerMode } from '../../components/chat/Composer';
import { MessageMenu, type MenuAction } from '../../components/chat/MessageMenu';
import { Mood } from '../../components/Mood';
import { Text } from '../../components/text';
import { TypingDots } from '../../components/TypingDots';
import { Avatar, Screen, Tap, Toast } from '../../components/ui';
import { useAppActive } from '../../lib/appActive';
import { startCall } from '../../lib/calls';
import { dropLocalMessage, setChatVisible, type LocalMessage } from '../../lib/messagesCache';
import { deleteMessage, editMessage, markReadUpTo, useMessages, usePaired, useSendMessage, useStatuses } from '../../lib/queries';
import { getSocket, useLive } from '../../lib/realtime';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../theme';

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
  const [mode, setMode] = useState<ComposerMode>(null);
  const [menuFor, setMenuFor] = useState<LocalMessage | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const list = useRef<FlatList<LocalMessage>>(null);
  const input = useRef<TextInputInstance>(null);
  // Черновик, который был в поле до начала редактирования: вернём его после.
  const draftBeforeEdit = useRef<{ text: string; mode: ComposerMode }>({ text: '', mode: null });
  const scrollRetries = useRef(0);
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
    // Правка старого сообщения — не «печатает».
    if (!s || mode?.kind === 'edit') return;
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

  /** Вернуть то, что было в поле до начала редактирования (текст и ответ). */
  function restoreDraft() {
    setText(draftBeforeEdit.current.text);
    setMode(draftBeforeEdit.current.mode);
    draftBeforeEdit.current = { text: '', mode: null };
  }

  function submit() {
    const t = text.trim();
    if (!t) return;
    setText('');
    clearTimeout(typingTimer.current);
    typingSent.current = false;
    getSocket()?.emit('chat:typing', false);
    const current = mode;
    setMode(null);
    if (current?.kind === 'edit') {
      const orig = items.find((m) => m.id === current.quote.id);
      restoreDraft();
      if (!orig || orig.deletedAt) return setToast('Сообщение уже удалено');
      editMessage(orig, t).then((ok) => !ok && setToast('Не удалось изменить сообщение'));
      return;
    }
    send(t, { replyTo: current?.kind === 'reply' ? current.quote : null });
    list.current?.scrollToOffset({ offset: 0, animated: true });
  }

  const nameOf = useCallback(
    (id: string) => (id === me?.id ? 'Вы' : (couple?.partner?.name ?? 'Партнёр')),
    [me?.id, couple?.partner?.name],
  );

  const onAction = useCallback(
    (a: MenuAction, m: MessageDto) => {
      const quote = { id: m.id, senderId: m.senderId, text: m.text.slice(0, 200), deleted: false };
      const leaveEdit = () => {
        if (mode?.kind === 'edit') setText(draftBeforeEdit.current.text);
      };
      if (a === 'reply') {
        leaveEdit();
        setMode({ kind: 'reply', quote, name: nameOf(m.senderId) });
      }
      if (a === 'edit') {
        if (mode?.kind !== 'edit') draftBeforeEdit.current = { text, mode };
        setMode({ kind: 'edit', quote });
        setText(m.text);
      }
      if (a === 'delete') {
        if (mode?.quote.id === m.id) {
          if (mode.kind === 'edit') restoreDraft();
          else setMode(null);
        }
        deleteMessage(m).then((ok) => !ok && setToast('Не удалось удалить сообщение'));
        return;
      }
      setTimeout(() => input.current?.focus(), 50);
    },
    [nameOf, mode, text],
  );

  // Переход к сообщению по цитате: прокручиваем, если оно уже загружено, и подсвечиваем.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onQuotePress = useCallback(
    (q: MessageQuote) => {
      const index = itemsRef.current.findIndex((m) => m.id === q.id);
      scrollRetries.current = 0;
      if (index < 0) return setToast('Сообщение далеко в истории');
      list.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
      setHighlight(q.id);
      setTimeout(() => setHighlight((h) => (h === q.id ? null : h)), 1600);
    },
    [],
  );

  // Партнёр удалил сообщение, на которое я отвечаю, — убираем плашку ответа.
  const quotedDeleted = mode?.kind === 'reply' && !!items.find((m) => m.id === mode.quote.id)?.deletedAt;
  useEffect(() => {
    if (quotedDeleted) {
      setMode(null);
      setToast('Сообщение, на которое вы отвечали, удалено');
    }
  }, [quotedDeleted]);

  const onRetry = useCallback((m: LocalMessage) => send(m.text, { retryOf: m }), [send]);
  const onDiscard = useCallback((m: LocalMessage) => m.clientId && dropLocalMessage(m.clientId), []);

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
            ref={list}
            inverted
            data={items}
            keyExtractor={(m) => m.clientId ?? m.id}
            contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 10 }}
            onScrollToIndexFailed={({ index, averageItemLength }) => {
              // Сообщение ещё не измерено: подъезжаем примерно и пробуем точно ещё раз.
              list.current?.scrollToOffset({ offset: index * averageItemLength, animated: true });
              if (scrollRetries.current++ < 2) setTimeout(() => list.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }), 350);
            }}
            renderItem={({ item, index }) => {
              // Список перевёрнут: index + 1 — более старое сообщение.
              const older = items[index + 1];
              const newer = items[index - 1];
              const newDay = !older || dayKey(older.createdAt) !== dayKey(item.createdAt);
              const sameRun = (x?: LocalMessage) => !!x && x.senderId === item.senderId && !x.deletedAt && !item.deletedAt;
              return (
                <View>
                  {newDay && <DayDivider iso={item.createdAt} />}
                  <Bubble
                    m={item}
                    mine={item.senderId === me?.id}
                    joinTop={!newDay && sameRun(older)}
                    joinBottom={sameRun(newer) && dayKey(newer!.createdAt) === dayKey(item.createdAt)}
                    highlighted={highlight === item.id}
                    nameOf={nameOf}
                    onLongPress={setMenuFor}
                    onRetry={onRetry}
                    onDiscard={onDiscard}
                    onQuotePress={onQuotePress}
                  />
                </View>
              );
            }}
            onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
            onEndReachedThreshold={0.3}
            ListHeaderComponent={
              partnerTyping ? (
                <Animated.View entering={FadeIn} style={{ alignSelf: 'flex-start', backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, marginTop: 8 }}>
                  <TypingDots />
                </Animated.View>
              ) : undefined
            }
          />
        )}
        <Composer
          ref={input}
          value={text}
          onChange={onChange}
          onSubmit={submit}
          mode={mode}
          onCancelMode={() => (mode?.kind === 'edit' ? restoreDraft() : setMode(null))}
        />
      </KeyboardAvoidingView>
      <MessageMenu m={menuFor} mine={menuFor?.senderId === me?.id} onClose={() => setMenuFor(null)} onAction={onAction} onToast={setToast} />
      <Toast text={toast} onHide={() => setToast(null)} bottom={90} />
    </Screen>
  );
}
