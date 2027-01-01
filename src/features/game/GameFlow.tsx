import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { GuessItem } from '../../components/game/ChatFeed';
import type { Announcement } from '../../components/game/TurnAnnouncement';
import { LazyHowToPlaySheet } from '../../components/overlays/LazyHowToPlaySheet';
import { RoomMenuSheet } from '../../components/overlays/RoomMenuSheet';
import {
  CHOOSE_WORD_SECONDS,
  DEFAULT_TURN_DURATION,
  GUESS_COOLDOWN_MS,
  TEAM_INTRO_SECONDS,
  TURN_SUMMARY_SECONDS,
} from '../../lib/constants';
import { getHintCount, getHintPositions, getVisibleHintCount } from '../../lib/hints';
import { createId } from '../../lib/id';
import {
  applyTurnDrawCount,
  computeLateJoinDrawCount,
  createInitialDrawCounts,
  getPlayerDrawCount,
  normalizeDrawsPerPlayer,
  normalizeTurnOrder,
  projectDrawCountsAfterCurrentTurn,
  selectNextTurn,
} from '../../lib/rounds';
import {
  applyTeamTurnDrawCounts,
  createInitialTeamScores,
  getOpposingTeam,
  getTeamMemberIds,
  selectNextTeamTurn,
} from '../../lib/teams';
import { isCorrectGuess, toWordKey } from '../../lib/text';
import { DrawerCanvasScreen } from '../../screens/game/DrawerCanvasScreen';
import { GuesserScreen } from '../../screens/game/GuesserScreen';
import { RejoiningScreen } from '../../screens/game/RejoiningScreen';
import { ResultsScreen } from '../../screens/game/ResultsScreen';
import { SecretWordScreen } from '../../screens/game/SecretWordScreen';
import { TeamIntroScreen } from '../../screens/game/TeamIntroScreen';
import { TurnSummaryScreen, type TurnEarnedItem } from '../../screens/game/TurnSummaryScreen';
import {
  WaitingForWordScreen,
  type WaitingPlayerRow,
} from '../../screens/game/WaitingForWordScreen';
import type {
  DrawCounts,
  DrawStroke,
  GameMode,
  NormalizedPoint,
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
  applyTurnPoints,
  blurActiveEditableElement,
  buildStandings,
  buildTeamIntroMembers,
  buildTeamResults,
  buildTurnWinnerFromGuess,
  computePlayAgainMode,
  mergeKnownPlayers,
  mergeUsedWords,
  resolvePlayerMeta,
  snapshotStrokes,
} from './gameFlowHelpers';
import type { PlayerScore } from '../../lib/standings';
import { createStrokeStream, type StrokeStream } from './strokeStream';
import {
  SYNC_REQUEST_THROTTLE_MS,
  type FastestDrawingRecord,
  type FastestGuessRecord,
  type GameFlowProps,
  type GameOverlay,
  type GamePhase,
  type GameStateSnapshot,
  type PendingWinningGuess,
  type PlayerMeta,
} from './types';
import { useGameEventListener } from './useGameEventListener';
import { useGameRejoin } from './useGameRejoin';
import { useGameSoundEffects } from './useGameSoundEffects';
import { useGameTimers } from './useGameTimers';

const EMPTY_WAITING_ROWS: WaitingPlayerRow[] = [];
const EMPTY_STANDINGS: PlayerScore[] = [];
const EMPTY_TEAM_INTRO_MEMBERS: ReturnType<typeof buildTeamIntroMembers> = {
  blue: [],
  pink: [],
};

