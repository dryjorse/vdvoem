import { memo, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { IconSend } from '../icons';
import { Tap } from '../ui';
import { Text, TextInput } from '../text';
import { useWatchChat } from '../../lib/watchChat';
import { colors, fonts } from '../../theme';

/** Переписка прямо под фильмом — своя у каждого сеанса, в основной чат не попадает. */
export const MiniChat = memo(function MiniChat({ sessionId, placeholder }: { sessionId?: string; placeholder: string }) {
  const { items: all, send, myId } = useWatchChat(sessionId);
  const [text, setText] = useState('');
  // Список перевёрнут: новые снизу, значит первым элементом идёт самое новое.
  const items = useMemo(() => [...all].reverse(), [all]);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)' }}>
      {items.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
          <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 13, color: 'rgba(255,255,255,0.55)' }}>
            Чат этого просмотра. Он не попадёт в основную переписку и исчезнет, когда закончите.
          </Text>
        </View>
      ) : (
        <FlatList
          inverted
          data={items}
          keyExtractor={(m) => m.clientId ?? m.id}
          contentContainerStyle={{ padding: 14, gap: 6 }}
          renderItem={({ item }) => {
            const mine = item.senderId === myId;
            return (
              <Pressable
                accessibilityRole={item.failed ? 'button' : undefined}
                accessibilityLabel={item.failed ? `Не отправлено: ${item.text}. Повторить` : undefined}
                disabled={!item.failed}
                onPress={() => send(item.text, item)}
                style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', opacity: item.pending ? 0.6 : 1 }}
              >
                <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: mine ? colors.accent : 'rgba(255,255,255,0.14)' }}>
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' }}>{item.text}</Text>
                </View>
                {item.failed && (
                  <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: '#FF9FB5', textAlign: 'right', marginTop: 2 }}>Не отправлено. Повторить</Text>
                )}
              </Pressable>
            );
          }}
        />
      )}
      <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor="rgba(255,255,255,0.45)"
          accessibilityLabel="Сообщение"
          onSubmitEditing={() => {
            if (text.trim()) send(text.trim());
            setText('');
          }}
          returnKeyType="send"
          maxLength={1000}
          style={{ ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null), flex: 1, minHeight: 44, paddingVertical: 10, borderRadius: 22, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 14 }}
        />
        <Tap
          accessibilityRole="button"
          accessibilityLabel="Отправить"
          onPress={() => {
            if (text.trim()) send(text.trim());
            setText('');
          }}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
        >
          <IconSend size={18} color="#FFFFFF" />
        </Tap>
      </View>
    </KeyboardAvoidingView>
  );
});
