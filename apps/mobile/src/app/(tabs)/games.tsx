import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Text } from '../../components/text';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { GAME_KINDS, GAME_META, type AnyGameDto, type GameKind } from '@vdvoem/shared';
import { GAME_STYLE, GameIcon, HeartsPill } from '../../components/games/common';
import { Mood } from '../../components/Mood';
import { Screen, Tap, Title } from '../../components/ui';
import { useGameOf, useGames } from '../../lib/games';
import { usePaired } from '../../lib/queries';
import { colors, fonts, gradients, shadow } from '../../theme';

const open = (kind: GameKind) => router.push({ pathname: '/game/[kind]', params: { kind } });

/** Короткое описание состояния партии для списка. */
function statusOf(g: AnyGameDto, partner: string): { text: string; mine: boolean } {
  if (g.finished) return { text: 'Партия окончена', mine: false };
  if (g.turn === 'me') return { text: 'Ваш ход', mine: true };
  if (g.turn === 'partner') return { text: `Ходит ${partner}`, mine: false };
  switch (g.kind) {
    case 'who':
    case 'compat': {
      const total = g.view.questions.length;
      return g.view.answeredByMe < total
        ? { text: `Вы ответили ${g.view.answeredByMe} из ${total}`, mine: true }
        : { text: `${partner} отвечает: ${g.view.answeredByPartner} из ${total}`, mine: false };
    }
    case 'sea':
      return g.view.myReady ? { text: `${partner} расставляет флот`, mine: false } : { text: 'Расставьте флот', mine: true };
    case 'draw':
      return g.view.phase === 'revealed'
        ? { text: 'Раунд окончен, дальше?', mine: true }
        : g.view.amDrawer
          ? { text: 'Вы рисуете', mine: true }
          : { text: `${partner} рисует, угадывайте`, mine: true };
    default:
      return { text: 'Играете вместе', mine: false };
  }
}

export default function Games() {
  const q = useGames();
  const partner = usePaired()?.partner?.name ?? 'Партнёр';
  const who = useGameOf('who');
  const active = (q.data?.games ?? []).filter((g) => !g.finished && g.kind !== 'who');

  const heroText = !who
    ? { title: GAME_META.who.lead, sub: `Пять вопросов о вас двоих. ${partner} ответит у себя`, cta: 'Играть' }
    : who.finished
      ? { title: `Совпало ${who.view.matches} из ${who.view.questions.length}`, sub: 'Сыграйте ещё раз с новыми вопросами', cta: 'Посмотреть ответы' }
      : who.view.answeredByMe < who.view.questions.length
        ? {
            title: GAME_META.who.lead,
            sub: who.view.answeredByPartner
              ? `${partner} уже ответил(а) на ${who.view.answeredByPartner} из ${who.view.questions.length}`
              : `Вы ответили на ${who.view.answeredByMe} из ${who.view.questions.length}`,
            cta: who.view.answeredByMe ? 'Продолжить' : 'Играть',
          }
        : { title: 'Ждём ответы', sub: `${partner}: ${who.view.answeredByPartner} из ${who.view.questions.length}`, cta: 'Открыть' };

  return (
    <Screen edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}>
        <Animated.View entering={FadeInDown.duration(500)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Title style={{ flex: 1, fontSize: 24 }}>Игры для двоих</Title>
          <HeartsPill hearts={q.data?.hearts} />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(500)}>
          <Tap accessibilityRole="button" onPress={() => open('who')} style={[{ borderRadius: 26 }, shadow.button, { shadowColor: '#FF7A59' }]}>
            <LinearGradient colors={['#FFD27A', '#FF9A6B']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ borderRadius: 26, padding: 20, minHeight: 220, overflow: 'hidden' }}>
              <View style={{ position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,.22)', right: -40, top: -50 }} />
              <View style={{ position: 'absolute', right: 6, bottom: 54 }}>
                <Mood mood="love" size={78} />
              </View>
              <Text style={{ marginRight: 60, fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: '#6B2A1A' }}>
                Игра дня · {GAME_META.who.title}
              </Text>
              <Text style={{ marginTop: 10, marginRight: 56, fontFamily: fonts.display, fontSize: 19, lineHeight: 25, color: colors.text }}>{heroText.title}</Text>
              <Text style={{ marginTop: 8, marginRight: 70, fontFamily: fonts.bold, fontSize: 14, color: '#5A2418' }}>{heroText.sub}</Text>
              <View style={{ marginTop: 'auto', paddingTop: 14 }}>
                <View style={{ alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 22, paddingVertical: 10, borderRadius: 16, backgroundColor: colors.toast, justifyContent: 'center' }}>
                  <Text style={{ fontFamily: fonts.extrabold, fontSize: 15, color: '#FFFFFF' }}>{heroText.cta}</Text>
                </View>
              </View>
            </LinearGradient>
          </Tap>
        </Animated.View>

        {active.map((g, i) => {
          const st = statusOf(g, partner);
          return (
            <Animated.View key={g.id} entering={FadeInDown.delay(120 + i * 50).duration(500)}>
              <Tap
                accessibilityRole="button"
                onPress={() => open(g.kind)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, backgroundColor: colors.surface, ...shadow.card }}
              >
                <View style={{ borderRadius: 14, backgroundColor: GAME_STYLE[g.kind].bg, padding: 4 }}>
                  <GameIcon kind={g.kind} size={40} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
                    {GAME_META[g.kind].title}
                  </Text>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
                    {st.text}
                  </Text>
                </View>
                <LinearGradient
                  colors={st.mine ? gradients.accent : [colors.soft, colors.soft]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ minWidth: 80, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 }}
                >
                  <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: st.mine ? '#FFFFFF' : colors.accentDeep }}>
                    {st.mine ? 'Ходить' : 'Открыть'}
                  </Text>
                </LinearGradient>
              </Tap>
            </Animated.View>
          );
        })}

        <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>Все игры</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {GAME_KINDS.map((k, i) => (
            <Animated.View key={k} entering={FadeInDown.delay(200 + i * 40).duration(500)} style={{ width: '47.5%', flexGrow: 1 }}>
              <Tap
                accessibilityRole="button"
                onPress={() => open(k)}
                style={{ flex: 1, padding: 14, borderRadius: 20, backgroundColor: GAME_STYLE[k].bg, gap: 14, minHeight: 118 }}
              >
                <GameIcon kind={k} />
                <View>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.text }}>
                    {GAME_META[k].title}
                  </Text>
                  <Text numberOfLines={2} style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textMuted }}>
                    {GAME_META[k].meta}
                  </Text>
                </View>
              </Tap>
            </Animated.View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}