export function GameFlow({
  roomCode,
  players,
  currentPlayerId,
  isHost,
  gameStartConfig,
  isRejoining,
  resyncNonce = 0,
  rejoinMode,
  onRejoinHandled,
  onRetryRejoin,
  sendGameEvent,
  subscribeGameEvents,
  onRestartGame,
  onReturnToLobby,
  onLeaveRoom,
  sound,
}: GameFlowProps) {
  const totalRounds = normalizeDrawsPerPlayer(gameStartConfig?.totalRounds);
  const roundSeed = gameStartConfig?.startedAt ?? 1;
  const gameMode: GameMode =
    gameStartConfig?.gameMode === 'teams' && gameStartConfig.teams ? 'teams' : 'classic';
  const isTeamMode = gameMode === 'teams';
  const teamAssignments: TeamAssignments | null = isTeamMode
    ? (gameStartConfig?.teams ?? null)
    : null;
  const myTeam: TeamId | null =
    isTeamMode && teamAssignments ? (teamAssignments[currentPlayerId] ?? null) : null;
  const opposingTeam: TeamId | null = isTeamMode && myTeam ? getOpposingTeam(myTeam) : null;

  const [initialOrder] = useState<string[]>(() =>
    normalizeTurnOrder(
      gameStartConfig?.turnOrder,
      players.map((p) => p.id),
    ),
  );

  const [initialTeamDrawers] = useState<TeamDrawers | null>(() => {
    if (!isTeamMode || !teamAssignments) return null;
    const blueMembers = getTeamMemberIds(teamAssignments, initialOrder, 'blue');
    const pinkMembers = getTeamMemberIds(teamAssignments, initialOrder, 'pink');
    if (blueMembers.length === 0 || pinkMembers.length === 0) return null;
    return { blue: blueMembers[0], pink: pinkMembers[0] };
  });

  // Preserve stable avatar colors and names even if someone leaves mid-game
  const [knownPlayers, setKnownPlayers] = useState<ReadonlyMap<string, PlayerMeta>>(() =>
    mergeKnownPlayers(new Map(), players),
  );
  const nextKnownPlayers = mergeKnownPlayers(knownPlayers, players);
  if (nextKnownPlayers !== knownPlayers) {
    setKnownPlayers(nextKnownPlayers);
  }

  const playersRef = useRef<Player[]>(players);
  const knownPlayersRef = useRef<ReadonlyMap<string, PlayerMeta>>(nextKnownPlayers);
  useLayoutEffect(() => {
    playersRef.current = players;
    knownPlayersRef.current = nextKnownPlayers;
  }, [players, nextKnownPlayers]);

  /** Stable lookup for event listeners/callbacks so they never re-subscribe on Presence syncs. */
  const getPlayerMeta = useCallback(
    (playerId: string): PlayerMeta =>
      resolvePlayerMeta(playerId, playersRef.current, knownPlayersRef.current),
    [],
  );

  /** Pure render-time lookup reading reactive state directly. */
  const getRenderPlayerMeta = useCallback(
    (playerId: string): PlayerMeta => resolvePlayerMeta(playerId, players, nextKnownPlayers),
    [players, nextKnownPlayers],
  );

  const [phase, setPhase] = useState<GamePhase>(
    isRejoining ? 'rejoining' : isTeamMode ? 'team-intro' : 'choosing',
  );
  const [activeOverlay, setActiveOverlay] = useState<GameOverlay>('none');
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [round, setRound] = useState<number>(1);
  const [drawerId, setDrawerId] = useState<string>(
    isTeamMode && initialTeamDrawers
      ? initialTeamDrawers.blue
      : (initialOrder[0] ?? players[0]?.id ?? currentPlayerId),
  );
  const [teamDrawers, setTeamDrawers] = useState<TeamDrawers | null>(initialTeamDrawers);
  const [teamIntroSecondsLeft, setTeamIntroSecondsLeft] = useState<number>(TEAM_INTRO_SECONDS);
  const [secretWord, setSecretWord] = useState<string>(
    isTeamMode ? (gameStartConfig?.initialWord ?? '') : '',
  );
  const [drawingSecondsLeft, setDrawingSecondsLeft] = useState<number>(DEFAULT_TURN_DURATION);

  const [liveStrokeStream] = useState<StrokeStream>(() => createStrokeStream());
  const [rivalStrokeStream] = useState<StrokeStream>(() => createStrokeStream());
  const [rivalPipCollapsed, setRivalPipCollapsed] = useState<boolean>(false);
  const [restoredDrawerStrokes, setRestoredDrawerStrokes] = useState<DrawStroke[]>([]);
  const [guesses, setGuesses] = useState<GuessItem[]>([]);
  const [recentWrongAttempts, setRecentWrongAttempts] = useState<string[]>([]);

  const [turnEndReason, setTurnEndReason] = useState<TurnEndReason>('time_up');
  const [revealedWord, setRevealedWord] = useState<string | null>(null);
  const [winnerName, setWinnerName] = useState<string | null>(null);
  const [winnerTeamId, setWinnerTeamId] = useState<TeamId | null>(null);
  const [winnerTeamPoints, setWinnerTeamPoints] = useState<number>(0);
  const [leftDrawerName, setLeftDrawerName] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [turnEarnedPoints, setTurnEarnedPoints] = useState<TurnEarnedItem[]>([]);

  const [scores, setScores] = useState<ScoreBoard>(() => {
    const map: ScoreBoard = {};
    for (const id of initialOrder) map[id] = 0;
    return map;
  });
  const scoresRef = useRef<ScoreBoard>(scores);
  scoresRef.current = scores;

  const [teamScores, setTeamScores] = useState<TeamScores>(() => createInitialTeamScores());
  const teamScoresRef = useRef<TeamScores>(teamScores);
  teamScoresRef.current = teamScores;

  const [drawCounts, setDrawCounts] = useState<DrawCounts>(() =>
    createInitialDrawCounts(initialOrder),
  );
  const drawCountsRef = useRef<DrawCounts>(drawCounts);
  drawCountsRef.current = drawCounts;

  const [usedWords, setUsedWords] = useState<string[]>(() => {
    if (isTeamMode && gameStartConfig?.initialWord) {
      const key = toWordKey(gameStartConfig.initialWord);
      return key ? [key] : [];
    }
    return [];
  });
  const usedWordsRef = useRef<string[]>(usedWords);
  usedWordsRef.current = usedWords;

  const recordUsedWords = useCallback((words: readonly (string | null | undefined)[]) => {
    const next = mergeUsedWords(usedWordsRef.current, words);
    if (next) {
      usedWordsRef.current = next;
      setUsedWords(next);
    }
  }, []);

  const [fastestGuess, setFastestGuess] = useState<FastestGuessRecord | null>(null);
  const [fastestDrawing, setFastestDrawing] = useState<FastestDrawingRecord | null>(null);
  const fastestGuessRef = useRef(fastestGuess);
  fastestGuessRef.current = fastestGuess;
  const fastestDrawingRef = useRef(fastestDrawing);
  fastestDrawingRef.current = fastestDrawing;

  const stateRef = useRef<GameStateSnapshot>({
    phase,
    turnIndex,
    round,
    drawerId,
    teamDrawers,
    secretWord,
    drawingSecondsLeft,
    teamIntroSecondsLeft,
  });
  stateRef.current = {
    phase,
    turnIndex,
    round,
    drawerId,
    teamDrawers,
    secretWord,
    drawingSecondsLeft,
    teamIntroSecondsLeft,
  };

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const playSoundRef = useRef(sound?.play);
  playSoundRef.current = sound?.play;

  const turnEndedSentRef = useRef<number>(-1);
  const turnEndAppliedRef = useRef<number>(-1);
  const turnAdvancedSentRef = useRef<number>(-1);
  const seenGuessIdsRef = useRef<Set<string>>(new Set());
  const pendingWinningGuessRef = useRef<PendingWinningGuess | null>(null);
  const nearMissIdsRef = useRef<Set<string>>(new Set());
  const lastSubmittedGuessAtRef = useRef<number>(0);
  const lastWrongGuessAtByPlayerRef = useRef<Map<string, number>>(new Map());
  const [myPendingCorrectGuess, setMyPendingCorrectGuess] = useState<{
    turnIndex: number;
    playerName: string;
    teamId?: TeamId;
  } | null>(null);

  const drawerStrokesRef = useRef<DrawStroke[]>([]);
  const lastSyncRequestRef = useRef<number>(0);
  const lastRivalSyncRequestRef = useRef<number>(0);
  const gameStateReceivedRef = useRef(!isRejoining);
  const skipYourTurnSoundForTurnRef = useRef<number>(-1);

  const getMyActiveDrawerId = useCallback(
    (currentDrawerId: string, currentTeamDrawers: TeamDrawers | null): string => {
      if (isTeamMode && currentTeamDrawers && myTeam) {
        return currentTeamDrawers[myTeam];
      }
      return currentDrawerId;
    },
    [isTeamMode, myTeam],
  );

  const ensureLateJoinersInitialized = useCallback(
    (candidateIds: readonly string[]) => {
      if (!isHostRef.current || stateRef.current.phase === 'rejoining') return;

      const currentDrawCounts = drawCountsRef.current;
      const missingIds: string[] = [];
      for (const id of candidateIds) {
        if (!id || Object.prototype.hasOwnProperty.call(currentDrawCounts, id)) continue;
        if (!missingIds.includes(id)) missingIds.push(id);
      }
      if (missingIds.length === 0) return;

      const activeIds = playersRef.current.map((p) => p.id);
      const nextDrawCounts: DrawCounts = { ...currentDrawCounts };
      const nextScores: ScoreBoard = { ...scoresRef.current };

      for (const id of missingIds) {
        nextDrawCounts[id] = computeLateJoinDrawCount(
          currentDrawCounts,
          activeIds,
          id,
          totalRounds,
        );
        if (!Object.prototype.hasOwnProperty.call(nextScores, id)) {
          nextScores[id] = 0;
        }
      }

      drawCountsRef.current = nextDrawCounts;
      scoresRef.current = nextScores;
      setDrawCounts(nextDrawCounts);
      setScores(nextScores);
    },
    [totalRounds],
  );

  const requestSync = useCallback(
    (forTurnIndex: number, force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncRequestRef.current < SYNC_REQUEST_THROTTLE_MS) return;
      lastSyncRequestRef.current = now;
      sendGameEvent({
        type: 'turn:sync_request',
        turnIndex: forTurnIndex,
        requesterId: currentPlayerId,
        ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
      });
    },
    [sendGameEvent, currentPlayerId, isTeamMode, myTeam],
  );

  const requestRivalSync = useCallback(
    (forTurnIndex: number, force = false) => {
      if (!isTeamMode || !opposingTeam) return;
      const now = Date.now();
      if (!force && now - lastRivalSyncRequestRef.current < SYNC_REQUEST_THROTTLE_MS) return;
      lastRivalSyncRequestRef.current = now;
      sendGameEvent({
        type: 'turn:sync_request',
        turnIndex: forTurnIndex,
        requesterId: currentPlayerId,
        teamId: opposingTeam,
      });
    },
    [sendGameEvent, currentPlayerId, isTeamMode, opposingTeam],
  );

  const handleToggleRivalPip = useCallback(() => {
    setRivalPipCollapsed((prev) => !prev);
  }, []);

  const sendSync = useCallback(
    (targetId?: string) => {
      const current = stateRef.current;
      const myActiveDrawerId = getMyActiveDrawerId(current.drawerId, current.teamDrawers);
      if (current.phase !== 'drawing' || myActiveDrawerId !== currentPlayerId) return;
      sendGameEvent({
        type: 'turn:sync',
        turnIndex: current.turnIndex,
        round: current.round,
        senderId: currentPlayerId,
        drawerId: currentPlayerId,
        word: current.secretWord,
        secondsLeft: current.drawingSecondsLeft,
        strokeCount: drawerStrokesRef.current.length,
        ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
        ...(targetId
          ? { targetId, strokes: snapshotStrokes(drawerStrokesRef.current) }
          : {}),
      });
    },
    [sendGameEvent, currentPlayerId, getMyActiveDrawerId, isTeamMode, myTeam],
  );

  const emitTurnEnd = useCallback(
    (forTurnIndex: number, reason: TurnEndReason, word: string | null, winner?: TurnWinner) => {
      if (turnEndedSentRef.current >= forTurnIndex) return;
      turnEndedSentRef.current = forTurnIndex;

      if (isTeamMode && stateRef.current.teamDrawers) {
        const nextTeamScores: TeamScores = { ...teamScoresRef.current };
        if (reason === 'word_guessed' && winner?.teamId) {
          nextTeamScores[winner.teamId] = (nextTeamScores[winner.teamId] ?? 0) + winner.points;
        }
        const nextDrawCounts = applyTeamTurnDrawCounts(
          drawCountsRef.current,
          stateRef.current.teamDrawers,
          reason,
          totalRounds,
        );
        sendGameEvent({
          type: 'turn:end',
          turnIndex: forTurnIndex,
          reason,
          secretWord: word,
          ...(winner ? { winner } : {}),
          scores: scoresRef.current,
          drawCounts: nextDrawCounts,
          teamScores: nextTeamScores,
        });
        return;
      }

      const { drawerId: turnDrawerId } = stateRef.current;
      const nearMissIds =
        reason === 'word_guessed' || reason === 'time_up'
          ? [...nearMissIdsRef.current].filter(
              (id) => id !== winner?.playerId && id !== turnDrawerId,
            )
          : [];
      const nextScores = applyTurnPoints(scoresRef.current, winner, turnDrawerId, nearMissIds);
      const nextDrawCounts = applyTurnDrawCount(
        drawCountsRef.current,
        turnDrawerId,
        reason,
        totalRounds,
      );
      sendGameEvent({
        type: 'turn:end',
        turnIndex: forTurnIndex,
        reason,
        secretWord: word,
        ...(winner ? { winner } : {}),
        scores: nextScores,
        drawCounts: nextDrawCounts,
        ...(nearMissIds.length > 0 ? { nearMissIds } : {}),
      });
    },
    [sendGameEvent, totalRounds, isTeamMode],
  );

  const onEnterDrawingFromTeamIntro = useCallback(() => {
    drawerStrokesRef.current = [];
    liveStrokeStream.clear();
    rivalStrokeStream.clear();
    nearMissIdsRef.current.clear();
    lastSubmittedGuessAtRef.current = 0;
    lastWrongGuessAtByPlayerRef.current.clear();
    setRestoredDrawerStrokes([]);
    setGuesses([]);
    setRecentWrongAttempts([]);
    setTurnEarnedPoints([]);
    setDrawingSecondsLeft(DEFAULT_TURN_DURATION);
    setPhase('drawing');
    stateRef.current = {
      ...stateRef.current,
      phase: 'drawing',
      drawingSecondsLeft: DEFAULT_TURN_DURATION,
    };
  }, [liveStrokeStream, rivalStrokeStream]);

  const { rejoinTimedOut, markAwaitingFollowUp, handleRetryRejoin } = useGameRejoin({
    phase,
    isRejoining,
    resyncNonce,
    currentPlayerId,
    onRejoinHandled,
    onRetryRejoin,
    sendGameEvent,
    setPhase,
    stateRef,
    gameStateReceivedRef,
  });

  useGameEventListener({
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
  });

  const activeDrawerId = getMyActiveDrawerId(drawerId, teamDrawers);
  const isDrawer = currentPlayerId === activeDrawerId;

  useGameTimers({
    phase,
    turnIndex,
    isHost,
    isTeamMode,
    isCurrentDrawer: isDrawer,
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
  });

  const drawerMeta = getRenderPlayerMeta(activeDrawerId);
  const currentDrawerDrawNumber = Math.min(totalRounds, getPlayerDrawCount(drawCounts, drawerId) + 1);

  const needsNextTurnCandidate = !isTeamMode && (phase === 'choosing' || phase === 'turn-end');
  const nextTurnCandidate = useMemo(() => {
    if (!needsNextTurnCandidate) return null;
    const effectiveDrawCounts =
      phase === 'turn-end'
        ? drawCounts
        : projectDrawCountsAfterCurrentTurn(drawCounts, drawerId, totalRounds);
    return selectNextTurn({
      turnOrder: initialOrder,
      activePlayerIds: players.map((p) => p.id),
      drawCounts: effectiveDrawCounts,
      lastDrawerId: drawerId,
      currentRound: round,
      seed: roundSeed,
      drawsPerPlayer: totalRounds,
    });
  }, [
    needsNextTurnCandidate,
    phase,
    drawCounts,
    drawerId,
    totalRounds,
    initialOrder,
    players,
    round,
    roundSeed,
  ]);

  const needsNextTeamTurnCandidate = isTeamMode && phase === 'turn-end';
  const nextTeamTurnCandidate = useMemo(() => {
    if (!needsNextTeamTurnCandidate || !teamAssignments) return null;
    return selectNextTeamTurn({
      teams: teamAssignments,
      turnOrder: initialOrder,
      activePlayerIds: players.map((p) => p.id),
      drawCounts,
      lastTeamDrawers: teamDrawers,
      currentRound: round,
      seed: roundSeed,
      drawsPerPlayer: totalRounds,
    });
  }, [
    needsNextTeamTurnCandidate,
    teamAssignments,
    teamDrawers,
    drawCounts,
    totalRounds,
    initialOrder,
    players,
    round,
    roundSeed,
  ]);
  const nextDrawerMeta = nextTurnCandidate ? getRenderPlayerMeta(nextTurnCandidate.drawerId) : null;

  // Drawer & guesser callbacks
  const handleSubmitWord = useCallback(
    (word: string) => {
      sendGameEvent({ type: 'turn:word_selected', turnIndex, drawerId: currentPlayerId, word });
    },
    [sendGameEvent, turnIndex, currentPlayerId],
  );

  const handleChooseWordTimeout = useCallback(() => {
    sendGameEvent({ type: 'turn:word_timeout', turnIndex, drawerId: currentPlayerId });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  const handleStrokeStart = useCallback(
    (strokeId: string, color: string, sizeRatio: number, point: NormalizedPoint) => {
      if (stateRef.current.phase !== 'drawing') return;
      drawerStrokesRef.current.push({ id: strokeId, color, sizeRatio, points: [point] });
      sendGameEvent({
        type: 'draw:stroke_start',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
        color,
        sizeRatio,
        point,
        ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId, isTeamMode, myTeam],
  );

  const handleStrokePoints = useCallback(
    (strokeId: string, points: NormalizedPoint[]) => {
      if (stateRef.current.phase !== 'drawing') return;
      const stroke = drawerStrokesRef.current.find((s) => s.id === strokeId);
      if (stroke) stroke.points.push(...points);
      sendGameEvent({
        type: 'draw:stroke_points',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
        points,
        ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId, isTeamMode, myTeam],
  );

  const handleStrokeEnd = useCallback(
    (strokeId: string) => {
      if (stateRef.current.phase !== 'drawing') return;
      sendGameEvent({
        type: 'draw:stroke_end',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
        ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId, isTeamMode, myTeam],
  );

  const handleUndo = useCallback(() => {
    if (stateRef.current.phase !== 'drawing') return;
    drawerStrokesRef.current.pop();
    sendGameEvent({
      type: 'draw:undo',
      turnIndex,
      senderId: currentPlayerId,
      ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
    });
  }, [sendGameEvent, turnIndex, currentPlayerId, isTeamMode, myTeam]);

  const handleClear = useCallback(() => {
    if (stateRef.current.phase !== 'drawing') return;
    drawerStrokesRef.current = [];
    sendGameEvent({
      type: 'draw:clear',
      turnIndex,
      senderId: currentPlayerId,
      ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
    });
  }, [sendGameEvent, turnIndex, currentPlayerId, isTeamMode, myTeam]);

  // Si este cliente hereda el rol de anfitrión justo tras recibir un acierto aún no resuelto, lo cierra al instante.
  useEffect(() => {
    if (!isHost || phase !== 'drawing') return;
    const pending = pendingWinningGuessRef.current;
    if (!pending || pending.turnIndex !== turnIndex) return;
    pendingWinningGuessRef.current = null;

    const current = stateRef.current;
    const winner = buildTurnWinnerFromGuess({
      isTeamMode,
      teamAssignments,
      teamDrawers: current.teamDrawers,
      drawerId: current.drawerId,
      drawingSecondsLeft: current.drawingSecondsLeft,
      playerId: pending.playerId,
      playerName: pending.playerName,
      eventTeamId: pending.teamId,
    });
    if (!winner) return;
    emitTurnEnd(turnIndex, 'word_guessed', current.secretWord || null, winner);
  }, [isHost, phase, turnIndex, isTeamMode, teamAssignments, emitTurnEnd]);

  // Reintenta el envío de un acierto propio mientras el turno siga en `drawing` (cubre pérdida de paquete o relevo de host).
  useEffect(() => {
    if (!myPendingCorrectGuess) return;
    if (phase !== 'drawing' || turnIndex !== myPendingCorrectGuess.turnIndex) {
      setMyPendingCorrectGuess(null);
      return;
    }

    let attempts = 0;
    const retryTimer = window.setInterval(() => {
      if (
        stateRef.current.phase !== 'drawing' ||
        stateRef.current.turnIndex !== myPendingCorrectGuess.turnIndex ||
        attempts >= 3
      ) {
        window.clearInterval(retryTimer);
        return;
      }
      attempts++;
      sendGameEvent({
        type: 'turn:guess',
        turnIndex: myPendingCorrectGuess.turnIndex,
        guessId: createId(),
        playerId: currentPlayerId,
        playerName: myPendingCorrectGuess.playerName,
        text: '',
        isCorrect: true,
        ...(myPendingCorrectGuess.teamId ? { teamId: myPendingCorrectGuess.teamId } : {}),
      });
    }, 1200);

    return () => window.clearInterval(retryTimer);
  }, [myPendingCorrectGuess, phase, turnIndex, sendGameEvent, currentPlayerId]);

  const handleSubmitGuess = useCallback(
    (rawText: string) => {
      if (stateRef.current.phase !== 'drawing') return;
      const now = Date.now();
      if (now - lastSubmittedGuessAtRef.current < GUESS_COOLDOWN_MS) return;
      lastSubmittedGuessAtRef.current = now;

      const myMeta = getPlayerMeta(currentPlayerId);
      const isCorrect = isCorrectGuess(rawText, secretWord);
      const teamPayload = isTeamMode && myTeam ? { teamId: myTeam } : {};

      if (isCorrect) {
        setMyPendingCorrectGuess({
          turnIndex,
          playerName: myMeta.nickname,
          ...(isTeamMode && myTeam ? { teamId: myTeam } : {}),
        });
      }

      sendGameEvent({
        type: 'turn:guess',
        turnIndex,
        guessId: createId(),
        playerId: currentPlayerId,
        playerName: myMeta.nickname,
        text: isCorrect ? '' : rawText,
        isCorrect,
        ...teamPayload,
      });
    },
    [currentPlayerId, getPlayerMeta, secretWord, sendGameEvent, turnIndex, isTeamMode, myTeam],
  );

  // Derived view models (guarded by active phase so drawing ticks don't recompute unused models)
  const needsWaitingRows = phase === 'choosing' && !isDrawer;
  const waitingPlayerRows = useMemo<WaitingPlayerRow[]>(() => {
    if (!needsWaitingRows) return EMPTY_WAITING_ROWS;
    return players.map((player) => {
      const meta = getRenderPlayerMeta(player.id);
      return {
        player,
        colorIndex: meta.colorIndex,
        score: scores[player.id] ?? 0,
        drawsCompleted: getPlayerDrawCount(drawCounts, player.id),
        isDrawer: player.id === drawerId,
        isNextUp: nextTurnCandidate?.drawerId === player.id && player.id !== drawerId,
      };
    });
  }, [needsWaitingRows, players, getRenderPlayerMeta, scores, drawCounts, drawerId, nextTurnCandidate]);

  const needsStandings = phase === 'turn-end' || phase === 'results';
  const standings = useMemo(
    () => (needsStandings ? buildStandings(initialOrder, players, scores, getRenderPlayerMeta) : EMPTY_STANDINGS),
    [needsStandings, initialOrder, players, scores, getRenderPlayerMeta],
  );

  const needsTeamIntro = isTeamMode && phase === 'team-intro';
  const teamIntroMembers = useMemo(
    () =>
      needsTeamIntro
        ? buildTeamIntroMembers(teamAssignments, initialOrder, teamDrawers, getRenderPlayerMeta)
        : EMPTY_TEAM_INTRO_MEMBERS,
    [needsTeamIntro, teamAssignments, initialOrder, teamDrawers, getRenderPlayerMeta],
  );

  const needsTeamResults = isTeamMode && phase === 'results';
  const teamResults = useMemo(
    () =>
      needsTeamResults
        ? buildTeamResults(teamAssignments, initialOrder, standings, teamScores)
        : undefined,
    [needsTeamResults, teamAssignments, initialOrder, standings, teamScores],
  );

  const hintPositions = useMemo(
    () => (secretWord ? getHintPositions(secretWord, turnIndex) : []),
    [secretWord, turnIndex],
  );
  const visibleHintCount = getVisibleHintCount(
    getHintCount(secretWord),
    drawingSecondsLeft,
    DEFAULT_TURN_DURATION,
  );
  const revealedPositions = useMemo(
    () => hintPositions.slice(0, visibleHintCount),
    [hintPositions, visibleHintCount],
  );

  useGameSoundEffects({
    isTeamMode,
    phase,
    isDrawer,
    turnIndex,
    revealedHintsCount: revealedPositions.length,
    drawingSecondsLeft,
    skipYourTurnSoundForTurnRef,
    playSoundRef,
  });

  const handleOpenRoomMenu = useCallback(() => {
    blurActiveEditableElement();
    setActiveOverlay('menu');
  }, []);

  const handleCloseOverlay = useCallback(() => {
    setActiveOverlay('none');
  }, []);

  const handleOpenHelpFromMenu = useCallback(() => {
    setActiveOverlay('help');
  }, []);

  const isRoomMenuOpen = activeOverlay === 'menu';
  let screen: ReactNode;

  if (phase === 'rejoining') {
    screen = (
      <RejoiningScreen
        round={round}
        totalRounds={totalRounds}
        mode={rejoinMode}
        failed={rejoinTimedOut}
        onRetry={handleRetryRejoin}
        onLeaveRoom={onLeaveRoom}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (phase === 'team-intro') {
    screen = (
      <TeamIntroScreen
        totalRounds={totalRounds}
        blueMembers={teamIntroMembers.blue}
        pinkMembers={teamIntroMembers.pink}
        currentPlayerId={currentPlayerId}
        initialSeconds={TEAM_INTRO_SECONDS}
        secondsLeft={teamIntroSecondsLeft}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (phase === 'choosing') {
    screen = isDrawer ? (
      <SecretWordScreen
        key={`choose-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawNumber={currentDrawerDrawNumber}
        initialSeconds={CHOOSE_WORD_SECONDS}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
        usedWords={usedWords}
        onSubmitWord={handleSubmitWord}
        onTimeout={handleChooseWordTimeout}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    ) : (
      <WaitingForWordScreen
        key={`wait-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawerName={drawerMeta.nickname}
        drawerColorIndex={drawerMeta.colorIndex}
        currentPlayerId={currentPlayerId}
        players={waitingPlayerRows}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (phase === 'drawing' || phase === 'reveal') {
    const locked = phase === 'reveal';
    screen = isDrawer ? (
      <DrawerCanvasScreen
        key={`draw-${turnIndex}`}
        secretWord={secretWord}
        round={round}
        totalRounds={totalRounds}
        totalSeconds={DEFAULT_TURN_DURATION}
        secondsLeft={drawingSecondsLeft}
        recentAttempts={recentWrongAttempts}
        chat={guesses}
        onStrokeStart={handleStrokeStart}
        onStrokePoints={handleStrokePoints}
        onStrokeEnd={handleStrokeEnd}
        onUndo={handleUndo}
        onClear={handleClear}
        locked={locked}
        announcement={locked ? announcement : null}
        initialStrokes={restoredDrawerStrokes}
        teamId={isTeamMode ? (myTeam ?? undefined) : undefined}
        rivalTeamId={isTeamMode ? (opposingTeam ?? undefined) : undefined}
        rivalStrokeStream={isTeamMode && opposingTeam ? rivalStrokeStream : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={handleToggleRivalPip}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    ) : (
      <GuesserScreen
        key={`guess-${turnIndex}`}
        drawerName={drawerMeta.nickname}
        drawerColorIndex={drawerMeta.colorIndex}
        round={round}
        totalRounds={totalRounds}
        secretWord={secretWord}
        totalSeconds={DEFAULT_TURN_DURATION}
        secondsLeft={drawingSecondsLeft}
        liveStrokeStream={liveStrokeStream}
        guesses={guesses}
        locked={locked}
        winnerName={winnerName}
        onSubmitGuess={handleSubmitGuess}
        revealedPositions={revealedPositions}
        announcement={locked ? announcement : null}
        teamId={isTeamMode ? (myTeam ?? undefined) : undefined}
        rivalTeamId={isTeamMode ? (opposingTeam ?? undefined) : undefined}
        rivalStrokeStream={isTeamMode && opposingTeam ? rivalStrokeStream : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={handleToggleRivalPip}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (phase === 'turn-end') {
    screen = (
      <TurnSummaryScreen
        key={`summary-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawerName={leftDrawerName ?? drawerMeta.nickname}
        reason={turnEndReason}
        winnerName={winnerName}
        secretWord={revealedWord}
        earnedPoints={turnEarnedPoints}
        standings={standings}
        currentPlayerId={currentPlayerId}
        nextDrawerName={nextDrawerMeta?.nickname ?? null}
        nextDrawerColorIndex={nextDrawerMeta?.colorIndex ?? 0}
        isFinalTurn={isTeamMode ? nextTeamTurnCandidate === null : nextTurnCandidate === null}
        summarySeconds={TURN_SUMMARY_SECONDS}
        teamScores={isTeamMode ? teamScores : undefined}
        winnerTeamId={isTeamMode ? winnerTeamId : undefined}
        winnerTeamPoints={isTeamMode ? winnerTeamPoints : undefined}
        teams={isTeamMode ? (teamAssignments ?? undefined) : undefined}
        nextTeamDrawers={isTeamMode ? (nextTeamTurnCandidate?.teamDrawers ?? null) : undefined}
        currentTeamId={isTeamMode ? myTeam : undefined}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else {
    const playAgainMode = computePlayAgainMode(isHost, isTeamMode, players.length);
    screen = (
      <ResultsScreen
        totalRounds={totalRounds}
        standings={standings}
        teamResults={teamResults}
        currentPlayerId={currentPlayerId}
        fastestGuesserLabel={
          fastestGuess ? `${fastestGuess.playerName} · ${fastestGuess.seconds} s` : 'Sin aciertos'
        }
        fastestDrawingLabel={
          fastestDrawing
            ? `${fastestDrawing.drawerName} · ${fastestDrawing.word.toLowerCase()} · ${fastestDrawing.seconds} s`
            : 'Sin dibujos adivinados'
        }
        playAgainMode={playAgainMode}
        onPlayAgain={playAgainMode === 'restart' ? onRestartGame : onReturnToLobby}
        onLeaveRoom={onLeaveRoom}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  }

  return (
    <>
      {screen}
      <RoomMenuSheet
        open={activeOverlay === 'menu'}
        code={roomCode}
        onClose={handleCloseOverlay}
        onOpenHelp={handleOpenHelpFromMenu}
        onLeaveRoom={onLeaveRoom}
      />
      <LazyHowToPlaySheet open={activeOverlay === 'help'} onClose={handleCloseOverlay} />
    </>
  );
}
