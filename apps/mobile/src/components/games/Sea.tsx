import { useWindowDimensions, View } from 'react-native';
import { Text, MAX_FONT_SCALE } from '../text';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SEA, type GameDto, type SeaView } from '@vdvoem/shared';
import { colors, fonts } from '../../theme';
import { Mood } from '../Mood';
import { Button, Tap } from '../ui';
import { Card, MoveError, TurnBanner, useMove } from './common';

const WATER = '#EAF3FF';
const SHIP = '#8E5BE8';
const HIT = '#D63A62';
const LETTERS = 'АБВГДЕЖЗИК';

type CellKind = 'water' | 'ship' | 'miss' | 'hit' | 'sunk' | 'around';

function Grid({
  cells,
  size,
  onPress,
  last,
  label,
}: {
  cells: CellKind[];
  size: number;
  onPress?: (i: number) => void;
  last?: number | null;
  label: string;
}) {
  const c = size / SEA;
  return (
    <View accessibilityLabel={label} style={{ width: size, height: size, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 12, overflow: 'hidden', backgroundColor: WATER }}>
      {cells.map((k, i) => {
        const r = Math.floor(i / SEA);
        const col = i % SEA;
        const content =
          k === 'miss' || k === 'around' ? (
            <View style={{ width: c * 0.22, height: c * 0.22, borderRadius: c, backgroundColor: k === 'miss' ? '#7A4E5C' : '#C3B4C9' }} />
          ) : k === 'hit' || k === 'sunk' ? (
            <Text style={{ fontFamily: fonts.extrabold, fontSize: c * 0.6, lineHeight: c * 0.75, color: '#FFFFFF' }}>×</Text>
          ) : null;
        const bg = k === 'ship' ? SHIP : k === 'hit' ? HIT : k === 'sunk' ? '#6B1E3D' : 'transparent';
        const inner = (
          <View
            style={{
              width: c,
              height: c,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: bg,
              borderRightWidth: col < SEA - 1 ? 1 : 0,
              borderBottomWidth: r < SEA - 1 ? 1 : 0,
              borderColor: k === 'water' || k === 'miss' || k === 'around' ? '#D5E5FA' : 'rgba(255,255,255,.35)',
            }}
          >
            {i === last ? <Animated.View entering={ZoomIn.springify()}>{content}</Animated.View> : content}
          </View>
        );
        const tappable = onPress && (k === 'water' || k === 'ship');
        return tappable ? (
          <Tap key={i} accessibilityRole="button" accessibilityLabel={`${LETTERS[col]}${r + 1}`} onPress={() => onPress(i)}>
            {inner}
          </Tap>
        ) : (
          <View key={i}>{inner}</View>
        );
      })}
    </View>
  );
}

function myCells(v: SeaView): CellKind[] {
  const cells: CellKind[] = Array(SEA * SEA).fill('water');
  v.mine.ships.flat().forEach((i) => (cells[i] = 'ship'));
  v.mine.incoming.forEach((s) => (cells[s.cell] = s.hit ? 'hit' : 'miss'));
  return cells;
}

function enemyCells(v: SeaView): CellKind[] {
  const cells: CellKind[] = Array(SEA * SEA).fill('water');
  v.enemy.around.forEach((i) => (cells[i] = 'around'));
  if (v.phase === 'over') v.enemy.sunk.flat().forEach((i) => (cells[i] = 'ship'));
  v.enemy.shots.forEach((s) => (cells[s.cell] = s.hit ? 'hit' : 'miss'));
  // Потопленные корабли выделяем отдельно, но только те, что действительно добиты.
  v.enemy.sunk.forEach((sh) => sh.every((i) => cells[i] === 'hit') && sh.forEach((i) => (cells[i] = 'sunk')));
  return cells;
}

