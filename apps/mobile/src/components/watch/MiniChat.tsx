import { memo, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { IconSend } from '../icons';
import { Tap } from '../ui';
import { Text, TextInput } from '../text';
import { useMessages, useSendMessage } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../theme';

/** Переписка прямо под фильмом. */
export const MiniChat = memo(function MiniChat({ placeholder }: { placeholder: string }) {
  const myId = useSession((s) => s.me?.id);
  const q = useMessages();
  const send = useSendMessage();
  const [text, setText] = useState('');
  const items = useMemo(() => (q.data?.pages[0]?.items ?? []).slice(0, 30), [q.data]);
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: 'rgba(255,255,255,0.06)' }}>
      <FlatList
        inverted
        data={items}
        keyExtractor={(m) => m.clientId ?? m.id}
        contentContainerStyle={{ padding: 14, gap: 6 }}
        renderItem={({ item }) => {
          const mine = item.senderId === myId;
          return (
            <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: mine ? colors.accent : 'rgba(255,255,255,0.14)' }}>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: '#FFFFFF' }}>{item.text}</Text>
            </View>
          );
        }}
      />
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
          style={{ flex: 1, minHeight: 44, paddingVertical: 10, borderRadius: 22, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.1)', color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 14 }}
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
