import { useCallback, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/realtime-js';
import {
  DEFAULT_GAME_MODE,
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_WORD_CATEGORY,
  MAX_CREATE_RETRIES,
  MAX_PLAYERS,
  REJOIN_TIMEOUT_MS,
} from '../../lib/constants';
import { createId } from '../../lib/id';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../../lib/roomCode';
import { isTotalRounds, normalizeTotalRounds, normalizeTurnOrder } from '../../lib/rounds';
import {
  clearSession,
  isPlayerIdUsedByAnotherTab,
  loadSession,
  saveSession,
} from '../../lib/session';
import { supabase } from '../../lib/supabase';
import {
  assignRandomTeams,
  canUseTeamMode,
  isGameMode,
  normalizeGameMode,
} from '../../lib/teams';
import type {
  GameBroadcastEvent,
  GameMode,
  GameStartConfig,
  PresencePayload,
  RejoinMode,
  RoomBroadcastEvent,
  RoomErrorCode,
  RoomState,
  RoomStatus,
  TotalRounds,
} from '../../types/room';
import {
  BROADCAST_EVENT,
  GAME_BROADCAST_EVENT,
  REJOIN_REQUEST_RETRY_MS,
  TAB_PROBE_TIMEOUT_MS,
  canStartRoomGame,
  extractPresenceEntries,
  initialRoomState,
  resolveRejoinMode,
  sanitizeNickname,
  shouldRevertLobbyTeamMode,
  shuffleIds,
  subscribeAndWaitForSync,
  toPlayers,
  type ChannelStatus,
  type SubscribeResult,
} from './roomChannel';
import { useRoomLifecycle } from './useRoomLifecycle';

export interface UseRoomReturn extends RoomState {
  isHost: boolean;
  canStartGame: boolean;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (rawCode: string, nickname: string) => Promise<boolean>;
  /** Goes back to the room of the saved session (lobby or game in progress). */
  rejoinRoom: () => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  setTotalRounds: (rounds: TotalRounds) => Promise<void>;
  setGameMode: (mode: GameMode) => Promise<void>;
  startGame: () => Promise<void>;
  returnToLobby: () => Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  clearError: () => void;
  /** Called by GameFlow once it has started asking for `game:state`. */
  clearRejoining: () => void;
  /** Reintenta restaurar presencia o canal desde RejoiningScreen cuando falla la sincronización. */
  retryConnection: () => Promise<void>;
}

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function useRoom(): UseRoomReturn {
  // Reuse the id of the saved session (same tab, after a reload)
  const [initialPlayerId] = useState<string>(() => loadSession()?.playerId ?? createId());
  const playerIdRef = useRef<string>(initialPlayerId);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const myPresenceRef = useRef<PresencePayload | null>(null);
  const statusRef = useRef<RoomStatus>('lobby');
  const gameListenersRef = useRef<Set<(event: GameBroadcastEvent) => void>>(new Set());
  /** Pending mid-game entry waiting for the host's `room:rejoin_accept` / `_reject`. */
  const rejoinWaiterRef = useRef<((event: RoomBroadcastEvent) => void) | null>(null);
  const cancelRejoinWaiterRef = useRef<(() => void) | null>(null);
  /** Host only: players accepted via `room:rejoin_accept` who have not tracked Presence yet. */
  const pendingRejoinAcceptsRef = useRef<Map<string, number>>(new Map());
  const rejoinInFlightRef = useRef(false);
  const rejoinRoomRef = useRef<() => Promise<boolean>>(async () => false);
  const channelErrorRef = useRef(false);
  const isOfflineRef = useRef(isNavigatorOffline());

  const [state, setState] = useState<RoomState>(() => initialRoomState(initialPlayerId));
  const stateRef = useRef<RoomState>(state);
  stateRef.current = state;

  const syncConnectionLost = useCallback(() => {
    const inRoom = channelRef.current !== null || stateRef.current.isConnected;
    const lost = inRoom && (isOfflineRef.current || channelErrorRef.current);
    setState((prev) =>
      prev.isConnectionLost === lost ? prev : { ...prev, isConnectionLost: lost },
    );
  }, []);

  const cleanupChannel = useCallback(async () => {
    cancelRejoinWaiterRef.current?.();
    const active = channelRef.current;
    channelRef.current = null;
    myPresenceRef.current = null;
    statusRef.current = 'lobby';
    channelErrorRef.current = false;
    isOfflineRef.current = isNavigatorOffline();
    pendingRejoinAcceptsRef.current.clear();

    if (active && supabase) {
      try {
        await active.untrack();
      } catch {
        // Ignore untrack error when disconnecting
      }
      await supabase.removeChannel(active);
    }
  }, []);

  const sendRoomEvent = useCallback((channel: RealtimeChannel, event: RoomBroadcastEvent) => {
    return channel.send({
      type: 'broadcast',
      event: BROADCAST_EVENT,
      payload: event,
    });
  }, []);

  const handlePresenceSync = useCallback(
    (channel: RealtimeChannel) => {
      if (channelRef.current !== channel) return;

      const entries = extractPresenceEntries(channel);
      for (const entry of entries) {
        pendingRejoinAcceptsRef.current.delete(entry.id);
      }
      const players = toPlayers(entries);
      const nextHostId = entries.length > 0 ? entries[0].id : null;
      const isLobbyGuest =
        statusRef.current === 'lobby' &&
        nextHostId !== null &&
        nextHostId !== playerIdRef.current;
      const hostEntry = entries[0];
      const syncedTotalRounds: TotalRounds =
        isLobbyGuest && isTotalRounds(hostEntry?.totalRounds)
          ? hostEntry.totalRounds
          : stateRef.current.totalRounds;
      const baseGameMode: GameMode =
        isLobbyGuest && isGameMode(hostEntry?.gameMode)
          ? hostEntry.gameMode
          : stateRef.current.gameMode;
      const shouldRevert = shouldRevertLobbyTeamMode(
        statusRef.current,
        baseGameMode,
        players.length,
      );
      const nextGameMode: GameMode = shouldRevert ? 'classic' : baseGameMode;

      stateRef.current = {
        ...stateRef.current,
        players,
        hostId: nextHostId,
        totalRounds: syncedTotalRounds,
        gameMode: nextGameMode,
      };
      setState((prev) => {
        const prevBaseMode =
          isLobbyGuest && isGameMode(hostEntry?.gameMode) ? hostEntry.gameMode : prev.gameMode;
        const revert = shouldRevertLobbyTeamMode(statusRef.current, prevBaseMode, players.length);
        return {
          ...prev,
          players,
          hostId: nextHostId,
          totalRounds:
            isLobbyGuest && isTotalRounds(hostEntry?.totalRounds)
              ? hostEntry.totalRounds
              : prev.totalRounds,
          gameMode: revert ? 'classic' : prevBaseMode,
        };
      });

      // Keep host presence aligned with room status and lobby settings so newcomers see them.
      const myPresence = myPresenceRef.current;
      const current = stateRef.current;
      if (
        nextHostId === playerIdRef.current &&
        myPresence &&
        (myPresence.roomStatus !== statusRef.current ||
          myPresence.totalRounds !== current.totalRounds ||
          myPresence.gameMode !== nextGameMode)
      ) {
        const updated: PresencePayload = {
          ...myPresence,
          roomStatus: statusRef.current,
          totalRounds: current.totalRounds,
          gameMode: nextGameMode,
        };
        myPresenceRef.current = updated;
        void channel.track(updated);
      }

      if (shouldRevert && nextHostId === playerIdRef.current) {
        void sendRoomEvent(channel, {
          type: 'room:settings',
          totalRounds: current.totalRounds,
          gameMode: 'classic',
          updatedBy: playerIdRef.current,
        });
      }
    },
    [sendRoomEvent],
  );

  const handleGameBroadcast = useCallback((event: GameBroadcastEvent) => {
    for (const listener of gameListenersRef.current) {
      listener(event);
    }
  }, []);

  /** Sends `room:rejoin_request` with retries until the host answers or `REJOIN_TIMEOUT_MS`. */
  const requestRoomRejoin = useCallback(
    (channel: RealtimeChannel, playerId: string): Promise<RoomBroadcastEvent | null> => {
      cancelRejoinWaiterRef.current?.();
      return new Promise<RoomBroadcastEvent | null>((resolve) => {
        let settled = false;
        const request = () =>
          void sendRoomEvent(channel, {
            type: 'room:rejoin_request',
            playerId,
          });
        const finish = (result: RoomBroadcastEvent | null) => {
          if (settled) return;
          settled = true;
          clearInterval(retry);
          clearTimeout(timer);
          rejoinWaiterRef.current = null;
          cancelRejoinWaiterRef.current = null;
          resolve(result);
        };
        const retry = setInterval(request, REJOIN_REQUEST_RETRY_MS);
        const timer = setTimeout(() => finish(null), REJOIN_TIMEOUT_MS);
        rejoinWaiterRef.current = (event) => finish(event);
        cancelRejoinWaiterRef.current = () => finish(null);
        request();
      });
    },
    [sendRoomEvent],
  );

  /** Shared completion path for joining or rejoining a game already in progress. */
  const completePlayingRoomEntry = useCallback(
    async (params: {
      channel: RealtimeChannel;
      code: string;
      nickname: string;
      gameStartConfig: GameStartConfig;
      rejoinMode: RejoinMode;
    }) => {
      const { channel, code, nickname, gameStartConfig, rejoinMode } = params;
      const presence: PresencePayload = {
        id: playerIdRef.current,
        nickname,
        joinedAt: Date.now(),
        roomStatus: 'playing',
      };

      channelRef.current = channel;
      myPresenceRef.current = presence;
      statusRef.current = 'playing';
      channelErrorRef.current = false;
      isOfflineRef.current = isNavigatorOffline();

      try {
        await channel.track(presence);
      } catch (err) {
        await cleanupChannel();
        throw err;
      }

      const tracked = extractPresenceEntries(channel);
      const players = tracked.some((entry) => entry.id === presence.id)
        ? toPlayers(tracked)
        : [
            ...toPlayers(tracked),
            { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
          ];

      const nextGameMode = normalizeGameMode(gameStartConfig.gameMode);
      setState({
        code,
        status: 'playing',
        totalRounds: normalizeTotalRounds(gameStartConfig.totalRounds),
        gameMode: nextGameMode,
        players,
        currentPlayerId: playerIdRef.current,
        hostId: players[0]?.id ?? null,
        isConnected: true,
        isJoining: false,
        error: null,
        gameStartConfig: {
          ...gameStartConfig,
          gameMode: nextGameMode,
        },
        isRejoining: true,
        resyncNonce: 0,
        isAutoRejoining: false,
        rejoinMode,
        isConnectionLost: isOfflineRef.current,
      });
      saveSession({ code, playerId: playerIdRef.current, nickname });
    },
    [cleanupChannel],
  );

  /** Host only: accept any eligible player into a game in progress while under MAX_PLAYERS. */
  const handleRejoinRequest = useCallback(
    (playerId: string) => {
      const channel = channelRef.current;
      const current = stateRef.current;
      if (!channel || playerId === playerIdRef.current) return;
      if (current.hostId !== playerIdRef.current) return;
      if (statusRef.current !== 'playing' || !current.gameStartConfig) return;

      // En modo equipos solo se permite reconectar a jugadores que ya forman parte de un equipo
      if (
        current.gameStartConfig.gameMode === 'teams' &&
        !current.gameStartConfig.teams?.[playerId]
      ) {
        void sendRoomEvent(channel, {
          type: 'room:rejoin_reject',
          targetId: playerId,
          reason: 'GAME_ALREADY_STARTED',
        });
        return;
      }

      const now = Date.now();
      const pending = pendingRejoinAcceptsRef.current;
      for (const [id, acceptedAt] of pending.entries()) {
        if (now - acceptedAt >= REJOIN_TIMEOUT_MS) {
          pending.delete(id);
        }
      }

      const presentEntries = extractPresenceEntries(channel);
      const occupiedIds = new Set<string>(presentEntries.map((entry) => entry.id));
      for (const id of pending.keys()) {
        occupiedIds.add(id);
      }
      occupiedIds.delete(playerId);

      if (occupiedIds.size >= MAX_PLAYERS) {
        void sendRoomEvent(channel, {
          type: 'room:rejoin_reject',
          targetId: playerId,
          reason: 'ROOM_FULL',
        });
        return;
      }

      if (!presentEntries.some((entry) => entry.id === playerId)) {
        pending.set(playerId, now);
      }

      void sendRoomEvent(channel, {
        type: 'room:rejoin_accept',
        targetId: playerId,
        gameStartConfig: current.gameStartConfig,
      });
    },
    [sendRoomEvent],
  );

  const handleBroadcast = useCallback(
    (event: RoomBroadcastEvent) => {
      if (event.type === 'room:rejoin_request') {
        handleRejoinRequest(event.playerId);
        return;
      }
      if (event.type === 'room:rejoin_accept' || event.type === 'room:rejoin_reject') {
        if (event.targetId === playerIdRef.current) rejoinWaiterRef.current?.(event);
        return;
      }
      if (!channelRef.current) return;

      if (event.type === 'game:start') {
        statusRef.current = 'playing';
        pendingRejoinAcceptsRef.current.clear();
        setState((prev) => {
          const nextTotalRounds = normalizeTotalRounds(event.totalRounds ?? prev.totalRounds);
          const nextGameMode: GameMode =
            event.gameMode === 'teams' && event.teams ? 'teams' : 'classic';
          const nextState: RoomState = {
            ...prev,
            status: 'playing',
            totalRounds: nextTotalRounds,
            gameMode: nextGameMode,
            isRejoining: false,
            rejoinMode: 'rejoin',
            gameStartConfig: {
              turnOrder: normalizeTurnOrder(
                event.turnOrder,
                prev.players.map((p) => p.id),
              ),
              totalRounds: nextTotalRounds,
              startedAt: event.startedAt,
              gameMode: nextGameMode,
              ...(nextGameMode === 'teams'
                ? {
                    teams: event.teams,
                    initialWord: event.initialWord,
                  }
                : {}),
            },
          };
          stateRef.current = nextState;
          return nextState;
        });
      } else if (event.type === 'game:return_to_lobby') {
        statusRef.current = 'lobby';
        pendingRejoinAcceptsRef.current.clear();
        setState((prev) => {
          const nextState: RoomState = {
            ...prev,
            status: 'lobby',
            gameMode:
              prev.gameMode === 'teams' && !canUseTeamMode(prev.players.length)
                ? 'classic'
                : prev.gameMode,
            gameStartConfig: null,
            isRejoining: false,
            rejoinMode: 'rejoin',
          };
          stateRef.current = nextState;
          return nextState;
        });
        const channel = channelRef.current;
        const myPresence = myPresenceRef.current;
        if (channel && myPresence && myPresence.roomStatus === 'playing') {
          const updated: PresencePayload = { ...myPresence, roomStatus: 'lobby' };
          myPresenceRef.current = updated;
          void channel.track(updated);
        }
      } else if (event.type === 'room:settings') {
        if (statusRef.current !== 'lobby' || event.updatedBy === playerIdRef.current) return;
        setState((prev) => {
          const nextState: RoomState = {
            ...prev,
            totalRounds: isTotalRounds(event.totalRounds) ? event.totalRounds : prev.totalRounds,
            gameMode: isGameMode(event.gameMode) ? event.gameMode : prev.gameMode,
          };
          stateRef.current = nextState;
          return nextState;
        });
      }
    },
    [handleRejoinRequest],
  );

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
      setState((prev) => {
        const nextState: RoomState = {
          ...prev,
          resyncNonce: prev.resyncNonce + 1,
        };
        stateRef.current = nextState;
        return nextState;
      });
    }
  }, []);

  const handleLaterStatus = useCallback(
    (channel: RealtimeChannel, status: ChannelStatus) => {
      if (channelRef.current !== channel) return;
      if (status === 'SUBSCRIBED') {
        channelErrorRef.current = false;
        syncConnectionLost();
        retrackSelf(channel);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        channelErrorRef.current = true;
        syncConnectionLost();
      } else if (status === 'CLOSED') {
        channelErrorRef.current = true;
        syncConnectionLost();
        if (!isOfflineRef.current) {
          void rejoinRoomRef.current();
        }
      }
    },
    [retrackSelf, syncConnectionLost],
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
      setState((prev) => ({ ...prev, isJoining: true, isAutoRejoining: false, error: null }));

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
            totalRounds: DEFAULT_TOTAL_ROUNDS,
            gameMode: DEFAULT_GAME_MODE,
          };

          channelRef.current = channel;
          myPresenceRef.current = presence;
          statusRef.current = 'lobby';
          channelErrorRef.current = false;
          isOfflineRef.current = isNavigatorOffline();

          try {
            await channel.track(presence);
          } catch (err) {
            await cleanupChannel();
            throw err;
          }

          const entries = extractPresenceEntries(channel);
          const players = entries.some((entry) => entry.id === presence.id)
            ? toPlayers(entries)
            : [
                ...toPlayers(entries),
                { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
              ];

          const createdState: RoomState = {
            code,
            status: 'lobby',
            totalRounds: DEFAULT_TOTAL_ROUNDS,
            gameMode: DEFAULT_GAME_MODE,
            players,
            currentPlayerId: playerIdRef.current,
            hostId: entries.length > 0 ? entries[0].id : presence.id,
            isConnected: true,
            isJoining: false,
            error: null,
            gameStartConfig: null,
            isRejoining: false,
            resyncNonce: 0,
            isAutoRejoining: false,
            rejoinMode: 'rejoin',
            isConnectionLost: false,
          };
          stateRef.current = createdState;
          setState(createdState);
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
      setState((prev) => ({ ...prev, isJoining: true, isAutoRejoining: false, error: null }));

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
          setState({ ...initialRoomState(playerIdRef.current), error: 'ROOM_NOT_FOUND' });
          return false;
        }

        // Same tab with saved session for this room: check whether another tab owns this id
        if (
          loadSession()?.code === code &&
          initialEntries.some((entry) => entry.id === playerIdRef.current)
        ) {
          const usedByAnotherTab = await isPlayerIdUsedByAnotherTab(
            playerIdRef.current,
            TAB_PROBE_TIMEOUT_MS,
          );
          if (usedByAnotherTab) {
            await supabase.removeChannel(channel);
            clearSession();
            playerIdRef.current = createId();
            setState((prev) => ({ ...prev, currentPlayerId: playerIdRef.current }));
            return await joinRoom(code, nickname);
          }
        }

        const otherPlayersCount = initialEntries.filter(
          (entry) => entry.id !== playerIdRef.current,
        ).length;
        if (otherPlayersCount >= MAX_PLAYERS) {
          await supabase.removeChannel(channel);
          setState({ ...initialRoomState(playerIdRef.current), error: 'ROOM_FULL' });
          return false;
        }

        const isPlaying =
          initialEntries[0].roomStatus === 'playing' ||
          initialEntries.some((entry) => entry.roomStatus === 'playing');

        if (isPlaying) {
          const response = await requestRoomRejoin(channel, playerIdRef.current);

          if (!response || response.type !== 'room:rejoin_accept') {
            await supabase.removeChannel(channel);
            const errorCode: RoomErrorCode =
              response?.type === 'room:rejoin_reject'
                ? (response.reason ?? 'GAME_ALREADY_STARTED')
                : 'REJOIN_FAILED';
            setState({ ...initialRoomState(playerIdRef.current), error: errorCode });
            return false;
          }

          await completePlayingRoomEntry({
            channel,
            code,
            nickname,
            gameStartConfig: response.gameStartConfig,
            rejoinMode: resolveRejoinMode(response.gameStartConfig.turnOrder, playerIdRef.current),
          });
          return true;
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
        channelErrorRef.current = false;
        isOfflineRef.current = isNavigatorOffline();

        try {
          await channel.track(presence);
        } catch (err) {
          await cleanupChannel();
          throw err;
        }

        const entries = extractPresenceEntries(channel);
        const baseEntries = entries.length > 0 ? entries : initialEntries;
        const players = baseEntries.some((entry) => entry.id === presence.id)
          ? toPlayers(baseEntries)
          : [
              ...toPlayers(baseEntries),
              { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
            ];

        const hostPresence = baseEntries[0] ?? initialEntries[0];
        const rawLobbyGameMode = isGameMode(hostPresence?.gameMode)
          ? hostPresence.gameMode
          : DEFAULT_GAME_MODE;
        const lobbyGameMode: GameMode =
          rawLobbyGameMode === 'teams' && !canUseTeamMode(players.length)
            ? 'classic'
            : rawLobbyGameMode;

        const joinedState: RoomState = {
          code,
          status: 'lobby',
          totalRounds: isTotalRounds(hostPresence?.totalRounds)
            ? hostPresence.totalRounds
            : DEFAULT_TOTAL_ROUNDS,
          gameMode: lobbyGameMode,
          players,
          currentPlayerId: playerIdRef.current,
          hostId: hostPresence ? hostPresence.id : presence.id,
          isConnected: true,
          isJoining: false,
          error: null,
          gameStartConfig: null,
          isRejoining: false,
          resyncNonce: 0,
          isAutoRejoining: false,
          rejoinMode: 'rejoin',
          isConnectionLost: false,
        };
        stateRef.current = joinedState;
        setState(joinedState);
        saveSession({ code, playerId: playerIdRef.current, nickname });

        return true;
      } catch (err) {
        const errorCode: RoomErrorCode =
          typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR';
        setState({ ...initialRoomState(playerIdRef.current), error: errorCode });
        return false;
      }
    },
    [
      cleanupChannel,
      completePlayingRoomEntry,
      requestRoomRejoin,
      handleBroadcast,
      handleGameBroadcast,
      handlePresenceSync,
      handleLaterStatus,
    ],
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

    const wasInRoom = stateRef.current.isConnected && stateRef.current.code !== null;

    const fail = (error: RoomErrorCode, forgetSession: boolean) => {
      if (forgetSession) clearSession();
      setState({ ...initialRoomState(playerIdRef.current), error });
      return false;
    };

    const failTransient = (error: RoomErrorCode) => {
      if (wasInRoom) {
        channelErrorRef.current = true;
        setState((prev) => ({
          ...prev,
          isJoining: false,
          isAutoRejoining: false,
          isConnectionLost: true,
        }));
        return false;
      }
      return fail(error, false);
    };

    try {
      playerIdRef.current = session.playerId;
      await cleanupChannel();
      if (wasInRoom) {
        channelErrorRef.current = true;
        setState((prev) => ({ ...prev, isConnectionLost: true }));
      } else {
        setState((prev) => ({ ...prev, isJoining: true, isAutoRejoining: true, error: null }));
      }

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
        return failTransient(typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR');
      }
      const { channel, initialEntries: entries } = subscribed;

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
        await client.removeChannel(channel);
        rejoinInFlightRef.current = false;
        return await joinRoom(session.code, session.nickname);
      }

      const response = await requestRoomRejoin(channel, playerIdRef.current);

      if (!response || response.type !== 'room:rejoin_accept') {
        await client.removeChannel(channel);
        const errorCode: RoomErrorCode =
          response?.type === 'room:rejoin_reject'
            ? (response.reason ?? 'GAME_ALREADY_STARTED')
            : 'REJOIN_FAILED';
        return fail(errorCode, true);
      }

      try {
        await completePlayingRoomEntry({
          channel,
          code: session.code,
          nickname: session.nickname,
          gameStartConfig: response.gameStartConfig,
          rejoinMode: 'rejoin',
        });
      } catch (err) {
        return failTransient(typeof err === 'string' ? (err as RoomErrorCode) : 'CONNECTION_ERROR');
      }
      return true;
    } finally {
      rejoinInFlightRef.current = false;
    }
  }, [
    cleanupChannel,
    completePlayingRoomEntry,
    joinRoom,
    requestRoomRejoin,
    handleBroadcast,
    handleGameBroadcast,
    handlePresenceSync,
    handleLaterStatus,
  ]);
  rejoinRoomRef.current = rejoinRoom;

  const leaveRoom = useCallback(async () => {
    clearSession();
    playerIdRef.current = createId();
    await cleanupChannel();
    setState(initialRoomState(playerIdRef.current));
  }, [cleanupChannel]);

  const updateLobbySettings = useCallback(
    async (patch: { totalRounds?: TotalRounds; gameMode?: GameMode }) => {
      const channel = channelRef.current;
      const myPresence = myPresenceRef.current;
      const current = stateRef.current;

      if (
        !channel ||
        !myPresence ||
        current.hostId !== playerIdRef.current ||
        statusRef.current !== 'lobby'
      ) {
        return;
      }

      if (patch.gameMode === 'teams' && !canUseTeamMode(current.players.length)) {
        return;
      }

      const nextTotalRounds = patch.totalRounds ?? current.totalRounds;
      const nextGameMode = patch.gameMode ?? current.gameMode;

      const updatedPresence: PresencePayload = {
        ...myPresence,
        totalRounds: nextTotalRounds,
        gameMode: nextGameMode,
      };
      myPresenceRef.current = updatedPresence;
      stateRef.current = {
        ...current,
        totalRounds: nextTotalRounds,
        gameMode: nextGameMode,
      };
      setState((prev) => ({
        ...prev,
        totalRounds: nextTotalRounds,
        gameMode: nextGameMode,
      }));

      await channel.track(updatedPresence);

      if (channelRef.current !== channel || statusRef.current !== 'lobby') {
        return;
      }

      await sendRoomEvent(channel, {
        type: 'room:settings',
        totalRounds: stateRef.current.totalRounds,
        gameMode: stateRef.current.gameMode,
        updatedBy: playerIdRef.current,
      });
    },
    [sendRoomEvent],
  );

  const setTotalRounds = useCallback(
    async (rounds: TotalRounds) => {
      await updateLobbySettings({ totalRounds: rounds });
    },
    [updateLobbySettings],
  );

  const setGameMode = useCallback(
    async (mode: GameMode) => {
      await updateLobbySettings({ gameMode: mode });
    },
    [updateLobbySettings],
  );

  const startGame = useCallback(async () => {
    const channel = channelRef.current;
    const myPresence = myPresenceRef.current;
    const current = stateRef.current;

    if (!channel || !myPresence || current.hostId !== playerIdRef.current) {
      return;
    }

    const uniquePlayerIds = Array.from(new Set(current.players.map((p) => p.id)));
    if (!canStartRoomGame(current.gameMode, uniquePlayerIds.length)) {
      return;
    }

    // Load the word catalog lazily only when starting a teams game so it stays out of the home bundle.
    const wordSuggestionsMod =
      current.gameMode === 'teams' ? await import('../../lib/wordSuggestions') : null;

    const previousStatus = statusRef.current;
    const updatedPresence: PresencePayload = {
      ...myPresence,
      roomStatus: 'playing',
      totalRounds: current.totalRounds,
      gameMode: current.gameMode,
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'playing';

    await channel.track(updatedPresence);

    const latestUniqueIds = Array.from(new Set(stateRef.current.players.map((p) => p.id)));
    const activeGameMode = stateRef.current.gameMode;
    if (!canStartRoomGame(activeGameMode, latestUniqueIds.length)) {
      const revertedGameMode: GameMode = shouldRevertLobbyTeamMode(
        previousStatus,
        activeGameMode,
        latestUniqueIds.length,
      )
        ? 'classic'
        : activeGameMode;
      const revertedPresence: PresencePayload = {
        ...updatedPresence,
        roomStatus: previousStatus,
        gameMode: revertedGameMode,
      };
      myPresenceRef.current = revertedPresence;
      statusRef.current = previousStatus;
      if (revertedGameMode !== activeGameMode) {
        stateRef.current = { ...stateRef.current, gameMode: revertedGameMode };
        setState((prev) => ({ ...prev, gameMode: revertedGameMode }));
      }
      await channel.track(revertedPresence);
      if (revertedGameMode !== activeGameMode && previousStatus === 'lobby') {
        await sendRoomEvent(channel, {
          type: 'room:settings',
          totalRounds: stateRef.current.totalRounds,
          gameMode: revertedGameMode,
          updatedBy: playerIdRef.current,
        });
      }
      return;
    }

    const turnOrder = shuffleIds(latestUniqueIds);
    const previousStartedAt = stateRef.current.gameStartConfig?.startedAt ?? 0;
    const drawTeamWordFn =
      activeGameMode === 'teams'
        ? (wordSuggestionsMod ?? (await import('../../lib/wordSuggestions'))).drawTeamWord
        : null;
    const teamPayload =
      activeGameMode === 'teams' && drawTeamWordFn
        ? {
            teams: assignRandomTeams(latestUniqueIds),
            initialWord: drawTeamWordFn(undefined, DEFAULT_WORD_CATEGORY),
          }
        : {};

    await sendRoomEvent(channel, {
      type: 'game:start',
      startedBy: playerIdRef.current,
      startedAt: Math.max(Date.now(), previousStartedAt + 1),
      turnOrder,
      totalRounds: stateRef.current.totalRounds,
      gameMode: activeGameMode,
      ...teamPayload,
    });
  }, [sendRoomEvent]);

  const returnToLobby = useCallback(async () => {
    const channel = channelRef.current;
    const myPresence = myPresenceRef.current;
    const current = stateRef.current;

    if (!channel || !myPresence || current.hostId !== playerIdRef.current) {
      return;
    }

    const nextGameMode: GameMode =
      current.gameMode === 'teams' && !canUseTeamMode(current.players.length)
        ? 'classic'
        : current.gameMode;

    const updatedPresence: PresencePayload = {
      ...myPresence,
      roomStatus: 'lobby',
      totalRounds: current.totalRounds,
      gameMode: nextGameMode,
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'lobby';

    await channel.track(updatedPresence);
    await sendRoomEvent(channel, {
      type: 'game:return_to_lobby',
      triggeredBy: playerIdRef.current,
    });
  }, [sendRoomEvent]);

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

  const retryConnection = useCallback(async (): Promise<void> => {
    const channel = channelRef.current;
    if (!channel || channel.state === 'closed') {
      await rejoinRoomRef.current();
      return;
    }
    if (channel.state === 'joined') {
      const present = extractPresenceEntries(channel).some(
        (entry) => entry.id === playerIdRef.current,
      );
      if (!present) {
        retrackSelf(channel);
      }
    }
  }, [retrackSelf]);

  useRoomLifecycle({
    playerIdRef,
    channelRef,
    myPresenceRef,
    stateRef,
    isOfflineRef,
    rejoinRoomRef,
    retrackSelf,
    syncConnectionLost,
    cleanupChannel,
  });

  const isHost = state.hostId !== null && state.hostId === state.currentPlayerId;
  const canStartGame = isHost && canStartRoomGame(state.gameMode, state.players.length);

  return {
    ...state,
    isHost,
    canStartGame,
    createRoom,
    joinRoom,
    rejoinRoom,
    leaveRoom,
    setTotalRounds,
    setGameMode,
    startGame,
    returnToLobby,
    sendGameEvent,
    subscribeGameEvents,
    clearError,
    clearRejoining,
    retryConnection,
  };
}
