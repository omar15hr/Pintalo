import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CHOOSE_WORD_SECONDS,
  COUNTDOWN_TICK_SECONDS,
  GUESS_COOLDOWN_MS,
  GUESS_RECEIVE_MIN_INTERVAL_MS,
  GUESS_REVEAL_MS,
  MIN_PLAYERS,
  NEAR_MISS_POINTS,
  REJOIN_STUCK_FALLBACK_MS,
  STATE_REQUEST_MAX_ATTEMPTS,
  STATE_REQUEST_RETRY_MS,
  TURN_SUMMARY_SECONDS,
} from '../lib/constants';
import type {
  DrawCounts,
  DrawStroke,
  GameBroadcastEvent,
  GameStartConfig,
  NormalizedPoint,
  Player,
  RejoinMode,
  ScoreBoard,
  TurnDuration,
  TurnEndReason,
  TurnWinner,
} from '../types/room';
import type { SoundControls } from '../hooks/useSound';
import { roundCoord, roundSizeRatio } from '../lib/canvas';
import { getHintCount, getHintPositions, getVisibleHintCount } from '../lib/hints';
import { createId } from '../lib/id';
import {
  applyTurnDrawCount,
  computeLateJoinDrawCount,
  createInitialDrawCounts,
  getPlayerDrawCount,
  normalizeDrawsPerPlayer,
  normalizeTurnOrder,
  projectDrawCountsAfterCurrentTurn,
  selectNextTurn,
} from '../lib/rounds';
import { computeTurnScores } from '../lib/scoring';
import { isCloseGuess, isCorrectGuess, toWordKey } from '../lib/text';
import { normalizeWordCategory } from '../lib/wordSuggestions';
import { DrawerCanvasScreen } from './DrawerCanvasScreen';
import { GuesserScreen, type GuessItem } from './GuesserScreen';
import { HowToPlaySheet } from './HowToPlaySheet';
import { RejoiningScreen } from './RejoiningScreen';
import { ResultsScreen, type PlayAgainMode, type PlayerScore } from './ResultsScreen';
import { RoomMenuSheet } from './RoomMenuSheet';
import { SecretWordScreen } from './SecretWordScreen';
import type { Announcement } from './TurnAnnouncement';
import { TurnSummaryScreen, type TurnEarnedItem } from './TurnSummaryScreen';
import { WaitingForWordScreen, type WaitingPlayerRow } from './WaitingForWordScreen';

/** `rejoining`: local wait after coming back to the game, until the host's state arrives. */
type GamePhase = 'rejoining' | 'choosing' | 'drawing' | 'reveal' | 'turn-end' | 'results';
type GameOverlay = 'none' | 'menu' | 'help';

interface GameFlowProps {
  roomCode: string;
  players: Player[];
  currentPlayerId: string;
  isHost: boolean;
  turnDuration: TurnDuration;
  gameStartConfig: GameStartConfig | null;
  /** Entering or coming back to this game: ask the host for `game:state`. */
  isRejoining: boolean;
  rejoinMode: RejoinMode;
  onRejoinHandled: () => void;
  onRetryRejoin?: () => void | Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  /** Starts a new game right from the podium (SPEC 11). */
  onRestartGame: () => Promise<void>;
  onReturnToLobby: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  sound?: SoundControls;
}

/** How often the drawer broadcasts a `turn:sync` heartbeat while drawing. */
const SYNC_INTERVAL_MS = 2500;
/** Minimum delay between two `turn:sync_request` sent by the same client. */
const SYNC_REQUEST_THROTTLE_MS = 2000;

/**
 * Scoreboard after a turn: the winner's and drawer's points, plus the
 * near-miss prize (SPEC 09), which applies with or without a winner.
 */
function applyTurnPoints(
  scores: ScoreBoard,
  winner: TurnWinner | undefined,
  drawerId: string,
  nearMissIds: string[],
): ScoreBoard {
  const next: ScoreBoard = { ...scores };
  if (winner) {
    next[winner.playerId] = (next[winner.playerId] ?? 0) + winner.points;
    next[drawerId] = (next[drawerId] ?? 0) + winner.drawerPoints;
  }
  for (const id of nearMissIds) {
    next[id] = (next[id] ?? 0) + NEAR_MISS_POINTS;
  }
  return next;
}

function snapshotStrokes(strokes: DrawStroke[]): DrawStroke[] {
  return strokes.map((s) => ({
    id: s.id,
    color: s.color,
    sizeRatio: roundSizeRatio(s.sizeRatio),
    points: s.points.map((p) => ({ x: roundCoord(p.x), y: roundCoord(p.y) })),
  }));
}