export function Sea({ game, partnerName, onAgain }: { game: GameDto<'sea'>; partnerName?: string; onAgain: () => void }) {
  const v = game.view;
  const { move, error, busy } = useMove(game.id);
  const { width } = useWindowDimensions();
  const big = Math.min(width - 40, 360);
  const small = Math.min(width * 0.5, 190);

  if (v.phase === 'setup') {
    return (
      <View style={{ gap: 14, alignItems: 'center' }}>
        <TurnBanner mine={!v.myReady} text={v.myReady ? `Ждём, пока ${partnerName ?? 'партнёр'} расставит корабли` : 'Расставьте флот'} />
        <Grid cells={myCells(v)} size={big} label="Ваше поле" />
        <Text style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary, textAlign: 'center' }}>
          4 палубы ×1, 3 ×2, 2 ×3, 1 ×4. Корабли не касаются друг друга
        </Text>
        {!v.myReady && (
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
            <Button title="Перемешать" variant="soft" disabled={busy} onPress={() => move({ t: 'shuffle' })} style={{ flex: 1 }} />
            <Button title="В бой" disabled={busy} onPress={() => move({ t: 'ready' })} style={{ flex: 1 }} />
          </View>
        )}
        {v.partnerReady && !v.myReady && (
          <Text style={{ textAlign: 'center', fontFamily: fonts.bold, fontSize: 13, color: colors.online }}>{partnerName ?? 'Партнёр'} уже готов(а)</Text>
        )}
        <MoveError error={error} />
      </View>
    );
  }

  const lastOnEnemy = v.last?.byMe ? v.last.cell : null;
  const lastOnMe = v.last && !v.last.byMe ? v.last.cell : null;

  return (
    <View style={{ gap: 14, alignItems: 'center' }}>
      {v.winner ? (
        <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center' }}>
          <Mood mood={v.winner === 'me' ? 'love' : 'miss'} size={90} />
          <Text style={{ fontFamily: fonts.display, fontSize: 22, color: colors.text }}>
            {v.winner === 'me' ? 'Победа! Флот потоплен' : `${partnerName ?? 'Партнёр'} победил(а)`}
          </Text>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.textSecondary }}>+10 сердечек паре</Text>
        </Animated.View>
      ) : (
        <TurnBanner
          mine={v.myTurn}
          partnerName={partnerName}
          text={
            v.last && v.last.hit
              ? v.last.byMe
                ? v.last.sunk ? 'Потопили! Стреляйте ещё' : 'Попали! Стреляйте ещё'
                : v.last.sunk ? `${partnerName ?? 'Партнёр'} потопил(а) ваш корабль` : `${partnerName ?? 'Партнёр'} попал(а) и стреляет ещё`
              : v.myTurn ? 'Ваш выстрел' : `Стреляет ${partnerName ?? 'партнёр'}`
          }
        />
      )}

      <View style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <Text numberOfLines={2} style={{ flex: 1, fontFamily: fonts.extrabold, fontSize: 14, color: colors.text }}>
          Море соперника · {partnerName ?? 'партнёр'}
        </Text>
        <Text style={{ flexShrink: 0, fontFamily: fonts.bold, fontSize: 13, color: colors.textSecondary }}>кораблей: {v.enemyLeft}</Text>
      </View>
      <Grid
        cells={enemyCells(v)}
        size={big}
        last={lastOnEnemy}
        label="Поле соперника"
        onPress={v.myTurn && !busy ? (cell) => move({ t: 'fire', cell }) : undefined}
      />
      <MoveError error={error} />

      <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center', alignSelf: 'stretch' }}>
        <Grid cells={myCells(v)} size={small} last={lastOnMe} label="Ваше поле" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontFamily: fonts.extrabold, fontSize: 14, color: colors.text }}>Ваш флот</Text>
          <Animated.Text maxFontSizeMultiplier={MAX_FONT_SCALE} key={v.myLeft} entering={FadeIn} style={{ fontFamily: fonts.semibold, fontSize: 13, color: colors.textSecondary }}>
            На плаву: {v.myLeft} из 10
          </Animated.Text>
        </View>
      </Card>
      {v.winner && <Button title="Новый бой" onPress={onAgain} style={{ alignSelf: 'stretch' }} />}
    </View>
  );
}
