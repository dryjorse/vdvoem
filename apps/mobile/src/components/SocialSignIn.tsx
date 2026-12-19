import type { OAuthProvider } from '@vdvoem/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { api } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { useSession } from '../lib/session';
import {
  appleAvailable,
  googleConfigured,
  signInWithApple,
  signInWithGoogle,
  SignInCancelled,
  type ProviderToken,
} from '../lib/socialAuth';
import { colors, fonts } from '../theme';
import { Text } from './text';
import { Tap } from './ui';

function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

function AppleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#FFFFFF"
        d="M16.37 12.73c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.83-.81-3-.79-1.55.02-2.97.9-3.77 2.28-1.6 2.78-.41 6.9 1.15 9.16.76 1.1 1.67 2.34 2.87 2.3 1.15-.05 1.58-.75 2.97-.75s1.78.75 3 .72c1.24-.02 2.02-1.12 2.78-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.39-.92-2.41-3.64zM14.1 5.98c.63-.77 1.06-1.84.94-2.9-.91.04-2.01.6-2.66 1.37-.58.67-1.09 1.76-.95 2.8 1.01.08 2.04-.51 2.67-1.27z"
      />
    </Svg>
  );
}

function ProviderButton({
  title,
  icon,
  dark,
  busy,
  disabled,
  onPress,
}: {
  title: string;
  icon: React.ReactNode;
  dark?: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 54,
        borderRadius: 18,
        paddingHorizontal: 18,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        backgroundColor: dark ? '#000000' : colors.surface,
        borderWidth: dark ? 0 : 1.5,
        borderColor: colors.border,
        opacity: disabled && !busy ? 0.6 : 1,
      }}
    >
      {busy ? <ActivityIndicator color={dark ? '#FFFFFF' : colors.accent} /> : icon}
      <Text
        numberOfLines={2}
        style={{ flexShrink: 1, textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 16, color: dark ? '#FFFFFF' : colors.text }}
      >
        {title}
      </Text>
    </Tap>
  );
}

/**
 * Кнопки «Продолжить с Google / Apple» и разделитель «или». Если ни один
 * провайдер не настроен в этой сборке, не рисует ничего.
 */
export function SocialSignIn({ onError, disabled }: { onError: (message: string | null) => void; disabled?: boolean }) {
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const signIn = useSession((s) => s.signIn);

  useEffect(() => {
    appleAvailable().then(setApple);
  }, []);

  if (!googleConfigured && !apple) return null;

  async function run(provider: OAuthProvider, getToken: () => Promise<ProviderToken>) {
    onError(null);
    setBusy(provider);
    try {
      const { idToken, name } = await getToken();
      const res = await api.oauth({ provider, idToken, name });
      queryClient.clear();
      await signIn(res.token, res.user);
    } catch (e) {
      if (!(e instanceof SignInCancelled)) onError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const locked = !!busy || !!disabled;
  return (
    <View style={{ gap: 12 }}>
      {apple && Platform.OS === 'ios' && (
        <ProviderButton
          title="Продолжить с Apple"
          icon={<AppleLogo />}
          dark
          busy={busy === 'apple'}
          disabled={locked}
          onPress={() => run('apple', signInWithApple)}
        />
      )}
      {googleConfigured && (
        <ProviderButton
          title="Продолжить с Google"
          icon={<GoogleLogo />}
          busy={busy === 'google'}
          disabled={locked}
          onPress={() => run('google', signInWithGoogle)}
        />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary }}>или по email</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>
    </View>
  );
}
