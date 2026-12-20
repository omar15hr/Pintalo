import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_TURN_DURATION,
  MAX_CREATE_RETRIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NICKNAME_MAX_LENGTH,
  PRESENCE_SYNC_TIMEOUT_MS,
} from '../lib/constants';
import { createId } from '../lib/id';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../lib/roomCode';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  GameBroadcastEvent,
  Player,
  PresencePayload,
  RoomBroadcastEvent,
  RoomErrorCode,
  RoomState,
  RoomStatus,
  TurnDuration,
} from '../types/room';

const BROADCAST_EVENT = 'room_event';
const GAME_BROADCAST_EVENT = 'game_event';

function shuffleIds(ids: string[]): string[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function extractPresenceEntries(channel: RealtimeChannel): PresencePayload[] {
  const rawState = channel.presenceState<PresencePayload>();
  const byId = new Map<string, PresencePayload>();

  for (const presences of Object.values(rawState)) {
    for (const entry of presences) {
      if (entry && typeof entry.id === 'string' && typeof entry.nickname === 'string') {
        byId.set(entry.id, {
          id: entry.id,
          nickname: entry.nickname,
          joinedAt: typeof entry.joinedAt === 'number' ? entry.joinedAt : Date.now(),
          roomStatus: entry.roomStatus === 'playing' ? 'playing' : 'lobby',
          turnDuration:
            entry.turnDuration === 60 || entry.turnDuration === 75 || entry.turnDuration === 90
              ? entry.turnDuration
              : undefined,
        });
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    a.joinedAt !== b.joinedAt ? a.joinedAt - b.joinedAt : a.id.localeCompare(b.id),
  );
}

function toPlayers(entries: PresencePayload[]): Player[] {
  return entries.map(({ id, nickname, joinedAt }) => ({ id, nickname, joinedAt }));
}

function sanitizeNickname(raw: string): string {
  return raw.trim().slice(0, NICKNAME_MAX_LENGTH);
}

interface SubscribeResult {
  channel: RealtimeChannel;
  initialEntries: PresencePayload[];
}

function subscribeAndWaitForSync(
  client: SupabaseClient,
  code: string,
  playerId: string,
  onSync: (channel: RealtimeChannel) => void,
  onBroadcast: (event: RoomBroadcastEvent) => void,
  onGameBroadcast: (event: GameBroadcastEvent) => void,
): Promise<SubscribeResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let isSubscribed = false;
    let syncReceived = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const channel = client.channel(`room:${code}`, {
      config: {
        broadcast: { self: true },
        presence: { key: playerId },
      },
    });

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      if (timeoutId) clearTimeout(timeoutId);
      resolve({
        channel,
        initialEntries: extractPresenceEntries(channel),
      });
    };

    const finishError = (codeError: RoomErrorCode) => {
      if (settled) return;
      settled = true;
      if (timeoutId) clearTimeout(timeoutId);
      void client.removeChannel(channel);
      reject(codeError);
    };

    channel.on('presence', { event: 'sync' }, () => {
      syncReceived = true;
      if (!settled && isSubscribed) {
        finishSuccess();
      } else if (settled) {
        onSync(channel);
      }
    });

    channel.on('broadcast', { event: BROADCAST_EVENT }, ({ payload }) => {
      if (payload && typeof payload === 'object' && 'type' in payload) {
        onBroadcast(payload as RoomBroadcastEvent);
      }
    });

    channel.on('broadcast', { event: GAME_BROADCAST_EVENT }, ({ payload }) => {
      if (payload && typeof payload === 'object' && 'type' in payload) {
        onGameBroadcast(payload as GameBroadcastEvent);
      }
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        isSubscribed = true;
        if (syncReceived) {
          finishSuccess();
          return;
        }
        timeoutId = setTimeout(() => {
          finishSuccess();
        }, PRESENCE_SYNC_TIMEOUT_MS);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        finishError('CONNECTION_ERROR');
      }
    });
  });
}

