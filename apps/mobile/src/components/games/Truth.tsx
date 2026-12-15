import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';
import { Text, MAX_FONT_SCALE } from '../text';
import Animated, { FlipInEasyY, FadeIn } from 'react-native-reanimated';
import type { GameDto } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { Mood } from '../Mood';
import { Button, Tap } from '../ui';
import { Card, MoveError, TurnBanner, useMove } from './common';

export function Truth({ game, partnerName }: { game: GameDto<'truth'>; partnerName?: string }) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const who = partnerName ?? 'Партнёр';

  return (
    <View style={{ gap: 16 }}>
      <TurnBanner mine={v.myTurn} partnerName={partnerName} text={v.myTurn ? 'Ваша очередь' : `Очередь: ${who}`} />

      {v.card ? (
        <Animated.View key={v.card.text} entering={FlipInEasyY.duration(500)}>
          <LinearGradient
            colors={v.card.type === 'truth' ? ['#C9A7FF', '#FF7AA8'] : ['#FFB547', '#FF7A59']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 28, padding: 24, minHeight: 260, gap: 14 }}
          >
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: '#FFFFFF' }}>
              {v.card.type === 'truth' ? 'Правда' : 'Действие'} · {v.myTurn ? 'для вас' : `для ${who}`}
            </Text>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: '#FFFFFF' }}>{v.card.text}</Text>
            <View style={{ marginTop: 'auto', alignSelf: 'flex-end' }}>
              <Mood mood={v.card.type === 'truth' ? 'think' : 'busy'} size={70} />
            </View>
          </LinearGradient>
        </Animated.View>
      ) : (
        <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
          <Mood mood={v.myTurn ? 'love' : 'think'} size={96} />
          <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.text, textAlign: 'center' }}>
            {v.myTurn ? 'Правда или действие?' : `${who} выбирает карточку`}
          </Text>
        </Card>
      )}

      {v.myTurn && !v.card && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['truth', 'dare'] as const).map((t) => (
            <Tap
              key={t}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => move({ t: 'pick', type: t })}
              style={{ flex: 1, borderRadius: 20, overflow: 'hidden' }}
            >
              <LinearGradient
                colors={t === 'truth' ? ['#C9A7FF', '#FF7AA8'] : ['#FFB547', '#FF7A59']}
                style={{ minHeight: 72, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontFamily: fonts.display, fontSize: 18, color: '#FFFFFF' }}>
                  {t === 'truth' ? 'Правда' : 'Действие'}
                </Text>
              </LinearGradient>
            </Tap>
          ))}
        </View>
      )}

      {v.myTurn && v.card && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Пропустить" variant="soft" disabled={busy} onPress={() => move({ t: 'skip' })} style={{ flex: 1 }} />
          <Button title="Готово" disabled={busy} onPress={() => move({ t: 'done' })} style={{ flex: 1 }} />
        </View>
      )}
      {!v.myTurn && v.card && (
        <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} entering={FadeIn} style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary }}>
          {v.card.type === 'truth' ? `Ждём честный ответ от ${who}. Можно обсудить в чате` : `${who} выполняет задание`}
        </Animated.Text>
      )}

      <MoveError error={error} />

      <Card style={{ flexDirection: 'row', justifyContent: 'space-around', gap: 12, paddingVertical: 14 }}>
        {[
          { label: 'Вы выполнили', n: v.doneByMe },
          { label: `${who} выполнил(а)`, n: v.doneByPartner },
        ].map((x) => (
          <View key={x.label} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.accent }}>{x.n}</Text>
            <Text numberOfLines={2} style={{ textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
              {x.label}
            </Text>
          </View>
        ))}
      </Card>
      <Text style={{ textAlign: 'center', fontFamily: fonts.semibold, fontSize: 12, color: colors.textSecondary }}>
        +2 сердечка за каждую выполненную карточку
      </Text>
    </View>
  );
}