export function GameFlow({
  roomCode,
  players,
  currentPlayerId,
  isHost,
  turnDuration,
  gameStartConfig,
  isRejoining,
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
  const wordCategory = normalizeWordCategory(gameStartConfig?.wordCategory);
  const roundSeed = gameStartConfig?.startedAt ?? 1;

  const [initialOrder] = useState<string[]>(() =>
    normalizeTurnOrder(
      gameStartConfig?.turnOrder,
      players.map((p) => p.id),
    ),
  );

  // Preserve stable avatar colors and names even if someone leaves mid-game
  const knownPlayersRef = useRef<Map<string, { nickname: string; colorIndex: number }>>(new Map());
  players.forEach((p, idx) => {
    if (!knownPlayersRef.current.has(p.id)) {
      knownPlayersRef.current.set(p.id, {
        nickname: p.nickname,
        colorIndex: knownPlayersRef.current.size || idx,
      });
    }
  });

  const getPlayerMeta = useCallback(
    (playerId: string): { nickname: string; colorIndex: number } => {
      const liveIdx = players.findIndex((p) => p.id === playerId);
      if (liveIdx !== -1) {
        const known = knownPlayersRef.current.get(playerId);
        return {
          nickname: players[liveIdx].nickname,
          colorIndex: known ? known.colorIndex : liveIdx,
        };
      }
      return knownPlayersRef.current.get(playerId) ?? { nickname: 'Jugador', colorIndex: 0 };
    },
    [players],
  );

  const [phase, setPhase] = useState<GamePhase>(isRejoining ? 'rejoining' : 'choosing');
  const [activeOverlay, setActiveOverlay] = useState<GameOverlay>('none');
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [round, setRound] = useState<number>(1);
  const [drawerId, setDrawerId] = useState<string>(
    initialOrder[0] ?? players[0]?.id ?? currentPlayerId,
  );
  const [secretWord, setSecretWord] = useState<string>('');
  const [drawingSecondsLeft, setDrawingSecondsLeft] = useState<number>(turnDuration);

  const [liveStrokes, setLiveStrokes] = useState<DrawStroke[]>([]);
  const [restoredDrawerStrokes, setRestoredDrawerStrokes] = useState<DrawStroke[]>([]);
  const [guesses, setGuesses] = useState<GuessItem[]>([]);
  const [recentWrongAttempts, setRecentWrongAttempts] = useState<string[]>([]);

  const [turnEndReason, setTurnEndReason] = useState<TurnEndReason>('time_up');
  const [revealedWord, setRevealedWord] = useState<string | null>(null);
  const [winnerName, setWinnerName] = useState<string | null>(null);
  // Card over the canvas (SPEC 12). Only shown while in `reveal`.
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [turnEarnedPoints, setTurnEarnedPoints] = useState<TurnEarnedItem[]>([]);

  const [scores, setScores] = useState<ScoreBoard>(() => {
    const map: ScoreBoard = {};
    for (const id of initialOrder) map[id] = 0;
    return map;
  });
  // Synchronous copy of the scoreboard so the host can read it when emitting events
  const scoresRef = useRef<ScoreBoard>(scores);
  scoresRef.current = scores;

  // Authoritative count of completed draw turns per player (0..totalRounds)
  const [drawCounts, setDrawCounts] = useState<DrawCounts>(() =>
    createInitialDrawCounts(initialOrder),
  );
  const drawCountsRef = useRef<DrawCounts>(drawCounts);
  drawCountsRef.current = drawCounts;

  // Normalized keys (`toWordKey`) of words already played during this match
  const [usedWords, setUsedWords] = useState<string[]>([]);
  const usedWordsRef = useRef<string[]>(usedWords);
  usedWordsRef.current = usedWords;

  const recordUsedWords = useCallback((words: readonly (string | null | undefined)[]) => {
    const currentList = usedWordsRef.current;
    let next: string[] | null = null;
    for (const raw of words) {
      if (!raw) continue;
      const key = toWordKey(raw);
      if (!key) continue;
      const list = next ?? currentList;
      if (list.includes(key)) continue;
      if (!next) next = [...currentList];
      next.push(key);
    }
    if (next) {
      usedWordsRef.current = next;
      setUsedWords(next);
    }
  }, []);

  const playersRef = useRef<Player[]>(players);
  playersRef.current = players;

  const [fastestGuess, setFastestGuess] = useState<{ playerName: string; seconds: number } | null>(
    null,
  );
  const [fastestDrawing, setFastestDrawing] = useState<{
    drawerName: string;
    word: string;
    seconds: number;
  } | null>(null);
  // Synchronous copies so the host can answer `game:state_request`
  const fastestGuessRef = useRef(fastestGuess);
  fastestGuessRef.current = fastestGuess;
  const fastestDrawingRef = useRef(fastestDrawing);
  fastestDrawingRef.current = fastestDrawing;

  // Refs for reading fresh values inside event listeners without re-subscribing
  const stateRef = useRef({
    phase,
    turnIndex,
    round,
    drawerId,
    secretWord,
    drawingSecondsLeft,
  });
  stateRef.current = {
    phase,
    turnIndex,
    round,
    drawerId,
    secretWord,
    drawingSecondsLeft,
  };

  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const playSoundRef = useRef(sound?.play);
  playSoundRef.current = sound?.play;

  const turnEndedSentRef = useRef<number>(-1);
  /** Last turn whose `turn:end` this client already applied (scores, phase). */
  const turnEndAppliedRef = useRef<number>(-1);
  const turnAdvancedSentRef = useRef<number>(-1);
  const seenGuessIdsRef = useRef<Set<string>>(new Set());
  // Who sent a close attempt this turn. Every client keeps it, so a new host has it too.
  const nearMissIdsRef = useRef<Set<string>>(new Set());
  // Anti-spam cooldown tracking (SPEC 21), reset on every turn change.
  const lastSubmittedGuessAtRef = useRef<number>(0);
  const lastWrongGuessAtByPlayerRef = useRef<Map<string, number>>(new Map());

  // Drawer: authoritative copy of the strokes of the current turn (for snapshots)
  const drawerStrokesRef = useRef<DrawStroke[]>([]);
  // Guessers: synchronously-updated stroke count / ids (state may not be rendered yet)
  const liveStrokeIdsRef = useRef<string[]>([]);
  const lastSyncRequestRef = useRef<number>(0);
  /** Coming back to the game: whether the host's `game:state` already arrived. */
  const gameStateReceivedRef = useRef(!isRejoining);
  const [stateRequestNonce, setStateRequestNonce] = useState(0);
  const [rejoinTimedOut, setRejoinTimedOut] = useState(false);
  const [rejoinAwaitingFollowUp, setRejoinAwaitingFollowUp] = useState(false);

  /**
   * Host only: initializes `drawCounts` (via mode of connected players) and `scores` (0)
   * for any player that does not yet have an entry in `drawCountsRef`.
   */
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
      });
    },
    [sendGameEvent, currentPlayerId],
  );

  const sendSync = useCallback(
    (targetId?: string) => {
      const current = stateRef.current;
      if (current.phase !== 'drawing' || current.drawerId !== currentPlayerId) return;
      sendGameEvent({
        type: 'turn:sync',
        turnIndex: current.turnIndex,
        round: current.round,
        senderId: currentPlayerId,
        drawerId: current.drawerId,
        word: current.secretWord,
        secondsLeft: current.drawingSecondsLeft,
        strokeCount: drawerStrokesRef.current.length,
        ...(targetId
          ? { targetId, strokes: snapshotStrokes(drawerStrokesRef.current) }
          : {}),
      });
    },
    [sendGameEvent, currentPlayerId],
  );

  const emitTurnEnd = useCallback(
    (forTurnIndex: number, reason: TurnEndReason, word: string | null, winner?: TurnWinner) => {
      if (turnEndedSentRef.current >= forTurnIndex) return;
      turnEndedSentRef.current = forTurnIndex;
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
    [sendGameEvent, totalRounds],
  );

  // Subscribe to all game & drawing broadcast events
  useEffect(() => {
    return subscribeGameEvents((event) => {
      const current = stateRef.current;

      if (event.type === 'turn:word_selected') {
        if (
          event.turnIndex !== current.turnIndex ||
          current.phase !== 'choosing' ||
          event.drawerId !== current.drawerId
        ) {
          return;
        }
        drawerStrokesRef.current = [];
        liveStrokeIdsRef.current = [];
        nearMissIdsRef.current.clear();
        lastSubmittedGuessAtRef.current = 0;
        lastWrongGuessAtByPlayerRef.current.clear();
        recordUsedWords([event.word]);
        setSecretWord(event.word);
        setLiveStrokes([]);
        setRestoredDrawerStrokes([]);
        setGuesses([]);
        setRecentWrongAttempts([]);
        setTurnEarnedPoints([]);
        setDrawingSecondsLeft(turnDuration);
        setPhase('drawing');
        stateRef.current = {
          ...current,
          phase: 'drawing',
          secretWord: event.word,
          drawingSecondsLeft: turnDuration,
        };
        return;
      }

      if (event.type === 'turn:word_timeout') {
        if (
          !isHostRef.current ||
          event.turnIndex !== current.turnIndex ||
          current.phase !== 'choosing' ||
          event.drawerId !== current.drawerId
        ) {
          return;
        }
        emitTurnEnd(current.turnIndex, 'word_timeout', null);
        return;
      }

      if (event.type === 'turn:guess') {
        if (event.turnIndex !== current.turnIndex || current.phase !== 'drawing') return;
        if (seenGuessIdsRef.current.has(event.guessId)) return;
        seenGuessIdsRef.current.add(event.guessId);

        const isOwn = event.playerId === currentPlayerId;
        const displayName = isOwn ? 'Tú' : event.playerName;

        if (event.isCorrect) {
          // Only the host arbitrates correct guesses: the first one it receives wins
          // the turn. Everyone else waits for the host's `turn:end`.
          if (!isHostRef.current) return;
          if (event.playerId === current.drawerId) return;
          const { guesserPoints, drawerPoints, elapsedSeconds } = computeTurnScores(
            current.drawingSecondsLeft,
            turnDuration,
          );
          emitTurnEnd(current.turnIndex, 'word_guessed', current.secretWord || null, {
            playerId: event.playerId,
            playerName: event.playerName,
            points: guesserPoints,
            drawerPoints,
            elapsedSeconds,
          });
        } else {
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
          if (isClose) nearMissIdsRef.current.add(event.playerId);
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
        }
        return;
      }

      if (event.type === 'turn:end') {
        if (
          event.turnIndex !== current.turnIndex ||
          current.phase === 'reveal' ||
          current.phase === 'turn-end' ||
          current.phase === 'results'
        ) {
          return;
        }
        // Guard against applying the same turn end twice before a re-render
        if (turnEndAppliedRef.current >= event.turnIndex) return;
        turnEndAppliedRef.current = event.turnIndex;
        turnEndedSentRef.current = Math.max(turnEndedSentRef.current, event.turnIndex);
        const wasRejoining = current.phase === 'rejoining';

        setTurnEndReason(event.reason);
        setRevealedWord(event.secretWord);
        recordUsedWords([event.secretWord]);
        // The host's scoreboard and draw counts are authoritative: replace, never add
        scoresRef.current = event.scores;
        setScores(event.scores);
        drawCountsRef.current = event.drawCounts;
        setDrawCounts(event.drawCounts);

        const nearMissItems: TurnEarnedItem[] = (event.nearMissIds ?? []).map((id) => {
          const meta = getPlayerMeta(id);
          return {
            playerId: id,
            playerName: meta.nickname,
            colorIndex: meta.colorIndex,
            points: NEAR_MISS_POINTS,
            role: 'near_miss',
          };
        });

        // Time up: hold the frozen board with the word revealed, like after a guess
        if (event.reason === 'time_up') {
          setWinnerName(null);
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
          setAnnouncement(null);
          setPhase('turn-end');
          stateRef.current = { ...current, phase: 'turn-end' };
          if (!wasRejoining && event.reason === 'word_timeout') {
            playSoundRef.current?.('time_up');
          }
          return;
        }

        const activeDrawerId = current.drawerId;
        const guesserMeta = getPlayerMeta(winner.playerId);
        const drawerMeta = getPlayerMeta(activeDrawerId);
        const winnerDisplayName = guesserMeta.nickname || winner.playerName;
        const isOwn = winner.playerId === currentPlayerId;
        const word = event.secretWord ?? current.secretWord;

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

        setFastestGuess((prev) => {
          if (!prev || winner.elapsedSeconds < prev.seconds) {
            return { playerName: winnerDisplayName, seconds: winner.elapsedSeconds };
          }
          return prev;
        });

        if (word) {
          setFastestDrawing((prev) => {
            if (!prev || winner.elapsedSeconds < prev.seconds) {
              return {
                drawerName: drawerMeta.nickname,
                word,
                seconds: winner.elapsedSeconds,
              };
            }
            return prev;
          });
        }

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
        return;
      }

      if (event.type === 'turn:next') {
        if (event.turnIndex <= current.turnIndex) return;
        seenGuessIdsRef.current.clear();
        nearMissIdsRef.current.clear();
        lastSubmittedGuessAtRef.current = 0;
        lastWrongGuessAtByPlayerRef.current.clear();
        drawerStrokesRef.current = [];
        liveStrokeIdsRef.current = [];
        scoresRef.current = event.scores;
        drawCountsRef.current = event.drawCounts;
        setTurnIndex(event.turnIndex);
        setRound(event.round);
        setDrawerId(event.drawerId);
        setScores(event.scores);
        setDrawCounts(event.drawCounts);
        setSecretWord('');
        setRevealedWord(null);
        setWinnerName(null);
        setAnnouncement(null);
        setLiveStrokes([]);
        setRestoredDrawerStrokes([]);
        setGuesses([]);
        setRecentWrongAttempts([]);
        setTurnEarnedPoints([]);
        setDrawingSecondsLeft(turnDuration);
        setPhase('choosing');
        stateRef.current = {
          phase: 'choosing',
          turnIndex: event.turnIndex,
          round: event.round,
          drawerId: event.drawerId,
          secretWord: '',
          drawingSecondsLeft: turnDuration,
        };
        return;
      }

      if (event.type === 'game:finish') {
        const shouldPlayFinish =
          current.phase !== 'rejoining' && current.phase !== 'results';
        scoresRef.current = event.scores;
        drawCountsRef.current = event.drawCounts;
        setScores(event.scores);
        setDrawCounts(event.drawCounts);
        setRestoredDrawerStrokes([]);
        setPhase('results');
        stateRef.current = { ...current, phase: 'results' };
        if (shouldPlayFinish) {
          playSoundRef.current?.('game_finish');
        }
        return;
      }

      if (event.type === 'game:state_request') {
        // Only the host answers, with its own view of the game
        if (!isHostRef.current || event.requesterId === currentPlayerId) return;
        if (current.phase === 'rejoining') return;
        ensureLateJoinersInitialized([event.requesterId]);
        sendGameEvent({
          type: 'game:state',
          targetId: event.requesterId,
          turnIndex: current.turnIndex,
          round: current.round,
          drawerId: current.drawerId,
          phase: current.phase,
          secretWord: current.secretWord,
          ...(current.phase === 'drawing' ? { secondsLeft: current.drawingSecondsLeft } : {}),
          scores: scoresRef.current,
          drawCounts: drawCountsRef.current,
          fastestGuess: fastestGuessRef.current,
          fastestDrawing: fastestDrawingRef.current,
          usedWords: usedWordsRef.current,
        });
        return;
      }

      if (event.type === 'game:state') {
        if (event.targetId !== currentPlayerId) {
          // Other clients adopt late joiners introduced in `game:state` so UI counts,
          // next-drawer previews, and any future host takeover stay consistent.
          if (current.phase === 'rejoining' || event.turnIndex < current.turnIndex) return;
          recordUsedWords([...(event.usedWords ?? []), event.secretWord]);
          const currentDrawCounts = drawCountsRef.current;
          let nextDrawCounts: DrawCounts | null = null;
          let nextScores: ScoreBoard | null = null;

          for (const [id, count] of Object.entries(event.drawCounts)) {
            if (Object.prototype.hasOwnProperty.call(currentDrawCounts, id)) continue;
            if (!nextDrawCounts) nextDrawCounts = { ...currentDrawCounts };
            nextDrawCounts[id] = count;
            if (!Object.prototype.hasOwnProperty.call(scoresRef.current, id)) {
              if (!nextScores) nextScores = { ...scoresRef.current };
              nextScores[id] = event.scores[id] ?? 0;
            }
          }

          if (nextDrawCounts) {
            drawCountsRef.current = nextDrawCounts;
            setDrawCounts(nextDrawCounts);
          }
          if (nextScores) {
            scoresRef.current = nextScores;
            setScores(nextScores);
          }
          return;
        }

        if (current.phase !== 'rejoining') {
          // `turn:sync` may have already moved us into `drawing` before `game:state` arrived:
          // adopt scores, drawCounts and awards once without resetting the phase.
          if (gameStateReceivedRef.current || event.turnIndex < current.turnIndex) return;
          gameStateReceivedRef.current = true;
          recordUsedWords([...(event.usedWords ?? []), event.secretWord]);

          if (turnEndAppliedRef.current < event.turnIndex && current.phase !== 'results') {
            scoresRef.current = event.scores;
            drawCountsRef.current = event.drawCounts;
            setScores(event.scores);
            setDrawCounts(event.drawCounts);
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

        // Older than what a `turn:sync` already gave us
        if (event.turnIndex < current.turnIndex) return;
        gameStateReceivedRef.current = true;
        recordUsedWords([...(event.usedWords ?? []), event.secretWord]);

        scoresRef.current = event.scores;
        drawCountsRef.current = event.drawCounts;
        setScores(event.scores);
        setDrawCounts(event.drawCounts);
        setFastestGuess(event.fastestGuess);
        setFastestDrawing(event.fastestDrawing);

        if (event.phase === 'results') {
          drawerStrokesRef.current = [];
          setRestoredDrawerStrokes([]);
          setPhase('results');
          stateRef.current = { ...current, phase: 'results' };
          return;
        }

        const isSameTurn = event.turnIndex === current.turnIndex;
        const isResumingOwnDrawing =
          event.phase === 'drawing' && event.drawerId === currentPlayerId;

        if (!isSameTurn) {
          seenGuessIdsRef.current.clear();
          nearMissIdsRef.current.clear();
          lastSubmittedGuessAtRef.current = 0;
          lastWrongGuessAtByPlayerRef.current.clear();
          setGuesses([]);
          setRecentWrongAttempts([]);
          setTurnEarnedPoints([]);
        }
        if (!isSameTurn || !isResumingOwnDrawing) {
          drawerStrokesRef.current = [];
          setRestoredDrawerStrokes([]);
        }
        liveStrokeIdsRef.current = [];
        setLiveStrokes([]);
        setTurnIndex(event.turnIndex);
        setRound(event.round);
        setDrawerId(event.drawerId);
        setRevealedWord(null);
        setWinnerName(null);
        const nextState = {
          ...current,
          turnIndex: event.turnIndex,
          round: event.round,
          drawerId: event.drawerId,
        };

        if (event.phase === 'choosing') {
          setSecretWord('');
          setDrawingSecondsLeft(turnDuration);
          setPhase('choosing');
          stateRef.current = { ...nextState, phase: 'choosing', secretWord: '' };
          return;
        }

        if (event.phase === 'drawing') {
          if (isResumingOwnDrawing) {
            const nextSecondsLeft =
              typeof event.secondsLeft === 'number' && Number.isFinite(event.secondsLeft)
                ? Math.max(0, Math.min(turnDuration, Math.round(event.secondsLeft)))
                : isSameTurn
                  ? current.drawingSecondsLeft
                  : turnDuration;
            const preservedStrokes = isSameTurn
              ? drawerStrokesRef.current.map((s) => ({
                  ...s,
                  points: [...s.points],
                }))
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
            return;
          }

          // Canvas and clock come from the drawer's snapshot (`turn:sync`)
          setSecretWord(event.secretWord);
          setRejoinTimedOut(false);
          setRejoinAwaitingFollowUp(true);
          stateRef.current = { ...nextState, secretWord: event.secretWord };
          requestSync(event.turnIndex, true);
          return;
        }

        // reveal / turn-end: wait here for the next `turn:next`
        turnEndAppliedRef.current = Math.max(turnEndAppliedRef.current, event.turnIndex);
        turnEndedSentRef.current = Math.max(turnEndedSentRef.current, event.turnIndex);
        setRejoinTimedOut(false);
        setRejoinAwaitingFollowUp(true);
        stateRef.current = nextState;
        return;
      }

      if (event.type === 'turn:sync_request') {
        // Only the active drawer answers, with a full snapshot for the requester
        if (event.requesterId === currentPlayerId) return;
        if (current.phase !== 'drawing' || current.drawerId !== currentPlayerId) return;
        if (event.turnIndex > current.turnIndex) return;
        sendSync(event.requesterId);
        return;
      }

      if (event.type === 'turn:sync') {
        if (event.senderId === currentPlayerId) return;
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
          // We missed `turn:word_selected` and/or `turn:next`: catch up now
          if (!sameTurn) {
            seenGuessIdsRef.current.clear();
            nearMissIdsRef.current.clear();
            lastSubmittedGuessAtRef.current = 0;
            lastWrongGuessAtByPlayerRef.current.clear();
            setGuesses([]);
            setRecentWrongAttempts([]);
            setTurnEarnedPoints([]);
          }
          const strokes = isForMe && event.strokes ? event.strokes : [];
          liveStrokeIdsRef.current = strokes.map((s) => s.id);
          drawerStrokesRef.current = [];
          setRestoredDrawerStrokes([]);
          setTurnIndex(event.turnIndex);
          setRound(event.round);
          setDrawerId(event.drawerId);
          setSecretWord(event.word);
          setRevealedWord(null);
          setLiveStrokes(strokes);
          setDrawingSecondsLeft(event.secondsLeft);
          setPhase('drawing');
          stateRef.current = {
            ...current,
            phase: 'drawing',
            turnIndex: event.turnIndex,
            round: event.round,
            drawerId: event.drawerId,
            secretWord: event.word,
            drawingSecondsLeft: event.secondsLeft,
          };
          if (strokes.length !== event.strokeCount) {
            requestSync(event.turnIndex, true);
          }
          return;
        }

        // Same turn, already drawing: correct drift
        if (Math.abs(event.secondsLeft - current.drawingSecondsLeft) > 2) {
          setDrawingSecondsLeft(event.secondsLeft);
          stateRef.current = { ...current, drawingSecondsLeft: event.secondsLeft };
        }
        if (event.strokes) {
          if (!isForMe) return;
          liveStrokeIdsRef.current = event.strokes.map((s) => s.id);
          setLiveStrokes(event.strokes);
          return;
        }
        if (event.strokeCount !== liveStrokeIdsRef.current.length) {
          requestSync(event.turnIndex);
        }
        return;
      }

      // Live drawing events (ignore our own broadcasts; drawer renders locally)
      if (event.senderId === currentPlayerId) return;
      if (event.turnIndex < current.turnIndex) return;
      if (event.turnIndex > current.turnIndex || current.phase !== 'drawing') {
        // Drawing is happening but we're not on the canvas: we missed something
        const sameTurnEnded =
          event.turnIndex === current.turnIndex &&
          (current.phase === 'reveal' ||
            current.phase === 'turn-end' ||
            current.phase === 'results');
        if (!sameTurnEnded) requestSync(event.turnIndex);
        return;
      }

      if (event.type === 'draw:stroke_start') {
        liveStrokeIdsRef.current = [...liveStrokeIdsRef.current, event.strokeId];
        setLiveStrokes((prev) => [
          ...prev,
          {
            id: event.strokeId,
            color: event.color,
            sizeRatio: event.sizeRatio,
            points: [event.point],
          },
        ]);
      } else if (event.type === 'draw:stroke_points') {
        if (!liveStrokeIdsRef.current.includes(event.strokeId)) {
          // Missed the start of this stroke
          requestSync(event.turnIndex);
          return;
        }
        setLiveStrokes((prev) => {
          const idx = prev.findIndex((s) => s.id === event.strokeId);
          if (idx === -1) return prev;
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            points: [...next[idx].points, ...event.points],
          };
          return next;
        });
      } else if (event.type === 'draw:undo') {
        liveStrokeIdsRef.current = liveStrokeIdsRef.current.slice(0, -1);
        setLiveStrokes((prev) => prev.slice(0, -1));
      } else if (event.type === 'draw:clear') {
        liveStrokeIdsRef.current = [];
        setLiveStrokes([]);
      }
    });
  }, [
    subscribeGameEvents,
    currentPlayerId,
    turnDuration,
    getPlayerMeta,
    requestSync,
    sendSync,
    emitTurnEnd,
    ensureLateJoinersInitialized,
    recordUsedWords,
    sendGameEvent,
  ]);

  // Host: initialize any newly connected players as soon as they appear in Presence
  useEffect(() => {
    if (!isHost || phase === 'rejoining') return;
    ensureLateJoinersInitialized(players.map((p) => p.id));
  }, [isHost, phase, players, ensureLateJoinersInitialized]);

  // Coming back to the game (reload or socket drop): wait for the host's state
  useEffect(() => {
    if (!isRejoining) return;
    onRejoinHandled();
    setRejoinTimedOut(false);
    setRejoinAwaitingFollowUp(false);
    setPhase('rejoining');
    stateRef.current = { ...stateRef.current, phase: 'rejoining' };
    setStateRequestNonce((n) => n + 1);
  }, [isRejoining, onRejoinHandled]);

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
  }, [stateRequestNonce, sendGameEvent, currentPlayerId]);

  // Safety net: if `game:state` arrived but neither `turn:sync` nor `turn:next` follows within 10 s
  useEffect(() => {
    if (phase !== 'rejoining' || !rejoinAwaitingFollowUp || rejoinTimedOut) return;
    const timer = window.setTimeout(() => {
      if (stateRef.current.phase === 'rejoining') {
        setRejoinTimedOut(true);
      }
    }, REJOIN_STUCK_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [phase, rejoinAwaitingFollowUp, rejoinTimedOut, stateRequestNonce]);

  const handleRetryRejoin = useCallback(() => {
    setRejoinTimedOut(false);
    setRejoinAwaitingFollowUp(false);
    setStateRequestNonce((n) => n + 1);
    void onRetryRejoin?.();
  }, [onRetryRejoin]);

  // Drawer: periodic heartbeat so players who missed events can catch up
  const isCurrentDrawer = currentPlayerId === drawerId;
  useEffect(() => {
    if (!isCurrentDrawer || phase !== 'drawing') return;
    const timer = window.setInterval(() => sendSync(), SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isCurrentDrawer, phase, turnIndex, sendSync]);

  // Guessers: when the tab/app comes back to the foreground, ask for a fresh snapshot
  useEffect(() => {
    if (isCurrentDrawer) return;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const current = stateRef.current;
      if (current.phase === 'choosing' || current.phase === 'drawing') {
        requestSync(current.turnIndex, true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [isCurrentDrawer, requestSync]);

  // Countdown timer during drawing phase
  useEffect(() => {
    if (phase !== 'drawing') return;
    const timer = window.setInterval(() => {
      setDrawingSecondsLeft((prev) => (prev <= 0 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, turnIndex]);

  // Host: end turn when drawing timer reaches 0
  useEffect(() => {
    if (!isHost || phase !== 'drawing') return;
    if (drawingSecondsLeft <= 0) {
      emitTurnEnd(turnIndex, 'time_up', secretWord || null);
    }
  }, [isHost, phase, drawingSecondsLeft, turnIndex, secretWord, emitTurnEnd]);

  // Every client: after the winning guess or time up, hold the frozen board for a moment,
  // then show the turn summary. The host keeps driving `turn:next` from there.
  useEffect(() => {
    if (phase !== 'reveal') return;
    const timer = window.setTimeout(() => {
      setPhase((prev) => (prev === 'reveal' ? 'turn-end' : prev));
    }, GUESS_REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [phase, turnIndex]);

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
    if (!isHost || (phase !== 'choosing' && phase !== 'drawing')) return;
    const drawerStillPresent = players.some((p) => p.id === drawerId);
    if (!drawerStillPresent) {
      emitTurnEnd(turnIndex, 'drawer_left', phase === 'drawing' ? secretWord || null : null);
    }
  }, [isHost, phase, players, drawerId, turnIndex, secretWord, emitTurnEnd]);

  // Host: advance from turn-end summary to next turn or final results
  useEffect(() => {
    if (!isHost || phase !== 'turn-end') return;
    const timer = window.setTimeout(() => {
      if (turnAdvancedSentRef.current >= turnIndex) return;
      turnAdvancedSentRef.current = turnIndex;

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
    phase,
    turnIndex,
    initialOrder,
    roundSeed,
    totalRounds,
    ensureLateJoinersInitialized,
    sendGameEvent,
  ]);

  const isDrawer = currentPlayerId === drawerId;
  const drawerMeta = getPlayerMeta(drawerId);
  const currentDrawerDrawNumber = Math.min(totalRounds, getPlayerDrawCount(drawCounts, drawerId) + 1);
  const nextTurnCandidate = useMemo(() => {
    const effectiveDrawCounts =
      phase === 'turn-end' || phase === 'reveal'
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
  }, [phase, drawCounts, drawerId, totalRounds, initialOrder, players, round, roundSeed]);
  const nextDrawerMeta = nextTurnCandidate ? getPlayerMeta(nextTurnCandidate.drawerId) : null;

  // Callbacks for drawer
  const handleSubmitWord = useCallback(
    (word: string) => {
      sendGameEvent({
        type: 'turn:word_selected',
        turnIndex,
        drawerId: currentPlayerId,
        word,
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId],
  );

  const handleChooseWordTimeout = useCallback(() => {
    sendGameEvent({
      type: 'turn:word_timeout',
      turnIndex,
      drawerId: currentPlayerId,
    });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  const handleStrokeStart = useCallback(
    (strokeId: string, color: string, sizeRatio: number, point: NormalizedPoint) => {
      if (stateRef.current.phase !== 'drawing') return;
      drawerStrokesRef.current = [
        ...drawerStrokesRef.current,
        { id: strokeId, color, sizeRatio, points: [point] },
      ];
      sendGameEvent({
        type: 'draw:stroke_start',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
        color,
        sizeRatio,
        point,
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId],
  );

  const handleStrokePoints = useCallback(
    (strokeId: string, points: NormalizedPoint[]) => {
      if (stateRef.current.phase !== 'drawing') return;
      const stroke = drawerStrokesRef.current.find((s) => s.id === strokeId);
      if (stroke) stroke.points = [...stroke.points, ...points];
      sendGameEvent({
        type: 'draw:stroke_points',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
        points,
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId],
  );

  const handleStrokeEnd = useCallback(
    (strokeId: string) => {
      if (stateRef.current.phase !== 'drawing') return;
      sendGameEvent({
        type: 'draw:stroke_end',
        turnIndex,
        senderId: currentPlayerId,
        strokeId,
      });
    },
    [sendGameEvent, turnIndex, currentPlayerId],
  );

  const handleUndo = useCallback(() => {
    if (stateRef.current.phase !== 'drawing') return;
    drawerStrokesRef.current = drawerStrokesRef.current.slice(0, -1);
    sendGameEvent({
      type: 'draw:undo',
      turnIndex,
      senderId: currentPlayerId,
    });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  const handleClear = useCallback(() => {
    if (stateRef.current.phase !== 'drawing') return;
    drawerStrokesRef.current = [];
    sendGameEvent({
      type: 'draw:clear',
      turnIndex,
      senderId: currentPlayerId,
    });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  // Callback for guesser
  const handleSubmitGuess = useCallback(
    (rawText: string) => {
      if (stateRef.current.phase !== 'drawing') return;
      const now = Date.now();
      if (now - lastSubmittedGuessAtRef.current < GUESS_COOLDOWN_MS) return;
      lastSubmittedGuessAtRef.current = now;

      const myMeta = getPlayerMeta(currentPlayerId);
      const isCorrect = isCorrectGuess(rawText, secretWord);

      sendGameEvent({
        type: 'turn:guess',
        turnIndex,
        guessId: createId(),
        playerId: currentPlayerId,
        playerName: myMeta.nickname,
        text: isCorrect ? '' : rawText,
        isCorrect,
      });
    },
    [currentPlayerId, getPlayerMeta, secretWord, sendGameEvent, turnIndex],
  );

  const waitingPlayerRows = useMemo<WaitingPlayerRow[]>(
    () =>
      players.map((player) => {
        const meta = getPlayerMeta(player.id);
        return {
          player,
          colorIndex: meta.colorIndex,
          score: scores[player.id] ?? 0,
          drawsCompleted: getPlayerDrawCount(drawCounts, player.id),
          isDrawer: player.id === drawerId,
          isNextUp: nextTurnCandidate?.drawerId === player.id && player.id !== drawerId,
        };
      }),
    [players, getPlayerMeta, scores, drawCounts, drawerId, nextTurnCandidate],
  );

  const standings = useMemo<PlayerScore[]>(() => {
    const connectedIds = new Set(players.map((p) => p.id));
    const ids = Array.from(
      new Set([...initialOrder, ...players.map((p) => p.id), ...Object.keys(scores)]),
    );
    return ids.map((id) => {
      const meta = getPlayerMeta(id);
      return {
        id,
        nickname: meta.nickname,
        score: scores[id] ?? 0,
        colorIndex: meta.colorIndex,
        isDisconnected: !connectedIds.has(id),
      };
    });
  }, [initialOrder, players, getPlayerMeta, scores]);

  // SPEC 08: every client derives the same hints from (word, turnIndex) and its clock.
  // In `reveal` the clock is frozen, so the hints stay as they were.
  const hintPositions = useMemo(
    () => (secretWord ? getHintPositions(secretWord, turnIndex) : []),
    [secretWord, turnIndex],
  );
  const revealedPositions = useMemo(
    () =>
      hintPositions.slice(
        0,
        getVisibleHintCount(getHintCount(secretWord), drawingSecondsLeft, turnDuration),
      ),
    [hintPositions, secretWord, drawingSecondsLeft, turnDuration],
  );

  // SPEC 24: aviso destacado cuando te toca dibujar (deduplicado por turnIndex)
  const lastYourTurnSoundRef = useRef<number>(-1);
  useEffect(() => {
    if (phase === 'choosing' && isDrawer && lastYourTurnSoundRef.current !== turnIndex) {
      lastYourTurnSoundRef.current = turnIndex;
      playSoundRef.current?.('your_turn');
    }
  }, [phase, isDrawer, turnIndex]);

  // SPEC 24: sonido al revelarse una pista nueva para adivinadores (sin disparo retroactivo en rejoin)
  const lastHintStateRef = useRef<{ turnIndex: number; count: number } | null>(null);
  useEffect(() => {
    if (phase !== 'drawing' || isDrawer) {
      lastHintStateRef.current = null;
      return;
    }
    const prev = lastHintStateRef.current;
    if (!prev || prev.turnIndex !== turnIndex) {
      lastHintStateRef.current = { turnIndex, count: revealedPositions.length };
      return;
    }
    if (revealedPositions.length > prev.count) {
      lastHintStateRef.current = { turnIndex, count: revealedPositions.length };
      playSoundRef.current?.('hint_revealed');
    }
  }, [phase, isDrawer, turnIndex, revealedPositions.length]);

  // SPEC 24: tic-tac en los últimos 5 s de dibujo, deduplicado por (turnIndex, secondsLeft)
  const drawingTickStateRef = useRef<{
    turnIndex: number;
    prevSeconds: number;
    ticked: Set<number>;
  } | null>(null);
  useEffect(() => {
    if (phase !== 'drawing') {
      drawingTickStateRef.current = null;
      return;
    }
    const prev = drawingTickStateRef.current;
    if (!prev || prev.turnIndex !== turnIndex) {
      drawingTickStateRef.current = {
        turnIndex,
        prevSeconds: drawingSecondsLeft,
        ticked: new Set(),
      };
      return;
    }
    const decreased = drawingSecondsLeft < prev.prevSeconds;
    prev.prevSeconds = drawingSecondsLeft;
    if (
      decreased &&
      drawingSecondsLeft >= 1 &&
      drawingSecondsLeft <= COUNTDOWN_TICK_SECONDS &&
      !prev.ticked.has(drawingSecondsLeft)
    ) {
      prev.ticked.add(drawingSecondsLeft);
      playSoundRef.current?.('countdown_tick');
    }
  }, [phase, turnIndex, drawingSecondsLeft]);

  const handleOpenRoomMenu = useCallback(() => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable)
    ) {
      active.blur();
    }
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
  } else if (phase === 'choosing') {
    if (isDrawer) {
      screen = (
        <SecretWordScreen
          key={`choose-${turnIndex}`}
          round={round}
          totalRounds={totalRounds}
          drawNumber={currentDrawerDrawNumber}
          initialSeconds={CHOOSE_WORD_SECONDS}
          totalChooseSeconds={CHOOSE_WORD_SECONDS}
          wordCategory={wordCategory}
          usedWords={usedWords}
          onSubmitWord={handleSubmitWord}
          onTimeout={handleChooseWordTimeout}
          onOpenRoomMenu={handleOpenRoomMenu}
          isRoomMenuOpen={isRoomMenuOpen}
          sound={sound}
        />
      );
    } else {
      screen = (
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
    }
  } else if (phase === 'drawing' || phase === 'reveal') {
    // Same keys in both phases so the canvas keeps its strokes during the reveal
    const locked = phase === 'reveal';

    if (isDrawer) {
      screen = (
        <DrawerCanvasScreen
          key={`draw-${turnIndex}`}
          secretWord={secretWord}
          round={round}
          totalRounds={totalRounds}
          totalSeconds={turnDuration}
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
          onOpenRoomMenu={handleOpenRoomMenu}
          isRoomMenuOpen={isRoomMenuOpen}
          sound={sound}
        />
      );
    } else {
      screen = (
        <GuesserScreen
          key={`guess-${turnIndex}`}
          drawerName={drawerMeta.nickname}
          drawerColorIndex={drawerMeta.colorIndex}
          round={round}
          totalRounds={totalRounds}
          secretWord={secretWord}
          totalSeconds={turnDuration}
          secondsLeft={drawingSecondsLeft}
          liveStrokes={liveStrokes}
          guesses={guesses}
          locked={locked}
          winnerName={winnerName}
          onSubmitGuess={handleSubmitGuess}
          revealedPositions={revealedPositions}
          announcement={locked ? announcement : null}
          onOpenRoomMenu={handleOpenRoomMenu}
          isRoomMenuOpen={isRoomMenuOpen}
          sound={sound}
        />
      );
    }
  } else if (phase === 'turn-end') {
    screen = (
      <TurnSummaryScreen
        key={`summary-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawerName={drawerMeta.nickname}
        reason={turnEndReason}
        winnerName={winnerName}
        secretWord={revealedWord}
        earnedPoints={turnEarnedPoints}
        standings={standings}
        currentPlayerId={currentPlayerId}
        nextDrawerName={nextDrawerMeta?.nickname ?? null}
        nextDrawerColorIndex={nextDrawerMeta?.colorIndex ?? 0}
        isFinalTurn={nextTurnCandidate === null}
        summarySeconds={TURN_SUMMARY_SECONDS}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else {
    const playAgainMode: PlayAgainMode = !isHost
      ? 'waiting'
      : players.length >= MIN_PLAYERS
        ? 'restart'
        : 'lobby';

    screen = (
      <ResultsScreen
        totalRounds={totalRounds}
        standings={standings}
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
      <HowToPlaySheet open={activeOverlay === 'help'} onClose={handleCloseOverlay} />
    </>
  );
}
