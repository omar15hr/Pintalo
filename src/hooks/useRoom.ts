import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_TURN_DURATION,
  DRAWS_PER_PLAYER,
  MAX_CREATE_RETRIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NICKNAME_MAX_LENGTH,
  PRESENCE_SYNC_TIMEOUT_MS,
  REJOIN_TIMEOUT_MS,
} from '../lib/constants';
import { normalizeDrawsPerPlayer, normalizeTurnOrder } from '../lib/rounds';
import { createId } from '../lib/id';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../lib/roomCode';
import {
  answerTabProbes,
  clearSession,
  isPlayerIdUsedByAnotherTab,
  loadSession,
  saveSession,
} from '../lib/session';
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
/** How long to wait for another tab to claim our id (duplicated tab check). */
const TAB_PROBE_TIMEOUT_MS = 300;
/** Re-send `room:rejoin_request` this often until the host answers or REJOIN_TIMEOUT_MS. */
const REJOIN_REQUEST_RETRY_MS = 1000;

type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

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

function initialRoomState(playerId: string): RoomState {
  return {
    code: null,
    status: 'lobby',
    turnDuration: DEFAULT_TURN_DURATION,
    players: [],
    currentPlayerId: playerId,
    hostId: null,
    isConnected: false,
    isJoining: false,
    error: isSupabaseConfigured ? null : 'MISSING_ENV',
    gameStartConfig: null,
    isRejoining: false,
  };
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
  /** Status changes after the first subscription (automatic rejoin, errors, close). */
  onLaterStatus: (channel: RealtimeChannel, status: ChannelStatus) => void,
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
      if (settled) {
        // supabase-js rejoins the channel on its own after a socket drop and calls
        // this callback again, but it does not re-send our Presence `track`.
        onLaterStatus(channel, status as ChannelStatus);
        return;
      }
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
  /** Goes back to the room of the saved session (lobby or game in progress). */
  rejoinRoom: () => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  setTurnDuration: (duration: TurnDuration) => Promise<void>;
  startGame: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  clearError: () => void;
  /** Called by GameFlow once it has started asking for `game:state`. */
  clearRejoining: () => void;
}

