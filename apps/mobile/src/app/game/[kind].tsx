import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { Text } from '../../components/text';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { GAME_KINDS, GAME_META, type AnyGameDto, type GameDto, type GameKind } from '@vdvoem/shared';
import { BackButton } from '../../components/BackButton';
import { GAME_STYLE, GameIcon, HeartsPill } from '../../components/games/common';
import { Draw } from '../../components/games/Draw';
import { Quiz } from '../../components/games/Quiz';
import { Roulette } from '../../components/games/Roulette';
import { Sea } from '../../components/games/Sea';
import { TicTacToe } from '../../components/games/TicTacToe';
import { Truth } from '../../components/games/Truth';
import { Mood } from '../../components/Mood';
import { Body, Button, Screen, Title } from '../../components/ui';
import { api } from '../../lib/api';
import { removeGame, startGame, useGameOf, useGames } from '../../lib/games';
import { usePaired } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { KEYBOARD_GAP } from '../../lib/keyboard';
import { colors, fonts } from '../../theme';

export default function GameScreen() {
  const params = useLocalSearchParams<{ kind: string }>();
  const kind = (GAME_KINDS as readonly string[]).includes(params.kind) ? (params.kind as GameKind) : 'who';
  const q = useGames();
  const game = useGameOf(kind) as AnyGameDto | null;
  const partnerName = usePaired()?.partner?.name;
  const myName = useSession((s) => s.me?.name);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = GAME_META[kind];
  // Бесконечные игры не «заканчиваются», поэтому их нельзя начать заново из итогов — только сбросить.
  const endless = kind === 'truth' || kind === 'roulette';

  const start = async (fresh: boolean) => {
    setStarting(true);
    setError(null);
    try {
      await startGame(kind, fresh);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const end = async () => {
    if (!game) return;
    removeGame(game.id);
    await api.removeGame(game.id).catch(() => undefined);
  };

  const again = () => start(true);
  const props = { partnerName, myName, onAgain: again };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/games'))} />
        {/* Одна строка: крупное название и так есть на карточке игры, а в шапке перенос выглядит криво. */}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flex: 1, fontFamily: fonts.extrabold, fontSize: 17, lineHeight: 22, color: colors.text }}>
          {meta.title}
        </Text>
        <HeartsPill hearts={q.data?.hearts} />
      </View>

      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 4, paddingBottom: 40, gap: 16 }}>
        {q.isPending ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : !game || (game.finished && endless) ? (
          <Intro kind={kind} loading={starting} onStart={() => start(false)} />
        ) : (
          <Animated.View entering={FadeInDown.duration(400)}>
            {(game.kind === 'who' || game.kind === 'compat') && <Quiz game={game as GameDto<'who'>} {...props} />}
            {game.kind === 'ttt' && <TicTacToe game={game} {...props} />}
            {game.kind === 'sea' && <Sea game={game} {...props} />}
            {game.kind === 'draw' && <Draw game={game} {...props} />}
            {game.kind === 'truth' && <Truth game={game} {...props} />}
            {game.kind === 'roulette' && <Roulette game={game} {...props} />}
          </Animated.View>
        )}
        {error && <Text style={{ textAlign: 'center', fontFamily: fonts.bold, color: colors.accent }}>{error}</Text>}
        {game && !game.finished && (
          <Pressable accessibilityRole="button" onPress={end} style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.link }}>
              {endless ? 'Закончить' : 'Закончить партию'}
            </Text>
          </Pressable>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function Intro({ kind, loading, onStart }: { kind: GameKind; loading: boolean; onStart: () => void }) {
  const meta = GAME_META[kind];
  const st = GAME_STYLE[kind];
  return (
    <Animated.View entering={FadeInDown.duration(500)} style={{ gap: 16 }}>
      <LinearGradient colors={[st.bg, '#FFFFFF']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ borderRadius: 28, padding: 22, alignItems: 'center', gap: 12 }}>
        <GameIcon kind={kind} size={56} />
        <View style={{ flexDirection: 'row' }}>
          <Mood mood="love" size={96} />
          <Mood mood="think" size={96} />
        </View>
        <Title style={{ fontSize: 22, textAlign: 'center' }}>{meta.title}</Title>
        <Body style={{ fontSize: 15, textAlign: 'center' }}>{meta.lead}</Body>
      </LinearGradient>
      <Button title="Начать" loading={loading} onPress={onStart} />
      <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
        Партнёр увидит игру у себя и сможет ответить, когда будет удобно
      </Text>
    </Animated.View>
  );
}
