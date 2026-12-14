import { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { INK_COLORS, type GameDto, type Stroke } from '@vdvoem/shared';
import { onInk, sendInk } from '../../lib/games';
import { colors, fonts } from '../../theme';
import { IconSend } from '../icons';
import { Mood } from '../Mood';
import { Button, Tap } from '../ui';
import { Card, MoveError, TurnBanner, useMove } from './common';

const WIDTHS = [6, 14, 28] as const;

function pathOf(p: number[], k: number) {
  if (p.length < 2) return '';
  let d = `M${p[0]! * k} ${p[1]! * k}`;
  if (p.length === 2) return `${d} l0.1 0`;
  for (let i = 2; i < p.length; i += 2) d += ` L${p[i]! * k} ${p[i + 1]! * k}`;
  return d;
}

function StrokePath({ s, k }: { s: Stroke; k: number }) {
  return <Path d={pathOf(s.p, k)} stroke={s.c} strokeWidth={s.w * k} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

export function Draw({ game, partnerName, onAgain }: { game: GameDto<'draw'>; partnerName?: string; onAgain: () => void }) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const { width } = useWindowDimensions();
  const size = Math.min(width - 40, 420);
  const k = size / 1000;

  const [color, setColor] = useState<(typeof INK_COLORS)[number]>(INK_COLORS[0]);
  const [w, setW] = useState<number>(WIDTHS[0]);
  const [current, setCurrent] = useState<number[] | null>(null);
  const [pending, setPending] = useState<{ s: Stroke; at: number }[]>([]);
  const [live, setLive] = useState<Stroke | null>(null);
  const [guess, setGuess] = useState('');
  const pts = useRef<number[]>([]);
  const lastInk = useRef(0);

  // Рисунок сменился целиком (новый раунд, очистка, отмена): сбрасываем локальное.
  useEffect(() => {
    setPending([]);
    setLive(null);
  }, [v.rev]);
  // Подтверждённые сервером штрихи убираем из ожидающих.
  useEffect(() => {
    setPending((p) => p.filter((x) => x.at >= v.strokes.length));
    setLive(null);
  }, [v.strokes.length]);
  // Живой штрих партнёра.
  useEffect(() => onInk((p) => p.id === game.id && setLive(p.s)), [game.id]);

  const canDraw = v.amDrawer && v.phase === 'drawing';
  const clamp = (n: number) => Math.max(0, Math.min(1000, Math.round(n / k)));

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(canDraw)
        .minDistance(0)
        .onBegin((e) => {
          pts.current = [clamp(e.x), clamp(e.y)];
          setCurrent([...pts.current]);
        })
        .onUpdate((e) => {
          const x = clamp(e.x);
          const y = clamp(e.y);
          const n = pts.current.length;
          if (Math.hypot(x - pts.current[n - 2]!, y - pts.current[n - 1]!) < 6 || n >= 2000) return;
          pts.current.push(x, y);
          setCurrent([...pts.current]);
          const now = Date.now();
          if (now - lastInk.current > 70) {
            lastInk.current = now;
            sendInk(game.id, { c: color, w, p: pts.current });
          }
        })
        .onFinalize(() => {
          const p = pts.current;
          pts.current = [];
          setCurrent(null);
          if (p.length < 2) return;
          const s: Stroke = { c: color, w, p };
          setPending((prev) => [...prev, { s, at: v.strokes.length + prev.length }]);
          move({ t: 'stroke', s });
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canDraw, color, w, k, game.id, v.strokes.length, move],
  );

  const submitGuess = () => {
    const t = guess.trim();
    if (!t) return;
    setGuess('');
    move({ t: 'guess', text: t });
  };

  if (v.phase === 'over') {
    return (
      <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ flexDirection: 'row' }}>
          <Mood mood="love" size={96} />
          <Mood mood="think" size={96} />
        </View>
        <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>Угадано {v.solved} из {v.rounds}</Text>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.textSecondary }}>
          {v.solved >= v.rounds - 1 ? 'Вы понимаете друг друга с полуштриха' : 'Художники растут с каждой партией'}
        </Text>
        <Button title="Ещё партию" onPress={onAgain} style={{ alignSelf: 'stretch', marginTop: 8 }} />
      </Animated.View>
    );
  }

  const shown = [...v.strokes, ...pending.map((p) => p.s)];

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'position' : undefined} keyboardVerticalOffset={60}>
      <View style={{ gap: 12, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary }}>
            Раунд {v.round + 1} из {v.rounds}
          </Text>
          <TurnBanner
            mine={v.amDrawer}
            text={v.phase === 'revealed' ? 'Раунд окончен' : v.amDrawer ? 'Вы рисуете' : `Рисует ${partnerName ?? 'партнёр'}`}
          />
        </View>

        <Card style={{ alignSelf: 'stretch', alignItems: 'center', paddingVertical: 12 }}>
          {v.word ? (
            <Animated.View key={v.word} entering={FadeIn} style={{ alignItems: 'center' }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>
                {v.amDrawer && v.phase === 'drawing' ? 'Нарисуйте слово' : 'Это было слово'}
              </Text>
              <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.accentDeep }}>{v.word}</Text>
            </Animated.View>
          ) : (
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.textSecondary }}>Угадайте слово</Text>
              <View style={{ flexDirection: 'row', gap: 5 }} accessibilityLabel={`${v.letters} букв`}>
                {Array.from({ length: v.letters }, (_, i) => (
                  <View key={i} style={{ width: 16, height: 4, borderRadius: 2, backgroundColor: colors.accent, opacity: 0.6 }} />
                ))}
              </View>
            </View>
          )}
        </Card>

        <GestureDetector gesture={pan}>
          <View
            accessibilityLabel={v.amDrawer ? 'Холст для рисования' : 'Рисунок партнёра'}
            style={{ width: size, height: size, borderRadius: 24, backgroundColor: colors.surface, overflow: 'hidden', borderWidth: 2, borderColor: colors.chipBorder }}
          >
            <Svg width={size} height={size}>
              {shown.map((s, i) => (
                <StrokePath key={i} s={s} k={k} />
              ))}
              {live && !v.amDrawer && <StrokePath s={live} k={k} />}
              {current && <StrokePath s={{ c: color, w, p: current }} k={k} />}
            </Svg>
            {shown.length === 0 && !current && !live && (
              <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: '#C9A3AE' }}>
                  {v.amDrawer ? 'Рисуйте пальцем здесь' : `${partnerName ?? 'Партнёр'} скоро начнёт рисовать`}
                </Text>
              </View>
            )}
          </View>
        </GestureDetector>

        {canDraw && (
          <Animated.View entering={FadeInDown} style={{ alignSelf: 'stretch', gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {INK_COLORS.map((c) => (
                <Tap
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={c === '#FFFFFF' ? 'Ластик' : `Цвет ${c}`}
                  accessibilityState={{ selected: color === c }}
                  onPress={() => setColor(c)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 1,
                    borderColor: color === c ? colors.accentDeep : colors.border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {c === '#FFFFFF' && <Text style={{ fontSize: 11, fontFamily: fonts.extrabold, color: colors.textSecondary }}>⌫</Text>}
                </Tap>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              {WIDTHS.map((x) => (
                <Tap
                  key={x}
                  accessibilityRole="button"
                  accessibilityLabel={`Толщина ${x}`}
                  accessibilityState={{ selected: w === x }}
                  onPress={() => setW(x)}
                  style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: w === x ? colors.pink : colors.surface, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View style={{ width: x * 0.7 + 4, height: x * 0.7 + 4, borderRadius: 20, backgroundColor: color === '#FFFFFF' ? colors.textSecondary : color }} />
                </Tap>
              ))}
              <View style={{ flex: 1 }} />
              <SmallBtn title="Отменить" onPress={() => move({ t: 'undo' })} disabled={busy || v.strokes.length === 0} />
              <SmallBtn title="Очистить" onPress={() => move({ t: 'clear' })} disabled={busy || v.strokes.length === 0} />
            </View>
            <SmallBtn title="Другое слово" onPress={() => move({ t: 'skip' })} disabled={busy} />
          </Animated.View>
        )}

        {!v.amDrawer && v.phase === 'drawing' && (
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={guess}
              onChangeText={setGuess}
              placeholder="Ваш вариант"
              placeholderTextColor="#B9909B"
              accessibilityLabel="Ваш вариант"
              returnKeyType="send"
              onSubmitEditing={submitGuess}
              maxLength={40}
              style={{ flex: 1, height: 52, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 16, fontFamily: fonts.semibold, fontSize: 16, color: colors.text }}
            />
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Отправить вариант"
              onPress={submitGuess}
              style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
            >
              <IconSend size={20} color="#FFFFFF" />
            </Tap>
          </View>
        )}

        <MoveError error={error} />

        {v.guesses.length > 0 && (
          <View style={{ alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {v.guesses.slice(-8).map((g, i) => (
              <Animated.View
                key={`${i}-${g.text}`}
                entering={ZoomIn}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: g.ok ? '#DDF5E8' : colors.soft }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: g.ok ? '#1F7A4C' : colors.textSecondary, textDecorationLine: g.ok ? 'none' : 'line-through' }}>
                  {g.text}
                </Text>
              </Animated.View>
            ))}
          </View>
        )}

        {v.phase === 'revealed' ? (
          <Animated.View entering={ZoomIn.springify()} style={{ alignSelf: 'stretch', gap: 10 }}>
            <Text style={{ textAlign: 'center', fontFamily: fonts.extrabold, fontSize: 16, color: v.guesses.some((g) => g.ok) ? colors.online : colors.textSecondary }}>
              {v.guesses.some((g) => g.ok) ? 'Угадано! +10 сердечек' : 'В этот раз не угадали'}
            </Text>
            <Button title={v.round + 1 >= v.rounds ? 'Итоги' : 'Следующий раунд'} disabled={busy} onPress={() => move({ t: 'next' })} />
          </Animated.View>
        ) : (
          !v.amDrawer && <SmallBtn title="Сдаюсь, покажи слово" onPress={() => move({ t: 'giveup' })} disabled={busy} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function SmallBtn({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Tap
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
    >
      <Text style={{ fontFamily: fonts.extrabold, fontSize: 13, color: colors.accentDeep }}>{title}</Text>
    </Tap>
  );
}
