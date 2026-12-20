import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Приложение на экране (не свёрнуто и не за экраном блокировки). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active' || AppState.currentState == null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}
