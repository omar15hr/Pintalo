import { useCallback, useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  REJOIN_STUCK_FALLBACK_MS,
  STATE_REQUEST_MAX_ATTEMPTS,
  STATE_REQUEST_RETRY_MS,
} from '../../lib/constants';
import type { GameBroadcastEvent } from '../../types/room';
import type { GamePhase, GameStateSnapshot } from './types';

interface UseGameRejoinParams {
  phase: GamePhase;
  isRejoining: boolean;
  resyncNonce?: number;
  currentPlayerId: string;
  onRejoinHandled: () => void;
  onRetryRejoin?: () => void | Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  setPhase: Dispatch<SetStateAction<GamePhase>>;
  stateRef: MutableRefObject<GameStateSnapshot>;
  gameStateReceivedRef: MutableRefObject<boolean>;
}

export interface UseGameRejoinReturn {
  rejoinTimedOut: boolean;
  markAwaitingFollowUp: () => void;
  handleRetryRejoin: () => void;
}

/**
 * Coordinates the `rejoining` sync handshake (`game:state_request` retries + stuck-screen fallback)
 * for players reconnecting or joining mid-game (SPEC 05, SPEC 14 & SPEC 17).
 */
export function useGameRejoin({
  phase,
  isRejoining,
  resyncNonce = 0,
  currentPlayerId,
  onRejoinHandled,
  onRetryRejoin,
  sendGameEvent,
  setPhase,
  stateRef,
  gameStateReceivedRef,
}: UseGameRejoinParams): UseGameRejoinReturn {
  const [stateRequestNonce, setStateRequestNonce] = useState(0);
  const [rejoinTimedOut, setRejoinTimedOut] = useState(false);
  const [rejoinAwaitingFollowUp, setRejoinAwaitingFollowUp] = useState(false);

  // Coming back to the game (reload or late join): wait on RejoiningScreen for the host's state
  useEffect(() => {
    if (!isRejoining) return;
    onRejoinHandled();
    setRejoinTimedOut(false);
    setRejoinAwaitingFollowUp(false);
    setPhase('rejoining');
    stateRef.current = { ...stateRef.current, phase: 'rejoining' };
    setStateRequestNonce((n) => n + 1);
  }, [isRejoining, onRejoinHandled, setPhase, stateRef]);

  // Transient socket reconnect while already mounted: resync `game:state` silently in background
  useEffect(() => {
    if (resyncNonce <= 0) return;
    setStateRequestNonce((n) => n + 1);
  }, [resyncNonce]);

  // Reset rejoin timeout/fallback flags whenever we leave the rejoining phase
  useEffect(() => {
    if (phase !== 'rejoining') {
      setRejoinTimedOut(false);
      setRejoinAwaitingFollowUp(false);
    }
  }, [phase]);

  // Ask the host for `game:state`, retrying a few times until it answers or times out (~6 s)
  useEffect(() => {
    if (stateRequestNonce === 0) return;
    gameStateReceivedRef.current = false;
    let attempts = 0;
    const request = () => {
      attempts++;
      sendGameEvent({ type: 'game:state_request', requesterId: currentPlayerId });
    };
    request();
    const timer = window.setInterval(() => {
      if (gameStateReceivedRef.current) {
        window.clearInterval(timer);
        return;
      }
      if (attempts >= STATE_REQUEST_MAX_ATTEMPTS) {
        window.clearInterval(timer);
        if (stateRef.current.phase === 'rejoining') {
          setRejoinTimedOut(true);
        }
        return;
      }
      request();
    }, STATE_REQUEST_RETRY_MS);
    return () => window.clearInterval(timer);
  }, [stateRequestNonce, sendGameEvent, currentPlayerId, gameStateReceivedRef, stateRef]);

  // Safety net: if `game:state` arrived but neither `turn:sync` nor `turn:next` follows within 10 s
  useEffect(() => {
    if (phase !== 'rejoining' || !rejoinAwaitingFollowUp || rejoinTimedOut) return;
    const timer = window.setTimeout(() => {
      if (stateRef.current.phase === 'rejoining') {
        setRejoinTimedOut(true);
      }
    }, REJOIN_STUCK_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [phase, rejoinAwaitingFollowUp, rejoinTimedOut, stateRequestNonce, stateRef]);

  const markAwaitingFollowUp = useCallback(() => {
    setRejoinTimedOut(false);
    setRejoinAwaitingFollowUp(true);
  }, []);

  const handleRetryRejoin = useCallback(() => {
    setRejoinTimedOut(false);
    setRejoinAwaitingFollowUp(false);
    setStateRequestNonce((n) => n + 1);
    void onRetryRejoin?.();
  }, [onRetryRejoin]);

  return {
    rejoinTimedOut,
    markAwaitingFollowUp,
    handleRetryRejoin,
  };
}
