import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  CHOOSE_WORD_SECONDS,
  DEFAULT_WORD_CATEGORY,
  GUESS_REVEAL_MS,
  TURN_SUMMARY_SECONDS,
} from '../../lib/constants';
import { selectNextTurn } from '../../lib/rounds';
import { selectNextTeamTurn } from '../../lib/teams';
import { drawTeamWord } from '../../lib/wordSuggestions';
import type {
  DrawCounts,
  GameBroadcastEvent,
  Player,
  ScoreBoard,
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
  TurnEndReason,
  TurnWinner,
} from '../../types/room';
import { SYNC_INTERVAL_MS, type GamePhase, type GameStateSnapshot } from './types';

interface UseGameTimersParams {
  phase: GamePhase;
  turnIndex: number;
  isHost: boolean;
  isTeamMode: boolean;
  isCurrentDrawer: boolean;
  drawerId: string;
  teamDrawers: TeamDrawers | null;
  teamAssignments: TeamAssignments | null;
  opposingTeam: TeamId | null;
  secretWord: string;
  drawingSecondsLeft: number;
  teamIntroSecondsLeft: number;
  players: readonly Player[];
  initialOrder: readonly string[];
  roundSeed: number;
  totalRounds: number;
  stateRef: MutableRefObject<GameStateSnapshot>;
  playersRef: MutableRefObject<Player[]>;
  scoresRef: MutableRefObject<ScoreBoard>;
  teamScoresRef: MutableRefObject<TeamScores>;
  drawCountsRef: MutableRefObject<DrawCounts>;
  usedWordsRef: MutableRefObject<string[]>;
  turnAdvancedSentRef: MutableRefObject<number>;
  setPhase: Dispatch<SetStateAction<GamePhase>>;
  setDrawingSecondsLeft: Dispatch<SetStateAction<number>>;
  setTeamIntroSecondsLeft: Dispatch<SetStateAction<number>>;
  onEnterDrawingFromTeamIntro: () => void;
  sendSync: (targetId?: string) => void;
  requestSync: (forTurnIndex: number, force?: boolean) => void;
  requestRivalSync: (forTurnIndex: number, force?: boolean) => void;
  emitTurnEnd: (
    forTurnIndex: number,
    reason: TurnEndReason,
    word: string | null,
    winner?: TurnWinner,
  ) => void;
  ensureLateJoinersInitialized: (candidateIds: readonly string[]) => void;
  sendGameEvent: (event: GameBroadcastEvent) => void;
}

/**
 * Owns all phase clocks, drawer sync heartbeats, foreground refresh triggers,
 * and host-driven turn progression (`time_up`, `word_timeout`, `drawer_left`, `turn:next`, `game:finish`).
 */
