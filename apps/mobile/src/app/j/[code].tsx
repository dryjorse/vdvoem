import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { usePendingInvite } from '../../lib/pendingInvite';
import { useSession } from '../../lib/session';

/**
 * Ссылка-приглашение https://<сервер>/j/<код> или vdvoem://j/<код>: запоминаем
 * код и ведём к подключению. До входа код ждёт в памяти, после входа экран
 * «Пригласите пару» сразу подставляет его и подключает.
 */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const set = usePendingInvite((s) => s.set);
  const token = useSession((s) => s.token);
  useEffect(() => {
    const c = code?.replace(/[^a-z0-9]/gi, '').toUpperCase();
    if (c) set(c);
  }, [code, set]);
  return <Redirect href={token ? '/invite' : '/welcome'} />;
}
