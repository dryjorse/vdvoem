import { Tabs } from 'expo-router/js-tabs';
import { TabBar } from '../../components/TabBar';
import { useUnread } from '../../lib/unread';
import { colors } from '../../theme';

export default function TabsLayout() {
  const unread = useUnread();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} unread={unread} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg }, animation: 'shift' }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="status" />
      <Tabs.Screen name="watch" />
      <Tabs.Screen name="chat" />
      <Tabs.Screen name="games" />
    </Tabs>
  );
}
