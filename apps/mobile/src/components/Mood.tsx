import { memo, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Rive, { Fit, type RiveRef } from 'rive-react-native';
import { MOODS, type Mood as MoodKey } from '@vdvoem/shared';
import { MOODS_RIV, MOODS_RIV_CONTRACT as C } from '../rive/assets';
import { MoodSvg } from './MoodSvg';

/**
 * Персонаж статуса. Если подключён moods.riv, рисуем его через Rive и
 * переключаем статус number-входом state machine; если файла нет или Rive
 * не смог его открыть, показываем векторного персонажа MoodSvg.
 */
type Props = { mood: MoodKey; size?: number };

let riveBroken = false;

function MoodImpl({ mood, size = 120 }: Props) {
  const [failed, setFailed] = useState(riveBroken);
  if (MOODS_RIV == null || failed) return <MoodSvg mood={mood} size={size} />;
  return (
    <RiveMood
      mood={mood}
      size={size}
      onFail={() => {
        riveBroken = true;
        setFailed(true);
      }}
    />
  );
}

function RiveMood({ mood, size, onFail }: Required<Props> & { onFail: () => void }) {
  const ref = useRef<RiveRef>(null);
  const index = MOODS.indexOf(mood);
  useEffect(() => {
    try {
      ref.current?.setInputState(C.stateMachine, C.moodInput, index);
    } catch {
      onFail();
    }
  }, [index, onFail]);
  return (
    <View style={{ width: size, height: size }}>
      <Rive
        ref={ref}
        source={MOODS_RIV as number}
        artboardName={C.artboard}
        stateMachineName={C.stateMachine}
        fit={Fit.Contain}
        autoplay
        style={{ width: size, height: size }}
        onPlay={() => ref.current?.setInputState(C.stateMachine, C.moodInput, index)}
        onError={onFail}
      />
    </View>
  );
}

export const Mood = memo(MoodImpl);
