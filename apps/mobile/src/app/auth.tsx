import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View, type TextInputInstance } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../components/text';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { LoginSchema, RegisterSchema } from '@vdvoem/shared';
import { BackButton } from '../components/BackButton';
import { Segmented } from '../components/Segmented';
import { SocialSignIn } from '../components/SocialSignIn';
import { Body, Button, Input, Label, Screen, Title } from '../components/ui';
import { api } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { useSession } from '../lib/session';
import { colors, fonts } from '../theme';
import { KEYBOARD_GAP } from '../lib/keyboard';

type Mode = 'register' | 'login';

export default function Auth() {
  const params = useLocalSearchParams<{ mode?: Mode }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'login' ? 'login' : 'register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signIn = useSession((s) => s.signIn);
  const emailRef = useRef<TextInputInstance>(null);
  const passRef = useRef<TextInputInstance>(null);

  async function submit() {
    setError(null);
    const parsed =
      mode === 'register'
        ? RegisterSchema.safeParse({ name, email, password })
        : LoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = String(issue?.path[0] ?? '');
      setError(
        field === 'email'
          ? 'Проверьте email'
          : field === 'name'
            ? 'Как вас зовут?'
            : (issue?.message ?? 'Проверьте поля'),
      );
      return;
    }
    setBusy(true);
    try {
      const res = mode === 'register' ? await api.register(parsed.data as never) : await api.login(parsed.data);
      queryClient.clear();
      await signIn(res.token, res.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen glow="right">
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <BackButton />
          <Label>Шаг {mode === 'register' ? '2' : '1'} из {mode === 'register' ? '3' : '2'}</Label>
        </View>
        <Animated.View entering={FadeInDown.duration(550)} style={{ marginTop: 18 }}>
          <Title>{mode === 'register' ? 'Создайте аккаунт' : 'С возвращением'}</Title>
          <Body style={{ marginTop: 8 }}>
            {mode === 'register'
              ? 'Пара минут, и у вас появится общее пространство.'
              : 'Войдите, чтобы вернуться к своей половинке.'}
          </Body>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(80).duration(550)} style={{ marginTop: 20 }}>
          <Segmented
            options={[
              { key: 'register', label: 'Регистрация' },
              { key: 'login', label: 'Вход' },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
          />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).duration(550)} style={{ marginTop: 22 }}>
          <SocialSignIn onError={setError} disabled={busy} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(160).duration(550)} style={{ gap: 16, marginTop: 18 }}>
          {mode === 'register' && (
            <Animated.View entering={FadeIn}>
              <Input
                label="Как вас зовут"
                placeholder="Тимур"
                value={name}
                onChangeText={setName}
                autoComplete="given-name"
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            </Animated.View>
          )}
          <Input
            ref={emailRef}
            label="Email"
            placeholder="you@mail.ru"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="next"
            onSubmitEditing={() => passRef.current?.focus()}
          />
          <Input
            ref={passRef}
            label="Пароль"
            placeholder={mode === 'register' ? 'Минимум 8 символов' : 'Ваш пароль'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {error && (
            <Animated.View entering={FadeIn}>
              <Text accessibilityLiveRegion="polite" style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.accent }}>
                {error}
              </Text>
            </Animated.View>
          )}
        </Animated.View>
        <View style={{ flex: 1, minHeight: 24 }} />
        <Button title={mode === 'register' ? 'Продолжить' : 'Войти'} onPress={submit} loading={busy} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}