export interface UseRoomReturn extends RoomState {
  isHost: boolean;
  canStartGame: boolean;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (rawCode: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  setTurnDuration: (duration: TurnDuration) => Promise<void>;
  startGame: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  clearError: () => void;
}

export function useRoom(): UseRoomReturn {
  const playerIdRef = useRef<string>(createId());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const myPresenceRef = useRef<PresencePayload | null>(null);
  const statusRef = useRef<RoomStatus>('lobby');
  const gameListenersRef = useRef<Set<(event: GameBroadcastEvent) => void>>(new Set());

  const [state, setState] = useState<RoomState>(() => ({
    code: null,
    status: 'lobby',
    turnDuration: DEFAULT_TURN_DURATION,
    players: [],
    currentPlayerId: playerIdRef.current,
    hostId: null,
    isConnected: false,
    isJoining: false,
    error: isSupabaseConfigured ? null : 'MISSING_ENV',
    gameStartConfig: null,
  }));

  const cleanupChannel = useCallback(async () => {
    const active = channelRef.current;
    channelRef.current = null;
    myPresenceRef.current = null;
    statusRef.current = 'lobby';

    if (active && supabase) {
      try {
        await active.untrack();
      } catch {
        // Ignore untrack error when disconnecting
      }
      await supabase.removeChannel(active);
    }
  }, []);

  const handlePresenceSync = useCallback((channel: RealtimeChannel) => {
    if (channelRef.current !== channel) return;

    const entries = extractPresenceEntries(channel);
    const players = toPlayers(entries);
    const nextHostId = entries.length > 0 ? entries[0].id : null;

    setState((prev) => ({
      ...prev,
      players,
      hostId: nextHostId,
    }));

    // If this client just inherited the host role during an active game,
    // update its presence so late joiners see roomStatus === 'playing'.
    const myPresence = myPresenceRef.current;
    if (
      nextHostId === playerIdRef.current &&
      myPresence &&
      myPresence.roomStatus !== statusRef.current
    ) {
      const updated: PresencePayload = {
        ...myPresence,
        roomStatus: statusRef.current,
      };
      myPresenceRef.current = updated;
      void channel.track(updated);
    }
  }, []);

  const handleGameBroadcast = useCallback((event: GameBroadcastEvent) => {
    for (const listener of gameListenersRef.current) {
      listener(event);
    }
  }, []);

  const handleBroadcast = useCallback((event: RoomBroadcastEvent) => {
    if (event.type === 'game:start') {
      statusRef.current = 'playing';
      setState((prev) => ({
        ...prev,
        status: 'playing',
        turnDuration: event.turnDuration ?? prev.turnDuration,
        gameStartConfig: {
          turnOrder:
            event.turnOrder && event.turnOrder.length > 0
              ? event.turnOrder
              : prev.players.map((p) => p.id),
          totalRounds: event.totalRounds ?? DEFAULT_TOTAL_ROUNDS,
          startedAt: event.startedAt,
        },
      }));
    } else if (event.type === 'game:return_to_lobby') {
      statusRef.current = 'lobby';
      setState((prev) => ({ ...prev, status: 'lobby', gameStartConfig: null }));
    } else if (event.type === 'room:settings') {
      setState((prev) => ({ ...prev, turnDuration: event.turnDuration }));
    }
  }, []);

  const createRoom = useCallback(
    async (rawNickname: string): Promise<boolean> => {
      if (!supabase) {
        setState((prev) => ({ ...prev, error: 'MISSING_ENV' }));
        return false;
      }

      const nickname = sanitizeNickname(rawNickname);
      if (!nickname) return false;

      await cleanupChannel();
      setState((prev) => ({ ...prev, isJoining: true, error: null }));

      for (let attempt = 0; attempt < MAX_CREATE_RETRIES; attempt++) {
        const code = generateRoomCode();

        try {
          const { channel, initialEntries } = await subscribeAndWaitForSync(
            supabase,
            code,
            playerIdRef.current,
            handlePresenceSync,
            handleBroadcast,
            handleGameBroadcast,
          );

          if (initialEntries.length > 0) {
            await supabase.removeChannel(channel);
            continue;
          }

          const presence: PresencePayload = {
            id: playerIdRef.current,
            nickname,
            joinedAt: Date.now(),
            roomStatus: 'lobby',
            turnDuration: DEFAULT_TURN_DURATION,
          };

          channelRef.current = channel;
          myPresenceRef.current = presence;
          statusRef.current = 'lobby';

          await channel.track(presence);

          const entries = extractPresenceEntries(channel);
          const players =
            entries.length > 0
              ? toPlayers(entries)
              : [{ id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt }];

          setState({
            code,
            status: 'lobby',
            turnDuration: DEFAULT_TURN_DURATION,
            players,
            currentPlayerId: playerIdRef.current,
            hostId: entries.length > 0 ? entries[0].id : presence.id,
            isConnected: true,
            isJoining: false,
            error: null,
            gameStartConfig: null,
          });

          return true;
        } catch (err) {
          const errorCode: RoomErrorCode =
            typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR';
          setState((prev) => ({ ...prev, isJoining: false, error: errorCode }));
          return false;
        }
      }

      setState((prev) => ({ ...prev, isJoining: false, error: 'CONNECTION_ERROR' }));
      return false;
    },
    [cleanupChannel, handleBroadcast, handleGameBroadcast, handlePresenceSync],
  );

  const joinRoom = useCallback(
    async (rawCode: string, rawNickname: string): Promise<boolean> => {
      if (!supabase) {
        setState((prev) => ({ ...prev, error: 'MISSING_ENV' }));
        return false;
      }

      const nickname = sanitizeNickname(rawNickname);
      const code = normalizeRoomCode(rawCode);
      if (!nickname) return false;

      if (!isValidRoomCode(code)) {
        setState((prev) => ({ ...prev, error: 'ROOM_NOT_FOUND' }));
        return false;
      }

      await cleanupChannel();
      setState((prev) => ({ ...prev, isJoining: true, error: null }));

      try {
        const { channel, initialEntries } = await subscribeAndWaitForSync(
          supabase,
          code,
          playerIdRef.current,
          handlePresenceSync,
          handleBroadcast,
          handleGameBroadcast,
        );

        if (initialEntries.length === 0) {
          await supabase.removeChannel(channel);
          setState((prev) => ({ ...prev, isJoining: false, error: 'ROOM_NOT_FOUND' }));
          return false;
        }

        if (initialEntries.length >= MAX_PLAYERS) {
          await supabase.removeChannel(channel);
          setState((prev) => ({ ...prev, isJoining: false, error: 'ROOM_FULL' }));
          return false;
        }

        const isPlaying =
          initialEntries[0].roomStatus === 'playing' ||
          initialEntries.some((entry) => entry.roomStatus === 'playing');

        if (isPlaying) {
          await supabase.removeChannel(channel);
          setState((prev) => ({ ...prev, isJoining: false, error: 'GAME_ALREADY_STARTED' }));
          return false;
        }

        const presence: PresencePayload = {
          id: playerIdRef.current,
          nickname,
          joinedAt: Date.now(),
          roomStatus: 'lobby',
        };

        channelRef.current = channel;
        myPresenceRef.current = presence;
        statusRef.current = 'lobby';

        await channel.track(presence);

        const entries = extractPresenceEntries(channel);
        const players =
          entries.length > 0
            ? toPlayers(entries)
            : [
                ...toPlayers(initialEntries),
                { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
              ];

        setState({
          code,
          status: 'lobby',
          turnDuration: initialEntries[0]?.turnDuration ?? DEFAULT_TURN_DURATION,
          players,
          currentPlayerId: playerIdRef.current,
          hostId: entries.length > 0 ? entries[0].id : initialEntries[0].id,
          isConnected: true,
          isJoining: false,
          error: null,
          gameStartConfig: null,
        });

        return true;
      } catch (err) {
        const errorCode: RoomErrorCode =
          typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR';
        setState((prev) => ({ ...prev, isJoining: false, error: errorCode }));
        return false;
      }
    },
    [cleanupChannel, handleBroadcast, handleGameBroadcast, handlePresenceSync],
  );

  const leaveRoom = useCallback(async () => {
    await cleanupChannel();
    setState({
      code: null,
      status: 'lobby',
      turnDuration: DEFAULT_TURN_DURATION,
      players: [],
      currentPlayerId: playerIdRef.current,
      hostId: null,
      isConnected: false,
      isJoining: false,
      error: isSupabaseConfigured ? null : 'MISSING_ENV',
      gameStartConfig: null,
    });
  }, [cleanupChannel]);

  const setTurnDuration = useCallback(
    async (duration: TurnDuration) => {
      const channel = channelRef.current;
      const myPresence = myPresenceRef.current;

      if (!channel || !myPresence || state.hostId !== playerIdRef.current) {
        return;
      }

      const updatedPresence: PresencePayload = {
        ...myPresence,
        turnDuration: duration,
      };
      myPresenceRef.current = updatedPresence;
      setState((prev) => ({ ...prev, turnDuration: duration }));

      await channel.track(updatedPresence);

      const event: RoomBroadcastEvent = {
        type: 'room:settings',
        turnDuration: duration,
        updatedBy: playerIdRef.current,
      };

      await channel.send({
        type: 'broadcast',
        event: BROADCAST_EVENT,
        payload: event,
      });
    },
    [state.hostId],
  );

  const startGame = useCallback(async () => {
    const channel = channelRef.current;
    const myPresence = myPresenceRef.current;

    if (
      !channel ||
      !myPresence ||
      state.hostId !== playerIdRef.current ||
      state.players.length < MIN_PLAYERS
    ) {
      return;
    }

    const updatedPresence: PresencePayload = {
      ...myPresence,
      roomStatus: 'playing',
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'playing';

    await channel.track(updatedPresence);

    const turnOrder = shuffleIds(state.players.map((p) => p.id));

    const event: RoomBroadcastEvent = {
      type: 'game:start',
      startedBy: playerIdRef.current,
      startedAt: Date.now(),
      turnDuration: state.turnDuration,
      turnOrder,
      totalRounds: DEFAULT_TOTAL_ROUNDS,
    };

    await channel.send({
      type: 'broadcast',
      event: BROADCAST_EVENT,
      payload: event,
    });
  }, [state.hostId, state.players, state.turnDuration]);

  const returnToLobby = useCallback(async () => {
    const channel = channelRef.current;
    const myPresence = myPresenceRef.current;

    if (!channel || !myPresence || state.hostId !== playerIdRef.current) {
      return;
    }

    const updatedPresence: PresencePayload = {
      ...myPresence,
      roomStatus: 'lobby',
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'lobby';

    await channel.track(updatedPresence);

    const event: RoomBroadcastEvent = {
      type: 'game:return_to_lobby',
      triggeredBy: playerIdRef.current,
    };

    await channel.send({
      type: 'broadcast',
      event: BROADCAST_EVENT,
      payload: event,
    });
  }, [state.hostId]);

  const sendGameEvent = useCallback((event: GameBroadcastEvent) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: 'broadcast',
      event: GAME_BROADCAST_EVENT,
      payload: event,
    });
  }, []);

  const subscribeGameEvents = useCallback(
    (listener: (event: GameBroadcastEvent) => void) => {
      gameListenersRef.current.add(listener);
      return () => {
        gameListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }));
  }, []);

  useEffect(() => {
    return () => {
      void cleanupChannel();
    };
  }, [cleanupChannel]);

  const isHost = state.hostId !== null && state.hostId === state.currentPlayerId;
  const canStartGame = isHost && state.players.length >= MIN_PLAYERS;

  return {
    ...state,
    isHost,
    canStartGame,
    createRoom,
    joinRoom,
    leaveRoom,
    setTurnDuration,
    startGame,
    returnToLobby,
    sendGameEvent,
    subscribeGameEvents,
    clearError,
  };
}
