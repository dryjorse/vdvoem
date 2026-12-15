import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../text';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Reaction } from '@vdvoem/shared';
import { onReaction } from '../../lib/watchBus';

export const REACTION_EMOJI: Record<Reaction, string> = {
  heart: '❤️',
  laugh: '😂',
  wow: '😮',
  cry: '😢',
  fire: '🔥',
};

function Floater({ kind, x, onEnd }: { kind: Reaction; x: number; onEnd: () => void }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) });
    const id = setTimeout(onEnd, 2300);
    return () => clearTimeout(id);
  }, [onEnd, t]);
  const a = useAnimatedStyle(() => ({
    opacity: 1 - t.value,
    transform: [{ translateY: -t.value * 180 }, { scale: 0.8 + t.value * 0.6 }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', bottom: 10, left: `${x}%` }, a]}>
      <Text style={{ fontSize: 34 }}>{REACTION_EMOJI[kind]}</Text>
    </Animated.View>
  );
}

/** Всплывающие реакции поверх видео: свои и партнёра. */
export function ReactionLayer() {
  const [items, setItems] = useState<{ id: number; kind: Reaction; x: number }[]>([]);
  useEffect(
    () =>
      onReaction((r) =>
        setItems((prev) => [...prev.slice(-12), { id: Date.now() + Math.random(), kind: r.kind, x: 10 + Math.random() * 75 }]),
      ),
    [],
  );
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {items.map((it) => (
        <Floater key={it.id} kind={it.kind} x={it.x} onEnd={() => setItems((p) => p.filter((x) => x.id !== it.id))} />
      ))}
    </View>
  );
}
