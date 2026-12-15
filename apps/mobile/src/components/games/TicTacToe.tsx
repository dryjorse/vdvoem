import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { View } from 'react-native';
import { Text } from '../text';
import Animated, { useAnimatedProps, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { GameDto, Mark } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { Mood } from '../Mood';
import { Button, Tap } from '../ui';
import { Card, MoveError, TurnBanner, useMove } from './common';

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

/** Крестик и нолик «рисуются» штрихом при появлении. */
function MarkGlyph({ mark, size }: { mark: Mark; size: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 320 });
  }, [p]);
  const len = 60;
  const props = useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      {mark === 'x' ? (
        <>
          <APath d="M12 12L36 36" stroke={colors.accent} strokeWidth={6} strokeLinecap="round" strokeDasharray={len} animatedProps={props} />
          <APath d="M36 12L12 36" stroke={colors.accent} strokeWidth={6} strokeLinecap="round" strokeDasharray={len} animatedProps={props} />
        </>
      ) : (
        <ACircle cx={24} cy={24} r={11} stroke="#8E5BE8" strokeWidth={6} fill="none" strokeDasharray={len + 10} animatedProps={props} />
      )}
    </Svg>
  );
}

export function TicTacToe({ game, partnerName, onAgain }: { game: GameDto<'ttt'>; partnerName?: string; onAgain: () => void }) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const size = 300;
  const cell = size / 3;

  const center = (i: number) => ({ x: (i % 3) * cell + cell / 2, y: Math.floor(i / 3) * cell + cell / 2 });

  return (
    <View style={{ gap: 16, alignItems: 'center' }}>
      {v.winner ? (
        <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center', gap: 4 }}>
          <Mood mood={v.winner === 'me' ? 'love' : v.winner === 'draw' ? 'think' : 'miss'} size={90} />
          <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>
            {v.winner === 'me' ? 'Вы победили!' : v.winner === 'draw' ? 'Ничья' : `Победа: ${partnerName ?? 'партнёр'}`}
          </Text>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary }}>+5 сердечек паре</Text>
        </Animated.View>
      ) : (
        <TurnBanner mine={v.myTurn} partnerName={partnerName} text={v.myTurn ? `Ваш ход · вы ${v.myMark === 'x' ? 'крестики' : 'нолики'}` : undefined} />
      )}

      <LinearGradient colors={['#FFE9DF', '#FCE0EC']} style={{ borderRadius: 28, padding: 14 }}>
        <View style={{ width: size, height: size }}>
          <Svg width={size} height={size} style={{ position: 'absolute' }} aria-hidden>
            {[1, 2].map((k) => (
              <Line key={`v${k}`} x1={k * cell} y1={10} x2={k * cell} y2={size - 10} stroke="#F2C4B8" strokeWidth={4} strokeLinecap="round" />
            ))}
            {[1, 2].map((k) => (
              <Line key={`h${k}`} x1={10} y1={k * cell} x2={size - 10} y2={k * cell} stroke="#F2C4B8" strokeWidth={4} strokeLinecap="round" />
            ))}
          </Svg>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {v.board.map((m, i) => (
              <Tap
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`Клетка ${i + 1}: ${m === 'x' ? 'крестик' : m === 'o' ? 'нолик' : 'пусто'}`}
                disabled={!v.myTurn || !!m || busy}
                onPress={() => move({ cell: i })}
                style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}
              >
                {m && <MarkGlyph mark={m} size={cell * 0.72} />}
              </Tap>
            ))}
          </View>
          {v.line && (
            <Svg width={size} height={size} style={{ position: 'absolute' }} pointerEvents="none" aria-hidden>
              <Line
                x1={center(v.line[0]!).x}
                y1={center(v.line[0]!).y}
                x2={center(v.line[2]!).x}
                y2={center(v.line[2]!).y}
                stroke={colors.honey}
                strokeWidth={8}
                strokeLinecap="round"
                opacity={0.85}
              />
            </Svg>
          )}
        </View>
      </LinearGradient>

      <MoveError error={error} />
      {v.winner && <Button title="Ещё партию" onPress={onAgain} style={{ alignSelf: 'stretch' }} />}
      {!v.winner && (
        <Card style={{ alignSelf: 'stretch', padding: 12 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary, textAlign: 'center' }}>
            Можно ходить, когда удобно: партия подождёт
          </Text>
        </Card>
      )}
    </View>
  );
}