export function useRoom(): UseRoomReturn {
  // Reuse the id of the saved session (same tab, after a reload)
  const [initialPlayerId] = useState<string>(() => loadSession()?.playerId ?? createId());
  const playerIdRef = useRef<string>(initialPlayerId);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const myPresenceRef = useRef<PresencePayload | null>(null);
  const statusRef = useRef<RoomStatus>('lobby');
  const gameListenersRef = useRef<Set<(event: GameBroadcastEvent) => void>>(new Set());
  /** Pending `rejoinRoom` waiting for the host's `room:rejoin_accept` / `_reject`. */
  const rejoinWaiterRef = useRef<((event: RoomBroadcastEvent) => void) | null>(null);
  const rejoinInFlightRef = useRef(false);
  const rejoinRoomRef = useRef<() => Promise<boolean>>(async () => false);

  const [state, setState] = useState<RoomState>(() => initialRoomState(initialPlayerId));
  const stateRef = useRef<RoomState>(state);
  stateRef.current = state;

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

  const sendRoomEvent = useCallback((channel: RealtimeChannel, event: RoomBroadcastEvent) => {
    return channel.send({
      type: 'broadcast',
      event: BROADCAST_EVENT,
      payload: event,
    });
  }, []);

  /** Host only: let a player of the current game back in, or turn them away. */
  const handleRejoinRequest = useCallback(
    (playerId: string) => {
      const channel = channelRef.current;
      const current = stateRef.current;
      if (!channel || playerId === playerIdRef.current) return;
      if (current.hostId !== playerIdRef.current) return;
      // In the lobby there is no game to go back to: the requester times out
      if (statusRef.current !== 'playing' || !current.gameStartConfig) return;

      const event: RoomBroadcastEvent = current.gameStartConfig.turnOrder.includes(playerId)
        ? {
            type: 'room:rejoin_accept',
            targetId: playerId,
            turnDuration: current.turnDuration,
            gameStartConfig: current.gameStartConfig,
          }
        : { type: 'room:rejoin_reject', targetId: playerId };
      void sendRoomEvent(channel, event);
    },
    [sendRoomEvent],
  );

  const handleBroadcast = useCallback((event: RoomBroadcastEvent) => {
    if (event.type === 'room:rejoin_request') {
      handleRejoinRequest(event.playerId);
      return;
    }
    if (event.type === 'room:rejoin_accept' || event.type === 'room:rejoin_reject') {
      if (event.targetId === playerIdRef.current) rejoinWaiterRef.current?.(event);
      return;
    }
    if (event.type === 'game:start') {
      statusRef.current = 'playing';
      setState((prev) => ({
        ...prev,
        status: 'playing',
        turnDuration: event.turnDuration ?? prev.turnDuration,
        gameStartConfig: {
          turnOrder: normalizeTurnOrder(
            event.turnOrder,
            prev.players.map((p) => p.id),
          ),
          totalRounds: normalizeDrawsPerPlayer(event.totalRounds),
          startedAt: event.startedAt,
        },
      }));
    } else if (event.type === 'game:return_to_lobby') {
      statusRef.current = 'lobby';
      setState((prev) => ({ ...prev, status: 'lobby', gameStartConfig: null, isRejoining: false }));
      // A player who came back mid-game tracked `roomStatus: 'playing'`: reset it so
      // the lobby accepts new players again.
      const channel = channelRef.current;
      const myPresence = myPresenceRef.current;
      if (channel && myPresence && myPresence.roomStatus === 'playing') {
        const updated: PresencePayload = { ...myPresence, roomStatus: 'lobby' };
        myPresenceRef.current = updated;
        void channel.track(updated);
      }
    } else if (event.type === 'room:settings') {
      setState((prev) => ({ ...prev, turnDuration: event.turnDuration }));
    }
  }, [handleRejoinRequest]);

  /** Tracks our presence again (it is lost whenever the server drops our socket). */
  const retrackSelf = useCallback((channel: RealtimeChannel) => {
    const myPresence = myPresenceRef.current;
    if (!myPresence || channelRef.current !== channel) return;
    // New `joinedAt`: a returning player never takes the host role back
    const updated: PresencePayload = {
      ...myPresence,
      joinedAt: Date.now(),
      roomStatus: statusRef.current,
    };
    myPresenceRef.current = updated;
    void channel.track(updated);
    if (statusRef.current === 'playing') {
      setState((prev) => ({ ...prev, isRejoining: true }));
    }
  }, []);

  const handleLaterStatus = useCallback(
    (channel: RealtimeChannel, status: ChannelStatus) => {
      if (channelRef.current !== channel) return;
      if (status === 'SUBSCRIBED') {
        // Automatic rejoin after a socket drop: the server forgot our presence
        retrackSelf(channel);
      } else if (status === 'CLOSED') {
        // Closed without us asking for it: start over with the same id
        void rejoinRoomRef.current();
      }
      // CHANNEL_ERROR / TIMED_OUT: supabase-js keeps retrying and reports SUBSCRIBED
    },
    [retrackSelf],
  );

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
            handleLaterStatus,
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
            isRejoining: false,
          });
          saveSession({ code, playerId: playerIdRef.current, nickname });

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
    [cleanupChannel, handleBroadcast, handleGameBroadcast, handlePresenceSync, handleLaterStatus],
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
          handleLaterStatus,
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
          isRejoining: false,
        });
        saveSession({ code, playerId: playerIdRef.current, nickname });

        return true;
      } catch (err) {
        const errorCode: RoomErrorCode =
          typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR';
        setState((prev) => ({ ...prev, isJoining: false, error: errorCode }));
        return false;
      }
    },
    [cleanupChannel, handleBroadcast, handleGameBroadcast, handlePresenceSync, handleLaterStatus],
  );

  const rejoinRoom = useCallback(async (): Promise<boolean> => {
    const session = loadSession();
    if (!session || rejoinInFlightRef.current) return false;
    if (!supabase) {
      setState((prev) => ({ ...prev, error: 'MISSING_ENV' }));
      return false;
    }
    const client = supabase;
    rejoinInFlightRef.current = true;

    const fail = (error: RoomErrorCode, forgetSession: boolean) => {
      if (forgetSession) clearSession();
      setState({ ...initialRoomState(playerIdRef.current), error });
      return false;
    };

    try {
      playerIdRef.current = session.playerId;
      await cleanupChannel();
      setState((prev) => ({ ...prev, isJoining: true, error: null }));

      let subscribed: SubscribeResult;
      try {
        subscribed = await subscribeAndWaitForSync(
          client,
          session.code,
          playerIdRef.current,
          handlePresenceSync,
          handleBroadcast,
          handleGameBroadcast,
          handleLaterStatus,
        );
      } catch (err) {
        return fail(typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR', false);
      }
      const { channel, initialEntries: entries } = subscribed;

      // Our id is already in the room: either the old connection of this same tab has
      // not left yet (reload, it takes a moment), or this tab is a duplicate that copied
      // the session. Only a duplicate has a live tab answering for the same id.
      if (entries.some((entry) => entry.id === playerIdRef.current)) {
        const usedByAnotherTab = await isPlayerIdUsedByAnotherTab(
          playerIdRef.current,
          TAB_PROBE_TIMEOUT_MS,
        );
        if (usedByAnotherTab) {
          await client.removeChannel(channel);
          clearSession();
          playerIdRef.current = createId();
          setState((prev) => ({ ...prev, currentPlayerId: playerIdRef.current }));
          rejoinInFlightRef.current = false;
          return await joinRoom(session.code, session.nickname);
        }
      }

      if (entries.length === 0) {
        await client.removeChannel(channel);
        return fail('ROOM_NOT_FOUND', true);
      }

      if (!entries.some((entry) => entry.roomStatus === 'playing')) {
        // The room is in the lobby: come back like any other player
        await client.removeChannel(channel);
        rejoinInFlightRef.current = false;
        return await joinRoom(session.code, session.nickname);
      }

      // Game in progress: only the host can let us back in
      // The request is re-sent within the window: if the host itself just reloaded,
      // the next host only answers once it has seen the old one leave.
      const response = await new Promise<RoomBroadcastEvent | null>((resolve) => {
        const request = () =>
          void sendRoomEvent(channel, {
            type: 'room:rejoin_request',
            playerId: playerIdRef.current,
          });
        const retry = setInterval(request, REJOIN_REQUEST_RETRY_MS);
        const timer = setTimeout(() => {
          clearInterval(retry);
          rejoinWaiterRef.current = null;
          resolve(null);
        }, REJOIN_TIMEOUT_MS);
        rejoinWaiterRef.current = (event) => {
          clearInterval(retry);
          clearTimeout(timer);
          rejoinWaiterRef.current = null;
          resolve(event);
        };
        request();
      });

      if (!response || response.type !== 'room:rejoin_accept') {
        await client.removeChannel(channel);
        return fail(response ? 'GAME_ALREADY_STARTED' : 'REJOIN_FAILED', true);
      }

      const presence: PresencePayload = {
        id: playerIdRef.current,
        nickname: session.nickname,
        joinedAt: Date.now(),
        roomStatus: 'playing',
      };

      channelRef.current = channel;
      myPresenceRef.current = presence;
      statusRef.current = 'playing';

      await channel.track(presence);

      const tracked = extractPresenceEntries(channel);
      const players = tracked.some((entry) => entry.id === presence.id)
        ? toPlayers(tracked)
        : [
            ...toPlayers(tracked),
            { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
          ];

      setState({
        code: session.code,
        status: 'playing',
        turnDuration: response.turnDuration,
        players,
        currentPlayerId: playerIdRef.current,
        hostId: players[0]?.id ?? null,
        isConnected: true,
        isJoining: false,
        error: null,
        gameStartConfig: response.gameStartConfig,
        isRejoining: true,
      });
      saveSession(session);

      return true;
    } finally {
      rejoinInFlightRef.current = false;
    }
  }, [
    cleanupChannel,
    joinRoom,
    sendRoomEvent,
    handleBroadcast,
    handleGameBroadcast,
    handlePresenceSync,
    handleLaterStatus,
  ]);
  rejoinRoomRef.current = rejoinRoom;

  const leaveRoom = useCallback(async () => {
    clearSession();
    await cleanupChannel();
    setState(initialRoomState(playerIdRef.current));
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

    const latestPlayers = stateRef.current.players;
    const uniquePlayerIds = Array.from(new Set(latestPlayers.map((p) => p.id)));
    const turnOrder = shuffleIds(uniquePlayerIds);
    const previousStartedAt = stateRef.current.gameStartConfig?.startedAt ?? 0;

    const event: RoomBroadcastEvent = {
      type: 'game:start',
      startedBy: playerIdRef.current,
      startedAt: Math.max(Date.now(), previousStartedAt + 1),
      turnDuration: stateRef.current.turnDuration,
      turnOrder,
      totalRounds: DRAWS_PER_PLAYER,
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

  const clearRejoining = useCallback(() => {
    setState((prev) => (prev.isRejoining ? { ...prev, isRejoining: false } : prev));
  }, []);

  // Tell a duplicated tab that this id is taken
  useEffect(
    () =>
      answerTabProbes(
        () => playerIdRef.current,
        () => channelRef.current !== null,
      ),
    [],
  );

  // Leaving or reloading the page: leave Presence now instead of when the server
  // notices the dead socket (~2 s), so the next host and a reload don't wait for it.
  useEffect(() => {
    const onPageHide = () => {
      void channelRef.current?.untrack();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  // Back to the foreground or back online: make sure we are still in the room.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const channel = channelRef.current;
      if (!channel || !myPresenceRef.current) return;
      if (channel.state === 'closed') {
        void rejoinRoomRef.current();
        return;
      }
      // While supabase-js is rejoining on its own, the SUBSCRIBED callback re-tracks us
      if (channel.state !== 'joined') return;
      const present = extractPresenceEntries(channel).some(
        (entry) => entry.id === playerIdRef.current,
      );
      if (!present) retrackSelf(channel);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, [retrackSelf]);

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
    rejoinRoom,
    leaveRoom,
    setTurnDuration,
    startGame,
    returnToLobby,
    sendGameEvent,
    subscribeGameEvents,
    clearError,
    clearRejoining,
  };
}
