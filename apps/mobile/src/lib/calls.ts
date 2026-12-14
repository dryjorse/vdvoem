import { router } from 'expo-router';
import { create } from 'zustand';
import { isLiveCall, type CallDto } from '@vdvoem/shared';
import { api } from './api';
import { callKeep, setupCallKeep } from './callkeep';
import { keys, queryClient } from './queryClient';
import { useSession } from './session';
import type { CoupleDto } from '@vdvoem/shared';

interface CallState {
  /** null — ещё не знаем, настроены ли звонки на сервере. */
  enabled: boolean | null;
  call: CallDto | null;
  join: { url: string; token: string } | null;
  error: string | null;
  busy: boolean;
}

export const useCall = create<CallState>(() => ({ enabled: null, call: null, join: null, error: null, busy: false }));

const myId = () => useSession.getState().me?.id;
const partnerName = () => queryClient.getQueryData<CoupleDto | null>(keys.couple)?.partner?.name ?? 'Партнёр';
const isIncoming = (c: CallDto) => c.status === 'ringing' && c.callerId !== myId();

function openCallScreen() {
  // Экран звонка один; повторный push не плодит копии.
  router.navigate('/call');
}

/** Пришло новое состояние звонка (по сокету или в ответе на наш запрос). */
export function applyCall(c: CallDto) {
  const prev = useCall.getState().call;
  const prevId = prev?.id;
  const prevStatus = prev?.status;
  // Завершение другого (старого) звонка не должно сбивать текущий.
  if (prevId && prevId !== c.id && isLiveCall(prev) && !isLiveCall(c)) return;
  useCall.setState({ call: c, error: null });
  if (isLiveCall(c)) {
    if (isIncoming(c) && prevId !== c.id) {
      callKeep.incoming(c.id, partnerName(), c.video);
      openCallScreen();
    }
    if (c.status === 'active' && prevStatus === 'ringing') callKeep.connected(c.id);
  } else {
    callKeep.ended(c.id, c.status === 'missed' ? 3 : 2);
    useCall.setState({ join: null });
  }
}

export async function refreshCall() {
  try {
    const { enabled, call } = await api.currentCall();
    useCall.setState({ enabled });
    if (call) applyCall(call);
    else if (isLiveCall(useCall.getState().call)) useCall.setState({ call: null, join: null });
  } catch {
    // нет сети: узнаем при следующем подключении
  }
}

async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
  useCall.setState({ busy: true, error: null });
  try {
    return await fn();
  } catch (e) {
    useCall.setState({ error: (e as Error).message });
    return undefined;
  } finally {
    useCall.setState({ busy: false });
  }
}

export async function startCall(video: boolean) {
  const res = await run(() => api.startCall(video));
  if (!res) return openCallScreen();
  useCall.setState({ join: { url: res.url, token: res.token } });
  applyCall(res.call);
  if (res.call.callerId === myId()) callKeep.outgoing(res.call.id, partnerName(), video);
  openCallScreen();
}

export async function acceptCall() {
  const c = useCall.getState().call;
  if (!c) return;
  const res = await run(() => api.acceptCall(c.id));
  if (!res) return;
  callKeep.answered(c.id);
  useCall.setState({ join: { url: res.url, token: res.token } });
  applyCall(res.call);
}

let hangingUp: string | null = null;
export async function hangupCall() {
  const c = useCall.getState().call;
  if (!c || !isLiveCall(c) || hangingUp === c.id) return;
  hangingUp = c.id;
  try {
    const res = await run(() => api.hangupCall(c.id));
    applyCall(res ?? { ...c, status: c.status === 'ringing' ? 'missed' : 'ended', endedAt: new Date().toISOString() });
    callKeep.end(c.id);
  } finally {
    hangingUp = null;
  }
}

/** Связь с системным экраном звонка. Вызывается один раз при старте приложения. */
export function initCalls() {
  setupCallKeep({
    onAnswer: (id) => {
      if (useCall.getState().call?.id === id) {
        callKeep.toForeground();
        openCallScreen();
        acceptCall();
      }
    },
    onEnd: (id) => {
      if (useCall.getState().call?.id === id) hangupCall();
    },
    onShowIncoming: (id) => {
      if (useCall.getState().call?.id === id) openCallScreen();
    },
  });
}
