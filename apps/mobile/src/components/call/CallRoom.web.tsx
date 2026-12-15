import { View } from 'react-native';
import { Text } from '../text';
import { fonts } from '../../theme';
import { Mood } from '../Mood';
import { ICONS, RoundButton } from './CallControls';
import type { CallRoomProps } from './CallRoom';

/** В веб-превью звонков нет: показываем экран-заглушку с кнопкой «Завершить». */
export function CallRoom({ partnerName, subtitle, onHangup }: CallRoomProps) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Mood mood="love" size={170} />
      <Text numberOfLines={1} style={{ maxWidth: '90%', fontFamily: fonts.display, fontSize: 26, color: '#FFFFFF' }}>{partnerName}</Text>
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: 'rgba(255,255,255,0.85)' }}>{subtitle}</Text>
      <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>Звук и видео работают в приложении на телефоне</Text>
      <RoundButton icon={ICONS.hangup} label="Завершить" bg="#E5484D" fill onPress={onHangup} />
    </View>
  );
}
