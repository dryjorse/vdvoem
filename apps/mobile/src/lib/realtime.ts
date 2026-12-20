import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import type {
  ClientToServerEvents,
  CoupleDto,
  MessageDto,
  ServerToClientEvents,
  StatusDto,
} from '@vdvoem/shared';
import { API_URL } from './config';
import { keys, queryClient } from './queryClient';
import { useSession } from './session';
import { useJustConnected } from './justConnected';
import { applyRead, applyUpdated, bumpUnread, hasMessage, refreshUnread, upsertMessage } from './messagesCache';
import { emitReaction } from './watchBus';
import { receiveWatchChat } from './watchChat';
import { applyWatchState, syncClock } from './watchState';
import { applyCall, refreshCall } from './calls';
import { emitInk, removeGame, setHearts, upsertGame } from './games';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;
export const getSocket = () => socket;

interface LiveState {
  connected: boolean;
  partnerOnline: boolean;
  partnerTyping: boolean;
}
export const useLive = create<LiveState>(() => ({
  connected: false,
  partnerOnline: false,
  partnerTyping: false,
}));

function upsertStatus(s: StatusDto) {
  queryClient.setQueryData<StatusDto[]>(keys.statuses, (prev = []) => [
    ...prev.filter((x) => x.userId !== s.userId),
    s,
  ]);
}

/** Держит одно WebSocket-соединение, пока пользователь вошёл. */
export function useRealtime() {
  const token = useSession((s) => s.token);
  const myId = useSession((s) => s.me?.id);

  useEffect(() => {
    if (!token) return;
    const s: AppSocket = io(API_URL, { auth: { token }, transports: ['websocket'] });
    socket = s;
    let typingTimer: ReturnType<typeof setTimeout> | undefined;

    s.on('connect', () => {
      useLive.setState({ connected: true });
      // После переподключения подтягиваем то, что могли пропустить.
      queryClient.invalidateQueries({ queryKey: keys.messages });
      queryClient.invalidateQueries({ queryKey: keys.unread });
      queryClient.invalidateQueries({ queryKey: keys.statuses });
      queryClient.invalidateQueries({ queryKey: keys.watch });
      queryClient.invalidateQueries({ queryKey: keys.games });
      refreshCall();
      syncClock();
    });
    s.on('disconnect', () => useLive.setState({ connected: false }));
    // Сервер сам добавит сокет в комнату пары.
    s.on('couple:joined', (c: CoupleDto) => {
      useJustConnected.getState().set(true);
      queryClient.setQueryData(keys.couple, c);
    });
    s.on('couple:updated', (c) => queryClient.setQueryData(keys.couple, c));
    s.on('status:updated', upsertStatus);
    s.on('chat:message', (m: MessageDto) => {
      const incoming = m.senderId !== myId;
      if (incoming && !m.readAt && !hasMessage(m)) bumpUnread(1);
      upsertMessage(m);
      if (incoming) useLive.setState({ partnerTyping: false });
    });
    s.on('chat:updated', (m: MessageDto) => {
      applyUpdated(m);
      // Партнёр удалил сообщение, которое я ещё не прочитал.
      if (m.deletedAt && m.senderId !== myId && !m.readAt) void refreshUnread();
    });
    s.on('chat:typing', ({ typing }) => {
      clearTimeout(typingTimer);
      useLive.setState({ partnerTyping: typing });
      if (typing) typingTimer = setTimeout(() => useLive.setState({ partnerTyping: false }), 6000);
    });
    s.on('chat:read', ({ userId, upTo }) => {
      applyRead(userId, upTo);
      // Я прочитал (на этом или другом устройстве): сервер пересчитает остаток.
      if (userId === myId) void refreshUnread();
    });
    s.on('watch:state', applyWatchState);
    s.on('watch:reaction', (r) => emitReaction(r));
    s.on('watch:chat', receiveWatchChat);
    s.on('call:state', applyCall);
    s.on('game:state', upsertGame);
    s.on('game:removed', ({ id }) => removeGame(id));
    s.on('game:hearts', setHearts);
    s.on('game:ink', emitInk);
    s.on('presence:update', ({ online }) => useLive.setState({ partnerOnline: online }));

    return () => {
      clearTimeout(typingTimer);
      s.removeAllListeners();
      s.disconnect();
      if (socket === s) socket = null;
      useLive.setState({ connected: false, partnerOnline: false, partnerTyping: false });
    };
  }, [token, myId]);
}
