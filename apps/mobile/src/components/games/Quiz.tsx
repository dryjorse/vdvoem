import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { Text } from '../text';
import Animated, { FadeInDown, FadeInRight, ZoomIn } from 'react-native-reanimated';
import type { GameDto, QuizQuestionView } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { IconCheck } from '../icons';
import { Mood } from '../Mood';
import { Avatar, Button, Tap } from '../ui';
import { Card, MoveError, useMove } from './common';

type Props = { game: GameDto<'who'> | GameDto<'compat'>; myName?: string; partnerName?: string; onAgain: () => void };

export function Quiz({ game, myName, partnerName, onAgain }: Props) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const total = v.questions.length;
  const nextQ = v.questions.findIndex((q) => q.mine === null);
  const isWho = game.kind === 'who';

  const label = (a: QuizQuestionView['mine'], q: QuizQuestionView) =>
    a === null ? '' : typeof a === 'number' ? (q.options?.[a] ?? '') : a === 'me' ? (myName ?? 'Я') : (partnerName ?? 'Партнёр');

  return (
    <View style={{ gap: 14 }}>
      <Progress me={v.answeredByMe} partner={v.answeredByPartner} total={total} partnerName={partnerName} />

      {nextQ >= 0 ? (
        <Animated.View key={nextQ} entering={FadeInRight.springify().damping(18)}>
          <LinearGradient colors={isWho ? ['#FFD27A', '#FF9A6B'] : ['#E2D6FF', '#C9A7FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 20, gap: 16, minHeight: 230 }}>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase', color: isWho ? '#6B2A1A' : '#3F2380' }}>
              Вопрос {nextQ + 1} из {total}
            </Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 26, color: colors.text }}>{v.questions[nextQ]!.text}</Text>
            <View style={{ marginTop: 'auto', gap: 10, flexDirection: isWho ? 'row' : 'column' }}>
              {isWho
                ? (['me', 'partner'] as const).map((who) => (
                    <Tap
                      key={who}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => move({ q: nextQ, a: who })}
                      style={{ flex: 1, minHeight: 58, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                    >
                      <Avatar who={who} name={who === 'me' ? myName : partnerName} size={30} ring="transparent" />
                      <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>
                        {who === 'me' ? 'Я' : (partnerName ?? 'Партнёр')}
                      </Text>
                    </Tap>
                  ))
                : v.questions[nextQ]!.options!.map((o, i) => (
                    <Tap
                      key={o}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => move({ q: nextQ, a: i })}
                      style={{ minHeight: 50, borderRadius: 16, backgroundColor: colors.surface, paddingHorizontal: 16, justifyContent: 'center' }}
                    >
                      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.text }}>{o}</Text>
                    </Tap>
                  ))}
            </View>
          </LinearGradient>
        </Animated.View>
      ) : (
        <Animated.View entering={ZoomIn.springify().damping(16)}>
          <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22 }}>
            <View style={{ flexDirection: 'row' }}>
              <Mood mood={v.finished ? (v.matches * 2 >= total ? 'love' : 'think') : 'sleep'} size={92} />
              <Mood mood={v.finished ? (v.matches * 2 >= total ? 'miss' : 'busy') : 'think'} size={92} />
            </View>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text, textAlign: 'center' }}>
              {v.finished ? `Совпало ${v.matches} из ${total}` : 'Вы ответили на всё'}
            </Text>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.textSecondary, textAlign: 'center' }}>
              {v.finished
                ? v.matches * 2 >= total
                  ? 'Вы отлично знаете друг друга'
                  : 'Есть что обсудить вечером'
                : `Ждём ответы ${partnerName ?? 'партнёра'}. Совпадения откроются сразу`}
            </Text>
            {v.finished && <Button title="Сыграть ещё" onPress={onAgain} style={{ alignSelf: 'stretch', marginTop: 8 }} />}
          </Card>
        </Animated.View>
      )}

      <MoveError error={error} />

      {v.answeredByMe > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 16, color: colors.text }}>Ответы</Text>
          {v.questions.map((q, i) =>
            q.mine === null ? null : (
              <Animated.View key={i} entering={FadeInDown.delay(i * 40)}>
                <Card style={{ gap: 8, padding: 14 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.text }}>{q.text}</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Chip text={`Вы: ${label(q.mine, q)}`} />
                    {q.theirs === null ? (
                      <Chip text={`${partnerName ?? 'Партнёр'} ещё думает…`} muted />
                    ) : (
                      <Chip text={`${partnerName ?? 'Партнёр'}: ${label(q.theirs, q)}`} />
                    )}
                    {q.match !== null && (
                      <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        {q.match && <IconCheck size={14} color={colors.online} />}
                        <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: q.match ? colors.online : colors.accent }}>
                          {q.match ? 'совпало' : 'мимо'}
                        </Text>
                      </View>
                    )}
                  </View>
                </Card>
              </Animated.View>
            ),
          )}
        </View>
      )}
    </View>
  );
}

function Chip({ text, muted }: { text: string; muted?: boolean }) {
  return (
    <View style={{ maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: muted ? colors.bg : colors.soft }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: muted ? colors.textSecondary : colors.text }}>{text}</Text>
    </View>
  );
}

function Progress({ me, partner, total, partnerName }: { me: number; partner: number; total: number; partnerName?: string }) {
  const row = (who: 'me' | 'partner', name: string, n: number) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={{ width: 84, fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary }} numberOfLines={1}>
        {name}
      </Text>
      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.soft, overflow: 'hidden' }}>
        <LinearGradient
          colors={who === 'me' ? ['#FFB547', '#FF7A59'] : ['#C9A7FF', '#FF7AA8']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ width: `${(n / total) * 100}%`, height: '100%', borderRadius: 4 }}
        />
      </View>
      <Text style={{ width: 40, textAlign: 'right', fontFamily: fonts.extrabold, fontSize: 13, color: colors.text }}>
        {n}/{total}
      </Text>
    </View>
  );
  return (
    <Card style={{ gap: 8, padding: 14 }}>
      {row('me', 'Вы', me)}
      {row('partner', partnerName ?? 'Партнёр', partner)}
    </Card>
  );
}
