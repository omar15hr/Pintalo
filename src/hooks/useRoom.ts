import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_GAME_MODE,
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_TURN_DURATION,
  DEFAULT_WORD_CATEGORY,
  MAX_CREATE_RETRIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NICKNAME_MAX_LENGTH,
  PRESENCE_SYNC_TIMEOUT_MS,
  REJOIN_TIMEOUT_MS,
} from '../lib/constants';
import { isTotalRounds, normalizeTotalRounds, normalizeTurnOrder } from '../lib/rounds';
import {
  assignRandomTeams,
  canUseTeamMode,
  isGameMode,
  normalizeGameMode,
} from '../lib/teams';
import { drawTeamWord, isWordCategory, normalizeWordCategory } from '../lib/wordSuggestions';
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
  GameMode,
  Player,
  PresencePayload,
  RejoinMode,
  RoomBroadcastEvent,
  RoomErrorCode,
  RoomState,
  RoomStatus,
  TotalRounds,
  TurnDuration,
  WordCategory,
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
          totalRounds: isTotalRounds(entry.totalRounds) ? entry.totalRounds : undefined,
          wordCategory: isWordCategory(entry.wordCategory) ? entry.wordCategory : undefined,
          gameMode: isGameMode(entry.gameMode) ? entry.gameMode : undefined,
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
    totalRounds: DEFAULT_TOTAL_ROUNDS,
    wordCategory: DEFAULT_WORD_CATEGORY,
    gameMode: DEFAULT_GAME_MODE,
    players: [],
    currentPlayerId: playerId,
    hostId: null,
    isConnected: false,
    isJoining: false,
    error: isSupabaseConfigured ? null : 'MISSING_ENV',
    gameStartConfig: null,
    isRejoining: false,
    isAutoRejoining: false,
    rejoinMode: 'rejoin',
    isConnectionLost: false,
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
  setTotalRounds: (rounds: TotalRounds) => Promise<void>;
  setWordCategory: (category: WordCategory) => Promise<void>;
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
  /** Host only: players accepted via `room:rejoin_accept` who have not tracked Presence yet. */
  const pendingRejoinAcceptsRef = useRef<Map<string, number>>(new Map());
  const rejoinInFlightRef = useRef(false);
  const rejoinRoomRef = useRef<() => Promise<boolean>>(async () => false);
  const channelErrorRef = useRef(false);
  const isOfflineRef = useRef(
    typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  const [state, setState] = useState<RoomState>(() => initialRoomState(initialPlayerId));
  const stateRef = useRef<RoomState>(state);
  stateRef.current = state;

  const syncConnectionLost = useCallback(() => {
    const lost = channelRef.current !== null && (isOfflineRef.current || channelErrorRef.current);
    setState((prev) =>
      prev.isConnectionLost === lost ? prev : { ...prev, isConnectionLost: lost },
    );
  }, []);

  const cleanupChannel = useCallback(async () => {
    const active = channelRef.current;
    channelRef.current = null;
    myPresenceRef.current = null;
    statusRef.current = 'lobby';
    channelErrorRef.current = false;
    isOfflineRef.current = false;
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
      const shouldRevertTeamMode =
        statusRef.current === 'lobby' &&
        stateRef.current.gameMode === 'teams' &&
        !canUseTeamMode(players.length);
      const nextGameMode: GameMode = shouldRevertTeamMode
        ? 'classic'
        : stateRef.current.gameMode;

      stateRef.current = {
        ...stateRef.current,
        players,
        hostId: nextHostId,
        gameMode: nextGameMode,
      };
      setState((prev) => {
        const revert =
          statusRef.current === 'lobby' &&
          prev.gameMode === 'teams' &&
          !canUseTeamMode(players.length);
        return {
          ...prev,
          players,
          hostId: nextHostId,
          gameMode: revert ? 'classic' : prev.gameMode,
        };
      });

      // If this client is the host (e.g. just inherited the role or auto-reverted team mode),
      // keep its presence aligned with the room's status and lobby settings so newcomers see them.
      const myPresence = myPresenceRef.current;
      const current = stateRef.current;
      if (
        nextHostId === playerIdRef.current &&
        myPresence &&
        (myPresence.roomStatus !== statusRef.current ||
          myPresence.turnDuration !== current.turnDuration ||
          myPresence.totalRounds !== current.totalRounds ||
          myPresence.wordCategory !== current.wordCategory ||
          myPresence.gameMode !== nextGameMode)
      ) {
        const updated: PresencePayload = {
          ...myPresence,
          roomStatus: statusRef.current,
          turnDuration: current.turnDuration,
          totalRounds: current.totalRounds,
          wordCategory: current.wordCategory,
          gameMode: nextGameMode,
        };
        myPresenceRef.current = updated;
        void channel.track(updated);
      }

      if (shouldRevertTeamMode && nextHostId === playerIdRef.current) {
        void sendRoomEvent(channel, {
          type: 'room:settings',
          turnDuration: current.turnDuration,
          totalRounds: current.totalRounds,
          wordCategory: current.wordCategory,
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
      return new Promise<RoomBroadcastEvent | null>((resolve) => {
        const request = () =>
          void sendRoomEvent(channel, {
            type: 'room:rejoin_request',
            playerId,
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
    },
    [sendRoomEvent],
  );

  /** Host only: accept any player into a game in progress while under MAX_PLAYERS. */
  const handleRejoinRequest = useCallback(
    (playerId: string) => {
      const channel = channelRef.current;
      const current = stateRef.current;
      if (!channel || playerId === playerIdRef.current) return;
      if (current.hostId !== playerIdRef.current) return;
      // In the lobby there is no game to join: the requester times out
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
        turnDuration: current.turnDuration,
        gameStartConfig: current.gameStartConfig,
      });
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
    if (!channelRef.current) return;
    if (event.type === 'game:start') {
      statusRef.current = 'playing';
      pendingRejoinAcceptsRef.current.clear();
      setState((prev) => {
        const nextTotalRounds = normalizeTotalRounds(event.totalRounds ?? prev.totalRounds);
        const nextWordCategory = isWordCategory(event.wordCategory)
          ? event.wordCategory
          : normalizeWordCategory(prev.wordCategory);
        const nextGameMode: GameMode =
          event.gameMode === 'teams' && event.teams ? 'teams' : 'classic';
        return {
          ...prev,
          status: 'playing',
          turnDuration: event.turnDuration ?? prev.turnDuration,
          totalRounds: nextTotalRounds,
          wordCategory: nextWordCategory,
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
            wordCategory: nextWordCategory,
            gameMode: nextGameMode,
            ...(nextGameMode === 'teams'
              ? {
                  teams: event.teams,
                  initialWord: event.initialWord,
                }
              : {}),
          },
        };
      });
    } else if (event.type === 'game:return_to_lobby') {
      statusRef.current = 'lobby';
      pendingRejoinAcceptsRef.current.clear();
      setState((prev) => ({
        ...prev,
        status: 'lobby',
        gameMode:
          prev.gameMode === 'teams' && !canUseTeamMode(prev.players.length)
            ? 'classic'
            : prev.gameMode,
        gameStartConfig: null,
        isRejoining: false,
        rejoinMode: 'rejoin',
      }));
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
      if (statusRef.current !== 'lobby' || event.updatedBy === playerIdRef.current) return;
      setState((prev) => ({
        ...prev,
        turnDuration: event.turnDuration,
        totalRounds: isTotalRounds(event.totalRounds) ? event.totalRounds : prev.totalRounds,
        wordCategory: isWordCategory(event.wordCategory)
          ? event.wordCategory
          : prev.wordCategory,
        gameMode: isGameMode(event.gameMode) ? event.gameMode : prev.gameMode,
      }));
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
      setState((prev) => ({ ...prev, isRejoining: true, rejoinMode: 'rejoin' }));
    }
  }, []);

  const handleLaterStatus = useCallback(
    (channel: RealtimeChannel, status: ChannelStatus) => {
      if (channelRef.current !== channel) return;
      if (status === 'SUBSCRIBED') {
        channelErrorRef.current = false;
        syncConnectionLost();
        // Automatic rejoin after a socket drop: the server forgot our presence
        retrackSelf(channel);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        // supabase-js keeps retrying and will report SUBSCRIBED once reconnected
        channelErrorRef.current = true;
        syncConnectionLost();
      } else if (status === 'CLOSED') {
        channelErrorRef.current = true;
        syncConnectionLost();
        // Closed without us asking for it: start over with the same id
        void rejoinRoomRef.current();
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
            turnDuration: DEFAULT_TURN_DURATION,
            totalRounds: DEFAULT_TOTAL_ROUNDS,
            wordCategory: DEFAULT_WORD_CATEGORY,
            gameMode: DEFAULT_GAME_MODE,
          };

          channelRef.current = channel;
          myPresenceRef.current = presence;
          statusRef.current = 'lobby';
          channelErrorRef.current = false;
          isOfflineRef.current = false;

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
            totalRounds: DEFAULT_TOTAL_ROUNDS,
            wordCategory: DEFAULT_WORD_CATEGORY,
            gameMode: DEFAULT_GAME_MODE,
            players,
            currentPlayerId: playerIdRef.current,
            hostId: entries.length > 0 ? entries[0].id : presence.id,
            isConnected: true,
            isJoining: false,
            error: null,
            gameStartConfig: null,
            isRejoining: false,
            isAutoRejoining: false,
            rejoinMode: 'rejoin',
            isConnectionLost: false,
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
          isOfflineRef.current = false;

          await channel.track(presence);

          const tracked = extractPresenceEntries(channel);
          const players = tracked.some((entry) => entry.id === presence.id)
            ? toPlayers(tracked)
            : [
                ...toPlayers(tracked),
                { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
              ];

          const rejoinMode: RejoinMode = response.gameStartConfig.turnOrder.includes(
            playerIdRef.current,
          )
            ? 'rejoin'
            : 'join';

          const nextWordCategory = normalizeWordCategory(response.gameStartConfig.wordCategory);
          const nextGameMode = normalizeGameMode(response.gameStartConfig.gameMode);
          setState({
            code,
            status: 'playing',
            turnDuration: response.turnDuration,
            totalRounds: normalizeTotalRounds(response.gameStartConfig.totalRounds),
            wordCategory: nextWordCategory,
            gameMode: nextGameMode,
            players,
            currentPlayerId: playerIdRef.current,
            hostId: players[0]?.id ?? null,
            isConnected: true,
            isJoining: false,
            error: null,
            gameStartConfig: {
              ...response.gameStartConfig,
              wordCategory: nextWordCategory,
              gameMode: nextGameMode,
            },
            isRejoining: true,
            isAutoRejoining: false,
            rejoinMode,
            isConnectionLost: false,
          });
          saveSession({ code, playerId: playerIdRef.current, nickname });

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
        isOfflineRef.current = false;

        await channel.track(presence);

        const entries = extractPresenceEntries(channel);
        const players =
          entries.length > 0
            ? toPlayers(entries)
            : [
                ...toPlayers(initialEntries),
                { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
              ];

        const rawLobbyGameMode = initialEntries[0]?.gameMode ?? DEFAULT_GAME_MODE;
        const lobbyGameMode: GameMode =
          rawLobbyGameMode === 'teams' && !canUseTeamMode(players.length)
            ? 'classic'
            : rawLobbyGameMode;

        setState({
          code,
          status: 'lobby',
          turnDuration: initialEntries[0]?.turnDuration ?? DEFAULT_TURN_DURATION,
          totalRounds: initialEntries[0]?.totalRounds ?? DEFAULT_TOTAL_ROUNDS,
          wordCategory: initialEntries[0]?.wordCategory ?? DEFAULT_WORD_CATEGORY,
          gameMode: lobbyGameMode,
          players,
          currentPlayerId: playerIdRef.current,
          hostId: entries.length > 0 ? entries[0].id : initialEntries[0].id,
          isConnected: true,
          isJoining: false,
          error: null,
          gameStartConfig: null,
          isRejoining: false,
          isAutoRejoining: false,
          rejoinMode: 'rejoin',
          isConnectionLost: false,
        });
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

    const fail = (error: RoomErrorCode, forgetSession: boolean) => {
      if (forgetSession) clearSession();
      setState({ ...initialRoomState(playerIdRef.current), error });
      return false;
    };

    try {
      playerIdRef.current = session.playerId;
      await cleanupChannel();
      setState((prev) => ({ ...prev, isJoining: true, isAutoRejoining: true, error: null }));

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

      // Game in progress: ask the host to let us in.
      // The request is re-sent within the window: if the host itself just reloaded,
      // the next host only answers once it has seen the old one leave.
      const response = await requestRoomRejoin(channel, playerIdRef.current);

      if (!response || response.type !== 'room:rejoin_accept') {
        await client.removeChannel(channel);
        const errorCode: RoomErrorCode =
          response?.type === 'room:rejoin_reject'
            ? (response.reason ?? 'GAME_ALREADY_STARTED')
            : 'REJOIN_FAILED';
        return fail(errorCode, true);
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
      channelErrorRef.current = false;
      isOfflineRef.current = false;

      await channel.track(presence);

      const tracked = extractPresenceEntries(channel);
      const players = tracked.some((entry) => entry.id === presence.id)
        ? toPlayers(tracked)
        : [
            ...toPlayers(tracked),
            { id: presence.id, nickname: presence.nickname, joinedAt: presence.joinedAt },
          ];

      const nextWordCategory = normalizeWordCategory(response.gameStartConfig.wordCategory);
      const nextGameMode = normalizeGameMode(response.gameStartConfig.gameMode);
      setState({
        code: session.code,
        status: 'playing',
        turnDuration: response.turnDuration,
        totalRounds: normalizeTotalRounds(response.gameStartConfig.totalRounds),
        wordCategory: nextWordCategory,
        gameMode: nextGameMode,
        players,
        currentPlayerId: playerIdRef.current,
        hostId: players[0]?.id ?? null,
        isConnected: true,
        isJoining: false,
        error: null,
        gameStartConfig: {
          ...response.gameStartConfig,
          wordCategory: nextWordCategory,
          gameMode: nextGameMode,
        },
        isRejoining: true,
        isAutoRejoining: false,
        rejoinMode: 'rejoin',
        isConnectionLost: false,
      });
      saveSession(session);

      return true;
    } finally {
      rejoinInFlightRef.current = false;
    }
  }, [
    cleanupChannel,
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
    async (patch: {
      turnDuration?: TurnDuration;
      totalRounds?: TotalRounds;
      wordCategory?: WordCategory;
      gameMode?: GameMode;
    }) => {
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

      const nextTurnDuration = patch.turnDuration ?? current.turnDuration;
      const nextTotalRounds = patch.totalRounds ?? current.totalRounds;
      const nextWordCategory = patch.wordCategory ?? current.wordCategory;
      const nextGameMode = patch.gameMode ?? current.gameMode;

      const updatedPresence: PresencePayload = {
        ...myPresence,
        turnDuration: nextTurnDuration,
        totalRounds: nextTotalRounds,
        wordCategory: nextWordCategory,
        gameMode: nextGameMode,
      };
      myPresenceRef.current = updatedPresence;
      stateRef.current = {
        ...current,
        turnDuration: nextTurnDuration,
        totalRounds: nextTotalRounds,
        wordCategory: nextWordCategory,
        gameMode: nextGameMode,
      };
      setState((prev) => ({
        ...prev,
        turnDuration: nextTurnDuration,
        totalRounds: nextTotalRounds,
        wordCategory: nextWordCategory,
        gameMode: nextGameMode,
      }));

      await channel.track(updatedPresence);

      if (channelRef.current !== channel || statusRef.current !== 'lobby') {
        return;
      }

      const event: RoomBroadcastEvent = {
        type: 'room:settings',
        turnDuration: stateRef.current.turnDuration,
        totalRounds: stateRef.current.totalRounds,
        wordCategory: stateRef.current.wordCategory,
        gameMode: stateRef.current.gameMode,
        updatedBy: playerIdRef.current,
      };

      await channel.send({
        type: 'broadcast',
        event: BROADCAST_EVENT,
        payload: event,
      });
    },
    [],
  );

  const setTurnDuration = useCallback(
    async (duration: TurnDuration) => {
      await updateLobbySettings({ turnDuration: duration });
    },
    [updateLobbySettings],
  );

  const setTotalRounds = useCallback(
    async (rounds: TotalRounds) => {
      await updateLobbySettings({ totalRounds: rounds });
    },
    [updateLobbySettings],
  );

  const setWordCategory = useCallback(
    async (category: WordCategory) => {
      await updateLobbySettings({ wordCategory: category });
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
    const isTeamStart = current.gameMode === 'teams';
    if (isTeamStart ? !canUseTeamMode(uniquePlayerIds.length) : uniquePlayerIds.length < MIN_PLAYERS) {
      return;
    }

    const previousStatus = statusRef.current;
    const updatedPresence: PresencePayload = {
      ...myPresence,
      roomStatus: 'playing',
      turnDuration: current.turnDuration,
      totalRounds: current.totalRounds,
      wordCategory: current.wordCategory,
      gameMode: current.gameMode,
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'playing';

    await channel.track(updatedPresence);

    const latestPlayers = stateRef.current.players;
    const latestUniqueIds = Array.from(new Set(latestPlayers.map((p) => p.id)));
    const activeGameMode = stateRef.current.gameMode;
    if (
      activeGameMode === 'teams'
        ? !canUseTeamMode(latestUniqueIds.length)
        : latestUniqueIds.length < MIN_PLAYERS
    ) {
      const revertedGameMode: GameMode =
        previousStatus === 'lobby' &&
        activeGameMode === 'teams' &&
        !canUseTeamMode(latestUniqueIds.length)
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
          turnDuration: stateRef.current.turnDuration,
          totalRounds: stateRef.current.totalRounds,
          wordCategory: stateRef.current.wordCategory,
          gameMode: revertedGameMode,
          updatedBy: playerIdRef.current,
        });
      }
      return;
    }

    const turnOrder = shuffleIds(latestUniqueIds);
    const previousStartedAt = stateRef.current.gameStartConfig?.startedAt ?? 0;
    const teamPayload =
      activeGameMode === 'teams'
        ? {
            teams: assignRandomTeams(latestUniqueIds),
            initialWord: drawTeamWord(undefined, stateRef.current.wordCategory),
          }
        : {};

    const event: RoomBroadcastEvent = {
      type: 'game:start',
      startedBy: playerIdRef.current,
      startedAt: Math.max(Date.now(), previousStartedAt + 1),
      turnDuration: stateRef.current.turnDuration,
      turnOrder,
      totalRounds: stateRef.current.totalRounds,
      wordCategory: stateRef.current.wordCategory,
      gameMode: activeGameMode,
      ...teamPayload,
    };

    await channel.send({
      type: 'broadcast',
      event: BROADCAST_EVENT,
      payload: event,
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
      turnDuration: current.turnDuration,
      totalRounds: current.totalRounds,
      wordCategory: current.wordCategory,
      gameMode: nextGameMode,
    };
    myPresenceRef.current = updatedPresence;
    statusRef.current = 'lobby';

    await channel.track(updatedPresence);

    const event: RoomBroadcastEvent = {
      type: 'game:return_to_lobby',
      triggeredBy: playerIdRef.current,
    };

    await sendRoomEvent(channel, event);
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

  // Back to the foreground or network changes: track connection loss and ensure presence.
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
    const onOffline = () => {
      isOfflineRef.current = true;
      syncConnectionLost();
    };
    const onOnline = () => {
      isOfflineRef.current = false;
      syncConnectionLost();
      check();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [retrackSelf, syncConnectionLost]);

  useEffect(() => {
    return () => {
      void cleanupChannel();
    };
  }, [cleanupChannel]);

  const isHost = state.hostId !== null && state.hostId === state.currentPlayerId;
  const canStartGame =
    isHost &&
    (state.gameMode === 'teams'
      ? canUseTeamMode(state.players.length)
      : state.players.length >= MIN_PLAYERS);

  return {
    ...state,
    isHost,
    canStartGame,
    createRoom,
    joinRoom,
    rejoinRoom,
    leaveRoom,
    setTurnDuration,
    setTotalRounds,
    setWordCategory,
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
