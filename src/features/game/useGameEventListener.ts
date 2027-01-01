import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { GuessItem } from '../../components/game/ChatFeed';
import type { Announcement } from '../../components/game/TurnAnnouncement';
import type { SoundControls } from '../../hooks/useSound';
import {
  DEFAULT_TURN_DURATION,
  GUESS_RECEIVE_MIN_INTERVAL_MS,
  NEAR_MISS_POINTS,
  TEAM_INTRO_SECONDS,
} from '../../lib/constants';
import { isCloseGuess } from '../../lib/text';
import type { TurnEarnedItem } from '../../screens/game/TurnSummaryScreen';
import type {
  DrawCounts,
  DrawStroke,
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
import {
  buildTurnWinnerFromGuess,
  clampRejoinSeconds,
  findMissingTurnPlayerId,
  mergeExternalLateJoiners,
} from './gameFlowHelpers';
import type { StrokeStream } from './strokeStream';
import type {
  FastestDrawingRecord,
  FastestGuessRecord,
  GamePhase,
  GameStateSnapshot,
  PendingWinningGuess,
  PlayerMeta,
} from './types';

interface UseGameEventListenerParams {
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  currentPlayerId: string;
  isTeamMode: boolean;
  teamAssignments: TeamAssignments | null;
  myTeam: TeamId | null;
  opposingTeam: TeamId | null;
  getMyActiveDrawerId: (drawerId: string, teamDrawers: TeamDrawers | null) => string;
  getPlayerMeta: (playerId: string) => PlayerMeta;
  requestSync: (forTurnIndex: number, force?: boolean) => void;
  requestRivalSync: (forTurnIndex: number, force?: boolean) => void;
  sendSync: (targetId?: string) => void;
  emitTurnEnd: (
    forTurnIndex: number,
    reason: TurnEndReason,
    word: string | null,
    winner?: TurnWinner,
  ) => void;
  ensureLateJoinersInitialized: (candidateIds: readonly string[]) => void;
  recordUsedWords: (words: readonly (string | null | undefined)[]) => void;
  markAwaitingFollowUp: () => void;
  stateRef: MutableRefObject<GameStateSnapshot>;
  isHostRef: MutableRefObject<boolean>;
  playersRef: MutableRefObject<Player[]>;
  scoresRef: MutableRefObject<ScoreBoard>;
  teamScoresRef: MutableRefObject<TeamScores>;
  drawCountsRef: MutableRefObject<DrawCounts>;
  usedWordsRef: MutableRefObject<string[]>;
  fastestGuessRef: MutableRefObject<FastestGuessRecord | null>;
  fastestDrawingRef: MutableRefObject<FastestDrawingRecord | null>;
  playSoundRef: MutableRefObject<SoundControls['play'] | undefined>;
  turnEndedSentRef: MutableRefObject<number>;
  turnEndAppliedRef: MutableRefObject<number>;
  seenGuessIdsRef: MutableRefObject<Set<string>>;
  pendingWinningGuessRef: MutableRefObject<PendingWinningGuess | null>;
  nearMissIdsRef: MutableRefObject<Set<string>>;
  lastSubmittedGuessAtRef: MutableRefObject<number>;
  lastWrongGuessAtByPlayerRef: MutableRefObject<Map<string, number>>;
  drawerStrokesRef: MutableRefObject<DrawStroke[]>;
  liveStrokeStream: StrokeStream;
  rivalStrokeStream: StrokeStream;
  gameStateReceivedRef: MutableRefObject<boolean>;
  skipYourTurnSoundForTurnRef: MutableRefObject<number>;
  setPhase: Dispatch<SetStateAction<GamePhase>>;
  setTurnIndex: Dispatch<SetStateAction<number>>;
  setRound: Dispatch<SetStateAction<number>>;
  setDrawerId: Dispatch<SetStateAction<string>>;
  setTeamDrawers: Dispatch<SetStateAction<TeamDrawers | null>>;
  setTeamIntroSecondsLeft: Dispatch<SetStateAction<number>>;
  setSecretWord: Dispatch<SetStateAction<string>>;
  setDrawingSecondsLeft: Dispatch<SetStateAction<number>>;
  setRestoredDrawerStrokes: Dispatch<SetStateAction<DrawStroke[]>>;
  setGuesses: Dispatch<SetStateAction<GuessItem[]>>;
  setRecentWrongAttempts: Dispatch<SetStateAction<string[]>>;
  setTurnEndReason: Dispatch<SetStateAction<TurnEndReason>>;
  setRevealedWord: Dispatch<SetStateAction<string | null>>;
  setWinnerName: Dispatch<SetStateAction<string | null>>;
  setWinnerTeamId: Dispatch<SetStateAction<TeamId | null>>;
  setWinnerTeamPoints: Dispatch<SetStateAction<number>>;
  setLeftDrawerName: Dispatch<SetStateAction<string | null>>;
  setAnnouncement: Dispatch<SetStateAction<Announcement | null>>;
  setTurnEarnedPoints: Dispatch<SetStateAction<TurnEarnedItem[]>>;
  setScores: Dispatch<SetStateAction<ScoreBoard>>;
  setTeamScores: Dispatch<SetStateAction<TeamScores>>;
  setDrawCounts: Dispatch<SetStateAction<DrawCounts>>;
  setFastestGuess: Dispatch<SetStateAction<FastestGuessRecord | null>>;
  setFastestDrawing: Dispatch<SetStateAction<FastestDrawingRecord | null>>;
}

/**
 * Subscribes once to `GameBroadcastEvent` and dispatches each wire event to a focused handler.
 * All handlers read synchronous refs so the listener never drops events across re-renders.
 */
export function useGameEventListener(params: UseGameEventListenerParams): void {
  const {
    subscribeGameEvents,
    sendGameEvent,
    currentPlayerId,
    isTeamMode,
    teamAssignments,
    myTeam,
    opposingTeam,
    getMyActiveDrawerId,
    getPlayerMeta,
    requestSync,
    requestRivalSync,
    sendSync,
    emitTurnEnd,
    ensureLateJoinersInitialized,
    recordUsedWords,
    markAwaitingFollowUp,
    stateRef,
    isHostRef,
    playersRef,
    scoresRef,
    teamScoresRef,
    drawCountsRef,
    usedWordsRef,
    fastestGuessRef,
    fastestDrawingRef,
    playSoundRef,
    turnEndedSentRef,
    turnEndAppliedRef,
    seenGuessIdsRef,
    pendingWinningGuessRef,
    nearMissIdsRef,
    lastSubmittedGuessAtRef,
    lastWrongGuessAtByPlayerRef,
    drawerStrokesRef,
    liveStrokeStream,
    rivalStrokeStream,
    gameStateReceivedRef,
    skipYourTurnSoundForTurnRef,
    setPhase,
    setTurnIndex,
    setRound,
    setDrawerId,
    setTeamDrawers,
    setTeamIntroSecondsLeft,
    setSecretWord,
    setDrawingSecondsLeft,
    setRestoredDrawerStrokes,
    setGuesses,
    setRecentWrongAttempts,
    setTurnEndReason,
    setRevealedWord,
    setWinnerName,
    setWinnerTeamId,
    setWinnerTeamPoints,
    setLeftDrawerName,
    setAnnouncement,
    setTurnEarnedPoints,
    setScores,
    setTeamScores,
    setDrawCounts,
    setFastestGuess,
    setFastestDrawing,
  } = params;

  useEffect(() => {
    const resetTurnGuessState = () => {
      seenGuessIdsRef.current.clear();
      pendingWinningGuessRef.current = null;
      nearMissIdsRef.current.clear();
      lastSubmittedGuessAtRef.current = 0;
      lastWrongGuessAtByPlayerRef.current.clear();
    };

    const handleWordSelected = (
      event: Extract<GameBroadcastEvent, { type: 'turn:word_selected' }>,
      current: GameStateSnapshot,
    ) => {
      if (
        event.turnIndex !== current.turnIndex ||
        current.phase !== 'choosing' ||
        event.drawerId !== current.drawerId
      ) {
        return;
      }
      drawerStrokesRef.current = [];
      liveStrokeStream.clear();
      nearMissIdsRef.current.clear();
      lastSubmittedGuessAtRef.current = 0;
      lastWrongGuessAtByPlayerRef.current.clear();
      recordUsedWords([event.word]);
      setSecretWord(event.word);
      setRestoredDrawerStrokes([]);
      setGuesses([]);
      setRecentWrongAttempts([]);
      setTurnEarnedPoints([]);
      setDrawingSecondsLeft(DEFAULT_TURN_DURATION);
      setPhase('drawing');
      stateRef.current = {
        ...current,
        phase: 'drawing',
        secretWord: event.word,
        drawingSecondsLeft: DEFAULT_TURN_DURATION,
      };
    };

    const handleGuess = (
      event: Extract<GameBroadcastEvent, { type: 'turn:guess' }>,
      current: GameStateSnapshot,
    ) => {
      if (event.turnIndex !== current.turnIndex || current.phase !== 'drawing') return;

      if (event.isCorrect) {
        if (!isHostRef.current) {
          if (
            !pendingWinningGuessRef.current ||
            pendingWinningGuessRef.current.turnIndex !== current.turnIndex
          ) {
            pendingWinningGuessRef.current = {
              turnIndex: current.turnIndex,
              playerId: event.playerId,
              playerName: event.playerName,
              teamId: event.teamId,
            };
          }
          return;
        }
        const winner = buildTurnWinnerFromGuess({
          isTeamMode,
          teamAssignments,
          teamDrawers: current.teamDrawers,
          drawerId: current.drawerId,
          drawingSecondsLeft: current.drawingSecondsLeft,
          playerId: event.playerId,
          playerName: event.playerName,
          eventTeamId: event.teamId,
        });
        if (!winner) return;
        pendingWinningGuessRef.current = null;
        emitTurnEnd(current.turnIndex, 'word_guessed', current.secretWord || null, winner);
        return;
      }

      if (seenGuessIdsRef.current.has(event.guessId)) return;
      seenGuessIdsRef.current.add(event.guessId);

      const isOwn = event.playerId === currentPlayerId;
      const displayName = isOwn ? 'Tú' : event.playerName;

      if (isTeamMode) {
        const guessTeam = event.teamId ?? teamAssignments?.[event.playerId];
        if (guessTeam !== myTeam) return;
      }

      const now = Date.now();
      const lastAcceptedAt = lastWrongGuessAtByPlayerRef.current.get(event.playerId);
      if (
        lastAcceptedAt !== undefined &&
        now - lastAcceptedAt < GUESS_RECEIVE_MIN_INTERVAL_MS
      ) {
        return;
      }
      lastWrongGuessAtByPlayerRef.current.set(event.playerId, now);

      const isClose = isCloseGuess(event.text, current.secretWord);
      if (!isTeamMode && isClose) nearMissIdsRef.current.add(event.playerId);
      const close = isOwn && isClose;
      if (close) playSoundRef.current?.('close_guess');
      setGuesses((prev) => [
        ...prev,
        {
          id: event.guessId,
          playerName: displayName,
          text: event.text,
          status: close ? 'close' : 'normal',
          isOwn,
        },
      ]);
      setRecentWrongAttempts((prev) => [...prev.slice(-3), event.text]);
    };

    const handleTurnEnd = (
      event: Extract<GameBroadcastEvent, { type: 'turn:end' }>,
      current: GameStateSnapshot,
    ) => {
      if (
        event.turnIndex !== current.turnIndex ||
        current.phase === 'reveal' ||
        current.phase === 'turn-end' ||
        current.phase === 'results'
      ) {
        return;
      }
      if (turnEndAppliedRef.current >= event.turnIndex) return;
      turnEndAppliedRef.current = event.turnIndex;
      turnEndedSentRef.current = Math.max(turnEndedSentRef.current, event.turnIndex);
      pendingWinningGuessRef.current = null;
      const wasRejoining = current.phase === 'rejoining';

      setTurnEndReason(event.reason);
      setRevealedWord(event.secretWord);
      recordUsedWords([event.secretWord]);
      scoresRef.current = event.scores;
      setScores(event.scores);
      drawCountsRef.current = event.drawCounts;
      setDrawCounts(event.drawCounts);
      if (isTeamMode && event.teamScores) {
        teamScoresRef.current = event.teamScores;
        setTeamScores(event.teamScores);
      }

      const nearMissItems: TurnEarnedItem[] = isTeamMode
        ? []
        : (event.nearMissIds ?? []).map((id) => {
            const meta = getPlayerMeta(id);
            return {
              playerId: id,
              playerName: meta.nickname,
              colorIndex: meta.colorIndex,
              points: NEAR_MISS_POINTS,
              role: 'near_miss',
            };
          });

      if (event.reason === 'time_up') {
        setWinnerName(null);
        setWinnerTeamId(null);
        setWinnerTeamPoints(0);
        setLeftDrawerName(null);
        setAnnouncement({ kind: 'time_up', word: event.secretWord ?? current.secretWord });
        setDrawingSecondsLeft(0);
        setTurnEarnedPoints(nearMissItems);
        setGuesses((prev) => [
          ...prev,
          {
            id: `timeout-${event.turnIndex}`,
            playerName: '',
            text: event.secretWord ?? current.secretWord,
            status: 'timeout',
          },
        ]);
        setPhase('reveal');
        stateRef.current = { ...current, phase: 'reveal', drawingSecondsLeft: 0 };
        if (!wasRejoining) playSoundRef.current?.('time_up');
        return;
      }

      const winner = event.reason === 'word_guessed' ? event.winner : undefined;
      if (!winner) {
        setWinnerName(null);
        setWinnerTeamId(null);
        setWinnerTeamPoints(0);
        setTurnEarnedPoints([]);
        if (event.reason === 'drawer_left') {
          const presentIds = new Set(playersRef.current.map((p) => p.id));
          const missingId = findMissingTurnPlayerId({
            isTeamMode,
            drawerId: current.drawerId,
            teamDrawers: current.teamDrawers,
            teamAssignments,
            knownPlayerIds: Object.keys(event.scores),
            presentIds,
          });
          setLeftDrawerName(
            missingId ? getPlayerMeta(missingId).nickname : isTeamMode ? 'Un jugador' : null,
          );
        } else {
          setLeftDrawerName(null);
        }
        setAnnouncement(null);
        setPhase('turn-end');
        stateRef.current = { ...current, phase: 'turn-end' };
        if (!wasRejoining && event.reason === 'word_timeout') {
          playSoundRef.current?.('time_up');
        }
        return;
      }

      const guesserMeta = getPlayerMeta(winner.playerId);
      const winnerDisplayName = guesserMeta.nickname || winner.playerName;
      const isOwn = winner.playerId === currentPlayerId;
      const word = event.secretWord ?? current.secretWord;

      const updateFastestRecords = (drawerName: string) => {
        setFastestGuess((prev) =>
          !prev || winner.elapsedSeconds < prev.seconds
            ? { playerName: winnerDisplayName, seconds: winner.elapsedSeconds }
            : prev,
        );
        if (word) {
          setFastestDrawing((prev) =>
            !prev || winner.elapsedSeconds < prev.seconds
              ? { drawerName, word, seconds: winner.elapsedSeconds }
              : prev,
          );
        }
      };

      if (isTeamMode && winner.teamId) {
        const winTeam = winner.teamId;
        const isOwnTeam = winTeam === myTeam;
        const winDrawerId = current.teamDrawers?.[winTeam] ?? current.drawerId;
        const winDrawerMeta = getPlayerMeta(winDrawerId);

        setWinnerTeamId(winTeam);
        setWinnerTeamPoints(winner.points);
        setLeftDrawerName(null);
        setTurnEarnedPoints([]);
        updateFastestRecords(winDrawerMeta.nickname);

        setGuesses((prev) => [
          ...prev,
          {
            id: `winner-${event.turnIndex}`,
            playerName: isOwn ? 'Tú' : winnerDisplayName,
            text: word,
            status: 'correct',
            points: winner.points,
            isOwn,
            winnerTeamId: winTeam,
            isOwnTeam,
          },
        ]);
        setWinnerName(winnerDisplayName);
        setAnnouncement({
          kind: 'guessed',
          winnerName: winnerDisplayName,
          isOwn,
          word,
          winnerTeamId: winTeam,
          isOwnTeam,
        });
        setPhase('reveal');
        stateRef.current = { ...current, phase: 'reveal' };
        if (!wasRejoining) {
          playSoundRef.current?.(isOwnTeam ? 'word_guessed_own' : 'word_guessed_other');
        }
        return;
      }

      const activeDrawerId = current.drawerId;
      const drawerMeta = getPlayerMeta(activeDrawerId);

      setTurnEarnedPoints([
        {
          playerId: winner.playerId,
          playerName: guesserMeta.nickname,
          colorIndex: guesserMeta.colorIndex,
          points: winner.points,
          role: 'guesser',
        },
        {
          playerId: activeDrawerId,
          playerName: drawerMeta.nickname,
          colorIndex: drawerMeta.colorIndex,
          points: winner.drawerPoints,
          role: 'drawer',
        },
        ...nearMissItems,
      ]);
      updateFastestRecords(drawerMeta.nickname);

      setGuesses((prev) => [
        ...prev,
        {
          id: `winner-${event.turnIndex}`,
          playerName: isOwn ? 'Tú' : winnerDisplayName,
          text: word,
          status: 'correct',
          points: winner.points,
          isOwn,
        },
      ]);
      setWinnerName(winnerDisplayName);
      setAnnouncement({ kind: 'guessed', winnerName: winnerDisplayName, isOwn, word });
      setPhase('reveal');
      stateRef.current = { ...current, phase: 'reveal' };
      if (!wasRejoining) {
        const isOwnOrDrawer =
          winner.playerId === currentPlayerId || activeDrawerId === currentPlayerId;
        playSoundRef.current?.(isOwnOrDrawer ? 'word_guessed_own' : 'word_guessed_other');
      }
    };

    const handleTurnNext = (
      event: Extract<GameBroadcastEvent, { type: 'turn:next' }>,
      current: GameStateSnapshot,
    ) => {
      if (event.turnIndex <= current.turnIndex) return;
      resetTurnGuessState();
      drawerStrokesRef.current = [];
      liveStrokeStream.clear();
      rivalStrokeStream.clear();
      scoresRef.current = event.scores;
      drawCountsRef.current = event.drawCounts;
      if (isTeamMode && event.teamScores) {
        teamScoresRef.current = event.teamScores;
        setTeamScores(event.teamScores);
      }
      setTurnIndex(event.turnIndex);
      setRound(event.round);
      setScores(event.scores);
      setDrawCounts(event.drawCounts);
      setRevealedWord(null);
      setWinnerName(null);
      setWinnerTeamId(null);
      setWinnerTeamPoints(0);
      setLeftDrawerName(null);
      setAnnouncement(null);
      setRestoredDrawerStrokes([]);
      setGuesses([]);
      setRecentWrongAttempts([]);
      setTurnEarnedPoints([]);
      setDrawingSecondsLeft(DEFAULT_TURN_DURATION);

      if (isTeamMode && event.teamDrawers) {
        const nextWord = event.secretWord ?? '';
        recordUsedWords([nextWord]);
        setTeamDrawers(event.teamDrawers);
        setDrawerId(event.teamDrawers.blue);
        setSecretWord(nextWord);
        setPhase('drawing');
        stateRef.current = {
          ...current,
          phase: 'drawing',
          turnIndex: event.turnIndex,
          round: event.round,
          drawerId: event.teamDrawers.blue,
          teamDrawers: event.teamDrawers,
          secretWord: nextWord,
          drawingSecondsLeft: DEFAULT_TURN_DURATION,
        };
        return;
      }

      setDrawerId(event.drawerId);
      setSecretWord('');
      setPhase('choosing');
      stateRef.current = {
        ...current,
        phase: 'choosing',
        turnIndex: event.turnIndex,
        round: event.round,
        drawerId: event.drawerId,
        secretWord: '',
        drawingSecondsLeft: DEFAULT_TURN_DURATION,
      };
    };

    const handleGameFinish = (
      event: Extract<GameBroadcastEvent, { type: 'game:finish' }>,
      current: GameStateSnapshot,
    ) => {
      const shouldPlayFinish = current.phase !== 'rejoining' && current.phase !== 'results';
      scoresRef.current = event.scores;
      drawCountsRef.current = event.drawCounts;
      setScores(event.scores);
      setDrawCounts(event.drawCounts);
      if (isTeamMode && event.teamScores) {
        teamScoresRef.current = event.teamScores;
        setTeamScores(event.teamScores);
      }
      rivalStrokeStream.clear();
      setRestoredDrawerStrokes([]);
      setPhase('results');
      stateRef.current = { ...current, phase: 'results' };
      if (shouldPlayFinish) {
        playSoundRef.current?.('game_finish');
      }
    };

    const handleGameStateRequest = (
      event: Extract<GameBroadcastEvent, { type: 'game:state_request' }>,
      current: GameStateSnapshot,
    ) => {
      if (!isHostRef.current || event.requesterId === currentPlayerId) return;
      if (current.phase === 'rejoining') return;
      if (!isTeamMode) {
        ensureLateJoinersInitialized([event.requesterId]);
      }
      sendGameEvent({
        type: 'game:state',
        targetId: event.requesterId,
        turnIndex: current.turnIndex,
        round: current.round,
        drawerId: current.drawerId,
        phase: current.phase,
        secretWord: current.secretWord,
        ...(current.phase === 'drawing'
          ? { secondsLeft: current.drawingSecondsLeft }
          : current.phase === 'team-intro'
            ? { secondsLeft: current.teamIntroSecondsLeft }
            : {}),
        scores: scoresRef.current,
        drawCounts: drawCountsRef.current,
        fastestGuess: fastestGuessRef.current,
        fastestDrawing: fastestDrawingRef.current,
        usedWords: usedWordsRef.current,
        ...(isTeamMode && current.teamDrawers ? { teamDrawers: current.teamDrawers } : {}),
        ...(isTeamMode ? { teamScores: teamScoresRef.current } : {}),
      });
    };

    const handleGameState = (
      event: Extract<GameBroadcastEvent, { type: 'game:state' }>,
      current: GameStateSnapshot,
    ) => {
      if (event.targetId !== currentPlayerId) {
        if (current.phase === 'rejoining' || event.turnIndex < current.turnIndex) return;
        recordUsedWords([...(event.usedWords ?? []), event.secretWord]);
        const merged = mergeExternalLateJoiners(
          drawCountsRef.current,
          scoresRef.current,
          event.drawCounts,
          event.scores,
        );
        if (merged.drawCounts) {
          drawCountsRef.current = merged.drawCounts;
          setDrawCounts(merged.drawCounts);
        }
        if (merged.scores) {
          scoresRef.current = merged.scores;
          setScores(merged.scores);
        }
        return;
      }

      if (current.phase !== 'rejoining') {
        if (gameStateReceivedRef.current || event.turnIndex < current.turnIndex) return;

        const sameTurnAndPhase =
          event.turnIndex === current.turnIndex && event.phase === current.phase;
        const alreadyAheadInEnding =
          event.turnIndex === current.turnIndex &&
          ((current.phase === 'turn-end' && event.phase === 'reveal') ||
            current.phase === 'results');

        if (sameTurnAndPhase || alreadyAheadInEnding) {
          gameStateReceivedRef.current = true;
          recordUsedWords([...(event.usedWords ?? []), event.secretWord]);

          if (turnEndAppliedRef.current < event.turnIndex && current.phase !== 'results') {
            scoresRef.current = event.scores;
            drawCountsRef.current = event.drawCounts;
            setScores(event.scores);
            setDrawCounts(event.drawCounts);
            if (isTeamMode && event.teamScores) {
              teamScoresRef.current = event.teamScores;
              setTeamScores(event.teamScores);
            }
          }
          if (isTeamMode && event.teamDrawers && event.turnIndex === current.turnIndex) {
            setTeamDrawers(event.teamDrawers);
            setDrawerId(event.teamDrawers.blue);
            stateRef.current = {
              ...stateRef.current,
              drawerId: event.teamDrawers.blue,
              teamDrawers: event.teamDrawers,
            };
          }
          if (
            event.phase === 'drawing' &&
            typeof event.secondsLeft === 'number' &&
            Math.abs(event.secondsLeft - current.drawingSecondsLeft) > 2
          ) {
            const nextSec = clampRejoinSeconds(
              event.secondsLeft,
              current.drawingSecondsLeft,
              0,
              DEFAULT_TURN_DURATION,
            );
            setDrawingSecondsLeft(nextSec);
            stateRef.current = { ...stateRef.current, drawingSecondsLeft: nextSec };
          }
          if (event.phase === 'drawing') {
            const activeDrawer = getMyActiveDrawerId(
              stateRef.current.drawerId,
              stateRef.current.teamDrawers,
            );
            if (activeDrawer === currentPlayerId) {
              sendSync();
            } else {
              requestSync(event.turnIndex, true);
            }
            if (isTeamMode && opposingTeam) {
              requestRivalSync(event.turnIndex, true);
            }
          }
          if (event.fastestGuess) {
            setFastestGuess((prev) =>
              !prev || event.fastestGuess!.seconds < prev.seconds ? event.fastestGuess : prev,
            );
          }
          if (event.fastestDrawing) {
            setFastestDrawing((prev) =>
              !prev || event.fastestDrawing!.seconds < prev.seconds ? event.fastestDrawing : prev,
            );
          }
          return;
        }
        // Si durante un microcorte cambió el turno o la fase, aplicamos la transición completa abajo.
      }

      if (event.turnIndex < current.turnIndex) return;
      const wasRejoiningScreen = current.phase === 'rejoining';
      gameStateReceivedRef.current = true;
      recordUsedWords([...(event.usedWords ?? []), event.secretWord]);

      scoresRef.current = event.scores;
      drawCountsRef.current = event.drawCounts;
      setScores(event.scores);
      setDrawCounts(event.drawCounts);
      if (isTeamMode && event.teamScores) {
        teamScoresRef.current = event.teamScores;
        setTeamScores(event.teamScores);
      }
      setFastestGuess(event.fastestGuess);
      setFastestDrawing(event.fastestDrawing);

      const nextTeamDrawers = isTeamMode
        ? (event.teamDrawers ?? current.teamDrawers)
        : current.teamDrawers;

      if (event.phase === 'results') {
        drawerStrokesRef.current = [];
        rivalStrokeStream.clear();
        setRestoredDrawerStrokes([]);
        setPhase('results');
        stateRef.current = { ...current, phase: 'results', teamDrawers: nextTeamDrawers };
        return;
      }

      const isSameTurn = event.turnIndex === current.turnIndex;
      const activeDrawerForMe = getMyActiveDrawerId(event.drawerId, nextTeamDrawers);
      const isResumingOwnDrawing =
        event.phase === 'drawing' && activeDrawerForMe === currentPlayerId;

      if (!isSameTurn) {
        resetTurnGuessState();
        setGuesses([]);
        setRecentWrongAttempts([]);
        setTurnEarnedPoints([]);
      }
      if (!isSameTurn || !isResumingOwnDrawing) {
        drawerStrokesRef.current = [];
        setRestoredDrawerStrokes([]);
      }
      liveStrokeStream.clear();
      rivalStrokeStream.clear();
      setTurnIndex(event.turnIndex);
      setRound(event.round);
      setDrawerId(event.drawerId);
      if (isTeamMode && nextTeamDrawers) {
        setTeamDrawers(nextTeamDrawers);
      }
      setRevealedWord(null);
      setWinnerName(null);
      setWinnerTeamId(null);
      setWinnerTeamPoints(0);
      setLeftDrawerName(null);
      const nextState = {
        ...current,
        turnIndex: event.turnIndex,
        round: event.round,
        drawerId: event.drawerId,
        teamDrawers: nextTeamDrawers,
      };

      if (event.phase === 'team-intro') {
        const nextIntroSeconds = clampRejoinSeconds(
          event.secondsLeft,
          TEAM_INTRO_SECONDS,
          1,
          TEAM_INTRO_SECONDS,
        );
        setSecretWord(event.secretWord);
        setTeamIntroSecondsLeft(nextIntroSeconds);
        setDrawingSecondsLeft(DEFAULT_TURN_DURATION);
        setPhase('team-intro');
        stateRef.current = {
          ...nextState,
          phase: 'team-intro',
          secretWord: event.secretWord,
          teamIntroSecondsLeft: nextIntroSeconds,
          drawingSecondsLeft: DEFAULT_TURN_DURATION,
        };
        return;
      }

      if (event.phase === 'choosing') {
        setSecretWord('');
        setDrawingSecondsLeft(DEFAULT_TURN_DURATION);
        setPhase('choosing');
        stateRef.current = { ...nextState, phase: 'choosing', secretWord: '' };
        return;
      }

      if (event.phase === 'drawing') {
        if (isResumingOwnDrawing) {
          skipYourTurnSoundForTurnRef.current = event.turnIndex;
          const nextSecondsLeft = clampRejoinSeconds(
            event.secondsLeft,
            isSameTurn ? current.drawingSecondsLeft : DEFAULT_TURN_DURATION,
            0,
            DEFAULT_TURN_DURATION,
          );
          const preservedStrokes = isSameTurn
            ? drawerStrokesRef.current.map((s) => ({ ...s, points: [...s.points] }))
            : [];
          setRestoredDrawerStrokes(preservedStrokes);
          setSecretWord(event.secretWord);
          setDrawingSecondsLeft(nextSecondsLeft);
          setPhase('drawing');
          stateRef.current = {
            ...nextState,
            phase: 'drawing',
            secretWord: event.secretWord,
            drawingSecondsLeft: nextSecondsLeft,
          };
          sendSync();
          if (isTeamMode && opposingTeam) {
            requestRivalSync(event.turnIndex, true);
          }
          return;
        }

        setSecretWord(event.secretWord);
        if (wasRejoiningScreen) {
          markAwaitingFollowUp();
          stateRef.current = { ...nextState, secretWord: event.secretWord };
        } else {
          const nextSecondsLeft = clampRejoinSeconds(
            event.secondsLeft,
            DEFAULT_TURN_DURATION,
            0,
            DEFAULT_TURN_DURATION,
          );
          setDrawingSecondsLeft(nextSecondsLeft);
          setPhase('drawing');
          stateRef.current = {
            ...nextState,
            phase: 'drawing',
            secretWord: event.secretWord,
            drawingSecondsLeft: nextSecondsLeft,
          };
        }
        requestSync(event.turnIndex, true);
        if (isTeamMode && opposingTeam) {
          requestRivalSync(event.turnIndex, true);
        }
        return;
      }

      // reveal / turn-end: wait here for the next `turn:next`
      turnEndAppliedRef.current = Math.max(turnEndAppliedRef.current, event.turnIndex);
      turnEndedSentRef.current = Math.max(turnEndedSentRef.current, event.turnIndex);
      if (wasRejoiningScreen) {
        markAwaitingFollowUp();
        stateRef.current = nextState;
      } else {
        setRevealedWord(event.secretWord || null);
        setPhase('turn-end');
        stateRef.current = { ...nextState, phase: 'turn-end' };
      }
    };

    const handleTurnSync = (
      event: Extract<GameBroadcastEvent, { type: 'turn:sync' }>,
      current: GameStateSnapshot,
    ) => {
      if (event.senderId === currentPlayerId) return;

      // SPEC 27: trazos del equipo contrario — nunca altera fase, reloj, palabra ni lienzo propio.
      if (isTeamMode && opposingTeam && event.teamId === opposingTeam) {
        if (event.turnIndex !== current.turnIndex) return;
        const isForMe = !event.targetId || event.targetId === currentPlayerId;
        const canAcceptDuringRejoin =
          current.phase === 'rejoining' &&
          gameStateReceivedRef.current &&
          turnEndAppliedRef.current < event.turnIndex &&
          Boolean(event.strokes && isForMe);
        if (current.phase !== 'drawing' && !canAcceptDuringRejoin) return;

        if (event.strokes) {
          if (!isForMe) return;
          rivalStrokeStream.replace(event.strokes);
          return;
        }
        if (current.phase === 'drawing' && event.strokeCount !== rivalStrokeStream.getCount()) {
          requestRivalSync(event.turnIndex);
        }
        return;
      }

      if (isTeamMode && event.teamId !== myTeam) return;
      if (event.turnIndex < current.turnIndex) return;
      const sameTurn = event.turnIndex === current.turnIndex;
      if (
        sameTurn &&
        (current.phase === 'reveal' || current.phase === 'turn-end' || current.phase === 'results')
      ) {
        return;
      }

      if (event.word) {
        recordUsedWords([event.word]);
      }

      const needsAdopt = !sameTurn || current.phase !== 'drawing';
      const isForMe = !event.targetId || event.targetId === currentPlayerId;

      if (needsAdopt) {
        if (current.phase === 'rejoining') {
          skipYourTurnSoundForTurnRef.current = event.turnIndex;
        }
        if (!sameTurn) {
          resetTurnGuessState();
          rivalStrokeStream.clear();
          setGuesses([]);
          setRecentWrongAttempts([]);
          setTurnEarnedPoints([]);
        }
        const strokes = isForMe && event.strokes ? event.strokes : [];
        liveStrokeStream.replace(strokes);
        drawerStrokesRef.current = [];
        setRestoredDrawerStrokes([]);
        setTurnIndex(event.turnIndex);
        setRound(event.round);
        const nextTeamDrawers =
          isTeamMode && current.teamDrawers && myTeam
            ? { ...current.teamDrawers, [myTeam]: event.drawerId }
            : current.teamDrawers;
        if (isTeamMode && nextTeamDrawers) {
          setTeamDrawers(nextTeamDrawers);
        } else {
          setDrawerId(event.drawerId);
        }
        setSecretWord(event.word);
        setRevealedWord(null);
        setDrawingSecondsLeft(event.secondsLeft);
        setPhase('drawing');
        stateRef.current = {
          ...current,
          phase: 'drawing',
          turnIndex: event.turnIndex,
          round: event.round,
          drawerId: isTeamMode ? current.drawerId : event.drawerId,
          teamDrawers: nextTeamDrawers,
          secretWord: event.word,
          drawingSecondsLeft: event.secondsLeft,
        };
        if (!sameTurn && !isHostRef.current && gameStateReceivedRef.current) {
          gameStateReceivedRef.current = false;
          sendGameEvent({ type: 'game:state_request', requesterId: currentPlayerId });
        }
        if (liveStrokeStream.getCount() !== event.strokeCount) {
          requestSync(event.turnIndex, true);
        }
        if (isTeamMode && opposingTeam && rivalStrokeStream.getCount() === 0) {
          requestRivalSync(event.turnIndex);
        }
        return;
      }

      if (!isHostRef.current && Math.abs(event.secondsLeft - current.drawingSecondsLeft) > 2) {
        setDrawingSecondsLeft(event.secondsLeft);
        stateRef.current = { ...current, drawingSecondsLeft: event.secondsLeft };
      }
      if (event.strokes) {
        if (!isForMe) return;
        liveStrokeStream.replace(event.strokes);
        return;
      }
      if (event.strokeCount !== liveStrokeStream.getCount()) {
        requestSync(event.turnIndex);
      }
    };

    const handleDrawEvent = (
      event: Extract<
        GameBroadcastEvent,
        {
          type:
            | 'draw:stroke_start'
            | 'draw:stroke_points'
            | 'draw:stroke_end'
            | 'draw:undo'
            | 'draw:clear';
        }
      >,
      current: GameStateSnapshot,
    ) => {
      if (event.senderId === currentPlayerId) return;

      // SPEC 27: trazos en vivo del equipo contrario (adivinadores y dibujante)
      if (isTeamMode && opposingTeam && event.teamId === opposingTeam) {
        if (current.phase !== 'drawing' || event.turnIndex !== current.turnIndex) return;
        if (event.type === 'draw:stroke_start') {
          rivalStrokeStream.startStroke({
            id: event.strokeId,
            color: event.color,
            sizeRatio: event.sizeRatio,
            points: [event.point],
          });
        } else if (event.type === 'draw:stroke_points') {
          if (!rivalStrokeStream.appendPoints(event.strokeId, event.points)) {
            requestRivalSync(event.turnIndex);
          }
        } else if (event.type === 'draw:undo') {
          rivalStrokeStream.undo();
        } else if (event.type === 'draw:clear') {
          rivalStrokeStream.clear();
        }
        return;
      }

      if (isTeamMode && event.teamId !== myTeam) return;
      if (event.turnIndex < current.turnIndex) return;
      if (event.turnIndex > current.turnIndex || current.phase !== 'drawing') {
        const sameTurnEnded =
          event.turnIndex === current.turnIndex &&
          (current.phase === 'reveal' ||
            current.phase === 'turn-end' ||
            current.phase === 'results');
        if (!sameTurnEnded) requestSync(event.turnIndex);
        return;
      }

      if (event.type === 'draw:stroke_start') {
        liveStrokeStream.startStroke({
          id: event.strokeId,
          color: event.color,
          sizeRatio: event.sizeRatio,
          points: [event.point],
        });
      } else if (event.type === 'draw:stroke_points') {
        if (!liveStrokeStream.appendPoints(event.strokeId, event.points)) {
          requestSync(event.turnIndex);
        }
      } else if (event.type === 'draw:undo') {
        liveStrokeStream.undo();
      } else if (event.type === 'draw:clear') {
        liveStrokeStream.clear();
      }
    };

    return subscribeGameEvents((event) => {
      const current = stateRef.current;

      switch (event.type) {
        case 'turn:word_selected':
          handleWordSelected(event, current);
          return;
        case 'turn:word_timeout':
          if (
            isHostRef.current &&
            event.turnIndex === current.turnIndex &&
            current.phase === 'choosing' &&
            event.drawerId === current.drawerId
          ) {
            emitTurnEnd(current.turnIndex, 'word_timeout', null);
          }
          return;
        case 'turn:guess':
          handleGuess(event, current);
          return;
        case 'turn:end':
          handleTurnEnd(event, current);
          return;
        case 'turn:next':
          handleTurnNext(event, current);
          return;
        case 'game:finish':
          handleGameFinish(event, current);
          return;
        case 'game:state_request':
          handleGameStateRequest(event, current);
          return;
        case 'game:state':
          handleGameState(event, current);
          return;
        case 'turn:sync_request': {
          if (event.requesterId === currentPlayerId) return;
          if (isTeamMode && event.teamId !== myTeam) return;
          const myActiveDrawerId = getMyActiveDrawerId(current.drawerId, current.teamDrawers);
          if (current.phase !== 'drawing' || myActiveDrawerId !== currentPlayerId) return;
          if (event.turnIndex > current.turnIndex) return;
          sendSync(event.requesterId);
          return;
        }
        case 'turn:sync':
          handleTurnSync(event, current);
          return;
        case 'draw:stroke_start':
        case 'draw:stroke_points':
        case 'draw:stroke_end':
        case 'draw:undo':
        case 'draw:clear':
          handleDrawEvent(event, current);
          return;
      }
    });
  }, [
    subscribeGameEvents,
    sendGameEvent,
    currentPlayerId,
    isTeamMode,
    teamAssignments,
    myTeam,
    opposingTeam,
    getMyActiveDrawerId,
    getPlayerMeta,
    requestSync,
    requestRivalSync,
    sendSync,
    emitTurnEnd,
    ensureLateJoinersInitialized,
    recordUsedWords,
    markAwaitingFollowUp,
    stateRef,
    isHostRef,
    playersRef,
    scoresRef,
    teamScoresRef,
    drawCountsRef,
    usedWordsRef,
    fastestGuessRef,
    fastestDrawingRef,
    playSoundRef,
    turnEndedSentRef,
    turnEndAppliedRef,
    seenGuessIdsRef,
    pendingWinningGuessRef,
    nearMissIdsRef,
    lastSubmittedGuessAtRef,
    lastWrongGuessAtByPlayerRef,
    drawerStrokesRef,
    liveStrokeStream,
    rivalStrokeStream,
    gameStateReceivedRef,
    skipYourTurnSoundForTurnRef,
    setPhase,
    setTurnIndex,
    setRound,
    setDrawerId,
    setTeamDrawers,
    setTeamIntroSecondsLeft,
    setSecretWord,
    setDrawingSecondsLeft,
    setRestoredDrawerStrokes,
    setGuesses,
    setRecentWrongAttempts,
    setTurnEndReason,
    setRevealedWord,
    setWinnerName,
    setWinnerTeamId,
    setWinnerTeamPoints,
    setLeftDrawerName,
    setAnnouncement,
    setTurnEarnedPoints,
    setScores,
    setTeamScores,
    setDrawCounts,
    setFastestGuess,
    setFastestDrawing,
  ]);
}
