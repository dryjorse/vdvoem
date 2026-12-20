import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { create } from 'zustand';

interface VoiceState {
  /** id сообщения, которое сейчас играет (или стоит на паузе). */
  current: string | null;
  playing: boolean;
  /** Секунды. */
  position: number;
  duration: number;
}

/**
 * Один плеер на все голосовые и треки в чате: новое сообщение останавливает предыдущее,
 * а пузыри только показывают его состояние.
 */
export const useVoice = create<VoiceState>(() => ({ current: null, playing: false, position: 0, duration: 0 }));

let player: AudioPlayer | null = null;
let sub: { remove: () => void } | null = null;
/** Номер последнего нажатия: быстрые нажатия на разные сообщения не создают два плеера. */
let ticket = 0;

function stopCurrent() {
  sub?.remove();
  sub = null;
  try {
    player?.pause();
    player?.remove();
  } catch {
    // плеер уже освобождён
  }
  player = null;
}

export async function toggleVoice(id: string, url: string, durationMs?: number) {
  const st = useVoice.getState();
  if (st.current === id && player) {
    if (st.playing) player.pause();
    else {
      // Доиграло до конца — начинаем сначала.
      if (st.duration && st.position >= st.duration - 0.25) await player.seekTo(0);
      player.play();
    }
    useVoice.setState({ playing: !st.playing });
    return;
  }
  const mine = ++ticket;
  stopCurrent();
  useVoice.setState({ current: id, playing: true, position: 0, duration: (durationMs ?? 0) / 1000 });
  await setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  if (mine !== ticket) return;
  const p = createAudioPlayer(url, { updateInterval: 100 });
  player = p;
  sub = p.addListener('playbackStatusUpdate', (s) => {
    if (player !== p) return;
    const finished = s.didJustFinish;
    useVoice.setState({
      position: finished ? 0 : s.currentTime,
      // У webm из браузерной записи длительность бывает Infinity.
      duration: Number.isFinite(s.duration) && s.duration > 0 ? s.duration : useVoice.getState().duration,
      playing: finished ? false : s.playing,
    });
    if (finished) void p.seekTo(0);
  });
  p.play();
}

/** Перемотка внутри играющего сообщения (доля 0…1). */
export function seekVoice(id: string, part: number) {
  const st = useVoice.getState();
  if (st.current !== id || !player || !st.duration) return;
  const t = Math.max(0, Math.min(1, part)) * st.duration;
  void player.seekTo(t);
  useVoice.setState({ position: t });
}

export function stopVoice() {
  ticket++;
  stopCurrent();
  useVoice.setState({ current: null, playing: false, position: 0 });
}
