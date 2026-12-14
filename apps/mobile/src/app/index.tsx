import { View } from 'react-native';
import { colors } from '../theme';

/** Пустая точка входа: корневой layout сразу перенаправит на нужный экран. */
export default function Index() {
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