export function useGameTimers({
  phase,
  turnIndex,
  isHost,
  isTeamMode,
  isCurrentDrawer,
  drawerId,
  teamDrawers,
  teamAssignments,
  opposingTeam,
  secretWord,
  drawingSecondsLeft,
  teamIntroSecondsLeft,
  players,
  initialOrder,
  roundSeed,
  totalRounds,
  stateRef,
  playersRef,
  scoresRef,
  teamScoresRef,
  drawCountsRef,
  usedWordsRef,
  turnAdvancedSentRef,
  setPhase,
  setDrawingSecondsLeft,
  setTeamIntroSecondsLeft,
  onEnterDrawingFromTeamIntro,
  sendSync,
  requestSync,
  requestRivalSync,
  emitTurnEnd,
  ensureLateJoinersInitialized,
  sendGameEvent,
}: UseGameTimersParams): void {
  // Host: initialize any newly connected players as soon as they appear in Presence (classic mode)
  useEffect(() => {
    if (!isHost || isTeamMode || phase === 'rejoining') return;
    ensureLateJoinersInitialized(players.map((p) => p.id));
  }, [isHost, isTeamMode, phase, players, ensureLateJoinersInitialized]);

  // Modo equipos: cuenta atrás en `team-intro` antes de arrancar el turno 0
  useEffect(() => {
    if (!isTeamMode || phase !== 'team-intro') return;
    const timer = window.setInterval(() => {
      setTeamIntroSecondsLeft((prev) => (prev <= 0 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isTeamMode, phase, setTeamIntroSecondsLeft]);

  useEffect(() => {
    if (!isTeamMode || phase !== 'team-intro' || teamIntroSecondsLeft > 0) return;
    onEnterDrawingFromTeamIntro();
  }, [isTeamMode, phase, teamIntroSecondsLeft, onEnterDrawingFromTeamIntro]);

  // Drawer: periodic heartbeat so players who missed events can catch up
  useEffect(() => {
    if (!isCurrentDrawer || phase !== 'drawing') return;
    if (isTeamMode && turnIndex === 0) {
      sendSync();
    }
    const timer = window.setInterval(() => sendSync(), SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isCurrentDrawer, isTeamMode, phase, turnIndex, sendSync]);

  // When the tab/app comes back to the foreground, ask for fresh canvas snapshots
  useEffect(() => {
    if (isCurrentDrawer && !(isTeamMode && opposingTeam)) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const current = stateRef.current;
      if (!isCurrentDrawer && (current.phase === 'choosing' || current.phase === 'drawing')) {
        requestSync(current.turnIndex, true);
      }
      if (isTeamMode && opposingTeam && current.phase === 'drawing') {
        requestRivalSync(current.turnIndex, true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [isCurrentDrawer, isTeamMode, opposingTeam, stateRef, requestSync, requestRivalSync]);

  // Countdown timer during drawing phase
  useEffect(() => {
    if (phase !== 'drawing') return;
    const timer = window.setInterval(() => {
      setDrawingSecondsLeft((prev) => (prev <= 0 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, turnIndex, setDrawingSecondsLeft]);

  // Host: end turn when drawing timer reaches 0
  useEffect(() => {
    if (!isHost || phase !== 'drawing') return;
    if (drawingSecondsLeft <= 0) {
      emitTurnEnd(turnIndex, 'time_up', secretWord || null);
    }
  }, [isHost, phase, drawingSecondsLeft, turnIndex, secretWord, emitTurnEnd]);

  // Every client: hold frozen board after winning guess or time up, then move to turn-end
  useEffect(() => {
    if (phase !== 'reveal') return;
    const timer = window.setTimeout(() => {
      setPhase((prev) => (prev === 'reveal' ? 'turn-end' : prev));
    }, GUESS_REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [phase, turnIndex, setPhase]);

  // Host: fallback timeout if drawer fails to pick a word within CHOOSE_WORD_SECONDS + 2s
  useEffect(() => {
    if (!isHost || phase !== 'choosing') return;
    const timer = window.setTimeout(() => {
      emitTurnEnd(turnIndex, 'word_timeout', null);
    }, (CHOOSE_WORD_SECONDS + 2) * 1000);
    return () => window.clearTimeout(timer);
  }, [isHost, phase, turnIndex, emitTurnEnd]);

  // Host: handle drawer leaving mid-turn
  useEffect(() => {
    if (!isHost) return;
    if (isTeamMode) {
      if (phase !== 'drawing' || !teamDrawers) return;
      const presentIds = new Set(players.map((p) => p.id));
      if (!presentIds.has(teamDrawers.blue) || !presentIds.has(teamDrawers.pink)) {
        emitTurnEnd(turnIndex, 'drawer_left', secretWord || null);
      }
      return;
    }
    if (phase !== 'choosing' && phase !== 'drawing') return;
    const drawerStillPresent = players.some((p) => p.id === drawerId);
    if (!drawerStillPresent) {
      emitTurnEnd(turnIndex, 'drawer_left', phase === 'drawing' ? secretWord || null : null);
    }
  }, [
    isHost,
    isTeamMode,
    phase,
    players,
    drawerId,
    teamDrawers,
    turnIndex,
    secretWord,
    emitTurnEnd,
  ]);

  // Host: advance from turn-end summary to next turn or final results
  useEffect(() => {
    if (!isHost || phase !== 'turn-end') return;
    const timer = window.setTimeout(() => {
      if (turnAdvancedSentRef.current >= turnIndex) return;
      turnAdvancedSentRef.current = turnIndex;

      if (isTeamMode && teamAssignments) {
        const nextTeam = selectNextTeamTurn({
          teams: teamAssignments,
          turnOrder: initialOrder,
          activePlayerIds: playersRef.current.map((p) => p.id),
          drawCounts: drawCountsRef.current,
          lastTeamDrawers: stateRef.current.teamDrawers,
          currentRound: stateRef.current.round,
          seed: roundSeed,
          drawsPerPlayer: totalRounds,
        });

        if (nextTeam) {
          const nextWord = drawTeamWord(usedWordsRef.current, DEFAULT_WORD_CATEGORY);
          sendGameEvent({
            type: 'turn:next',
            turnIndex: turnIndex + 1,
            round: nextTeam.round,
            drawerId: nextTeam.teamDrawers.blue,
            teamDrawers: nextTeam.teamDrawers,
            secretWord: nextWord,
            scores: scoresRef.current,
            teamScores: teamScoresRef.current,
            drawCounts: drawCountsRef.current,
          });
        } else {
          sendGameEvent({
            type: 'game:finish',
            turnIndex,
            scores: scoresRef.current,
            teamScores: teamScoresRef.current,
            drawCounts: drawCountsRef.current,
          });
        }
        return;
      }

      ensureLateJoinersInitialized(playersRef.current.map((p) => p.id));

      const next = selectNextTurn({
        turnOrder: initialOrder,
        activePlayerIds: playersRef.current.map((p) => p.id),
        drawCounts: drawCountsRef.current,
        lastDrawerId: stateRef.current.drawerId,
        currentRound: stateRef.current.round,
        seed: roundSeed,
        drawsPerPlayer: totalRounds,
      });

      if (next) {
        sendGameEvent({
          type: 'turn:next',
          turnIndex: turnIndex + 1,
          round: next.round,
          drawerId: next.drawerId,
          scores: scoresRef.current,
          drawCounts: drawCountsRef.current,
        });
      } else {
        sendGameEvent({
          type: 'game:finish',
          turnIndex,
          scores: scoresRef.current,
          drawCounts: drawCountsRef.current,
        });
      }
    }, TURN_SUMMARY_SECONDS * 1000);

    return () => window.clearTimeout(timer);
  }, [
    isHost,
    isTeamMode,
    teamAssignments,
    phase,
    turnIndex,
    initialOrder,
    roundSeed,
    totalRounds,
    stateRef,
    playersRef,
    scoresRef,
    teamScoresRef,
    drawCountsRef,
    usedWordsRef,
    turnAdvancedSentRef,
    ensureLateJoinersInitialized,
    sendGameEvent,
  ]);
}
