import { Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { Unbounded_600SemiBold, Unbounded_700Bold } from '@expo-google-fonts/unbounded';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { router, Stack, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { queryClient } from '../lib/queryClient';
import { useCouple } from '../lib/queries';
import { useJustConnected } from '../lib/justConnected';
import { initCalls } from '../lib/calls';
import { useRealtime } from '../lib/realtime';
import { useWidgetSync } from '../lib/widget';
import { useSession } from '../lib/session';
import { colors } from '../theme';

SplashScreen.preventAutoHideAsync();

/**
 * Маршрутизация по состоянию: гость → онбординг, без пары → приглашение,
 * с парой → приложение. Ссылки-приглашения /j/<код> доступны всегда.
 */
function RootStack() {
  const { ready, token } = useSession();
  const couple = useCouple();
  const justConnected = useJustConnected((s) => s.value);
  const segments = useSegments();
  useRealtime();
  useWidgetSync();

  const signedIn = !!token;
  const paired = !!couple.data?.partner;
  const loading = !ready || (signedIn && couple.isPending);

  useEffect(() => {
    if (loading) return;
    SplashScreen.hideAsync();
    const first = segments[0] as string | undefined;
    if (first === 'j') return;
    const inOnboarding = first === 'welcome' || first === 'auth';
    if (!signedIn) {
      if (!inOnboarding) router.replace('/welcome');
    } else if (!paired) {
      if (first !== 'invite') router.replace('/invite');
    } else if (justConnected) {
      if (first !== 'connected') router.replace('/connected');
    } else if (!first || inOnboarding || first === 'invite') {
      router.replace('/home');
    }
  }, [loading, signedIn, paired, justConnected, segments]);

  if (loading) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="welcome" />
      <Stack.Screen name="auth" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="invite" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="connected" />
      {/* Один экран плеера: повторный переход не открывает второй плеер со вторым видео поверх. */}
      <Stack.Screen name="player" dangerouslySingular options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: '#1C0E20' } }} />
      <Stack.Screen name="call" options={{ animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: '#2B1230' } }} />
      <Stack.Screen name="game/[kind]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="j/[code]" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Unbounded_600SemiBold,
    Unbounded_700Bold,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const load = useSession((s) => s.load);
  useEffect(() => {
    load();
    initCalls();
  }, [load]);

  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Клавиатура: на Android (edge-to-edge) системный adjustResize не сдвигает экран, поэтому управляем сами. */}
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <RootStack />
        </QueryClientProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
