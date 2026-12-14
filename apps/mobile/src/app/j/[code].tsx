import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { usePendingInvite } from '../../lib/pendingInvite';
import { useSession } from '../../lib/session';

/** Ссылка-приглашение vdvoem.app/j/<код>: запоминаем код и ведём к подключению. */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const set = usePendingInvite((s) => s.set);
  const token = useSession((s) => s.token);
  useEffect(() => {
    if (code) set(code.toUpperCase());
  }, [code, set]);
  return <Redirect href={token ? '/invite' : '/welcome'} />;
}
