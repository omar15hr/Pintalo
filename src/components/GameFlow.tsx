import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CHOOSE_WORD_SECONDS,
  DEFAULT_TOTAL_ROUNDS,
  TURN_SUMMARY_SECONDS,
} from '../lib/constants';
import type {
  DrawStroke,
  GameBroadcastEvent,
  GameStartConfig,
  NormalizedPoint,
  Player,
  TurnDuration,
  TurnEndReason,
} from '../types/room';
import { DrawerCanvasScreen } from './DrawerCanvasScreen';
import { GuesserScreen, type GuessItem } from './GuesserScreen';
import { ResultsScreen, type PlayerScore } from './ResultsScreen';
import { SecretWordScreen } from './SecretWordScreen';
import { TurnSummaryScreen, type TurnEarnedItem } from './TurnSummaryScreen';
import { WaitingForWordScreen, type WaitingPlayerRow } from './WaitingForWordScreen';

type GamePhase = 'choosing' | 'drawing' | 'turn-end' | 'results';

interface ScheduledTurn {
  round: number;
  drawerId: string;
}

interface GameFlowProps {
  players: Player[];
  currentPlayerId: string;
  isHost: boolean;
  turnDuration: TurnDuration;
  gameStartConfig: GameStartConfig | null;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  onReturnToLobby: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

const DRAWER_BONUS_PER_GUESSER = 50;

function normalizeForCompare(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

function isCloseGuess(guess: string, secret: string): boolean {
  const g = normalizeForCompare(guess);
  const s = normalizeForCompare(secret);
  if (!g || !s || g === s) return false;
  const dist = levenshtein(g, s);
  return s.length <= 4 ? dist === 1 : dist <= 2;
}

export function GameFlow({
  players,
  currentPlayerId,
  isHost,
  turnDuration,
  gameStartConfig,
  sendGameEvent,
  subscribeGameEvents,
  onReturnToLobby,
  onLeaveRoom,
}: GameFlowProps) {
  const totalRounds = gameStartConfig?.totalRounds ?? DEFAULT_TOTAL_ROUNDS;

  const [initialOrder] = useState<string[]>(() =>
    gameStartConfig && gameStartConfig.turnOrder.length > 0
      ? gameStartConfig.turnOrder
      : players.map((p) => p.id),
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

  const schedule = useMemo<ScheduledTurn[]>(() => {
    const turns: ScheduledTurn[] = [];
    for (let r = 1; r <= totalRounds; r++) {
      for (const drawerId of initialOrder) {
        turns.push({ round: r, drawerId });
      }
    }
    return turns;
  }, [initialOrder, totalRounds]);

  const [phase, setPhase] = useState<GamePhase>('choosing');
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [round, setRound] = useState<number>(schedule[0]?.round ?? 1);
  const [drawerId, setDrawerId] = useState<string>(
    schedule[0]?.drawerId ?? players[0]?.id ?? currentPlayerId,
  );
  const [secretWord, setSecretWord] = useState<string>('');
  const [drawingSecondsLeft, setDrawingSecondsLeft] = useState<number>(turnDuration);

  const [liveStrokes, setLiveStrokes] = useState<DrawStroke[]>([]);
  const [guesses, setGuesses] = useState<GuessItem[]>([]);
  const [guessedPlayerIds, setGuessedPlayerIds] = useState<string[]>([]);
  const [recentWrongAttempts, setRecentWrongAttempts] = useState<string[]>([]);

  const [turnEndReason, setTurnEndReason] = useState<TurnEndReason>('time_up');
  const [revealedWord, setRevealedWord] = useState<string | null>(null);
  const [turnEarnedPoints, setTurnEarnedPoints] = useState<TurnEarnedItem[]>([]);

  const [scores, setScores] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const id of initialOrder) map[id] = 0;
    return map;
  });

  const [fastestGuess, setFastestGuess] = useState<{ playerName: string; seconds: number } | null>(
    null,
  );
  const [bestDrawing, setBestDrawing] = useState<{
    drawerName: string;
    word: string;
    guessedCount: number;
  } | null>(null);

  // Refs for reading fresh values inside event listeners without re-subscribing
  const stateRef = useRef({
    phase,
    turnIndex,
    drawerId,
    secretWord,
    guessedPlayerIds,
  });
  stateRef.current = {
    phase,
    turnIndex,
    drawerId,
    secretWord,
    guessedPlayerIds,
  };

  const turnEndedSentRef = useRef<number>(-1);
  const turnAdvancedSentRef = useRef<number>(-1);
  const seenGuessIdsRef = useRef<Set<string>>(new Set());

  const findNextValidTurn = useCallback(
    (fromTurnIndex: number): { index: number; turn: ScheduledTurn } | null => {
      if (players.length < 2) return null;
      const activeIds = new Set(players.map((p) => p.id));
      for (let i = fromTurnIndex + 1; i < schedule.length; i++) {
        if (activeIds.has(schedule[i].drawerId)) {
          return { index: i, turn: schedule[i] };
        }
      }
      return null;
    },
    [players, schedule],
  );

  const emitTurnEnd = useCallback(
    (forTurnIndex: number, reason: TurnEndReason, word: string | null) => {
      if (turnEndedSentRef.current >= forTurnIndex) return;
      turnEndedSentRef.current = forTurnIndex;
      sendGameEvent({
        type: 'turn:end',
        turnIndex: forTurnIndex,
        reason,
        secretWord: word,
      });
    },
    [sendGameEvent],
  );

  // Subscribe to all game & drawing broadcast events
  useEffect(() => {
    return subscribeGameEvents((event) => {
      const current = stateRef.current;

      if (event.type === 'turn:word_selected') {
        if (event.turnIndex !== current.turnIndex) return;
        setSecretWord(event.word);
        setLiveStrokes([]);
        setGuesses([]);
        setGuessedPlayerIds([]);
        setRecentWrongAttempts([]);
        setTurnEarnedPoints([]);
        setDrawingSecondsLeft(turnDuration);
        setPhase('drawing');
        return;
      }

      if (event.type === 'turn:guess') {
        if (event.turnIndex !== current.turnIndex || current.phase !== 'drawing') return;
        if (seenGuessIdsRef.current.has(event.guessId)) return;
        seenGuessIdsRef.current.add(event.guessId);

        const isOwn = event.playerId === currentPlayerId;
        const displayName = isOwn ? 'Tú' : event.playerName;

        if (event.isCorrect) {
          setGuessedPlayerIds((prev) =>
            prev.includes(event.playerId) ? prev : [...prev, event.playerId],
          );

          setGuesses((prev) => [
            ...prev,
            {
              id: event.guessId,
              playerName: displayName,
              text: '',
              status: 'correct',
              points: event.points,
              isOwn,
            },
          ]);

          // Award points to guesser and drawer
          const activeDrawerId = current.drawerId;
          setScores((prev) => ({
            ...prev,
            [event.playerId]: (prev[event.playerId] ?? 0) + event.points,
            [activeDrawerId]: (prev[activeDrawerId] ?? 0) + DRAWER_BONUS_PER_GUESSER,
          }));

          const guesserMeta = getPlayerMeta(event.playerId);
          const drawerMeta = getPlayerMeta(activeDrawerId);

          setTurnEarnedPoints((prev) => {
            const withoutDrawer = prev.filter((item) => item.role !== 'drawer');
            const existingDrawer = prev.find((item) => item.role === 'drawer');
            const nextDrawerPoints = (existingDrawer?.points ?? 0) + DRAWER_BONUS_PER_GUESSER;
            return [
              ...withoutDrawer,
              {
                playerId: event.playerId,
                playerName: guesserMeta.nickname,
                colorIndex: guesserMeta.colorIndex,
                points: event.points,
                role: 'guesser',
              },
              {
                playerId: activeDrawerId,
                playerName: drawerMeta.nickname,
                colorIndex: drawerMeta.colorIndex,
                points: nextDrawerPoints,
                role: 'drawer',
              },
            ];
          });

          setFastestGuess((prev) => {
            if (!prev || event.elapsedSeconds < prev.seconds) {
              return { playerName: event.playerName, seconds: event.elapsedSeconds };
            }
            return prev;
          });
        } else {
          const close = isOwn && isCloseGuess(event.text, current.secretWord);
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
        if (event.turnIndex !== current.turnIndex || current.phase === 'turn-end' || current.phase === 'results') {
          return;
        }
        turnEndedSentRef.current = Math.max(turnEndedSentRef.current, event.turnIndex);

        // Update best drawing award if at least one person guessed
        const guessedCount = current.guessedPlayerIds.length;
        if (guessedCount > 0 && event.secretWord) {
          const drawerMeta = getPlayerMeta(current.drawerId);
          setBestDrawing((prev) => {
            if (!prev || guessedCount > prev.guessedCount) {
              return {
                drawerName: drawerMeta.nickname,
                word: event.secretWord!,
                guessedCount,
              };
            }
            return prev;
          });
        }

        setTurnEndReason(event.reason);
        setRevealedWord(event.secretWord);
        setPhase('turn-end');
        return;
      }

      if (event.type === 'turn:next') {
        if (event.turnIndex <= current.turnIndex && current.phase !== 'turn-end') return;
        seenGuessIdsRef.current.clear();
        setTurnIndex(event.turnIndex);
        setRound(event.round);
        setDrawerId(event.drawerId);
        setSecretWord('');
        setRevealedWord(null);
        setLiveStrokes([]);
        setGuesses([]);
        setGuessedPlayerIds([]);
        setRecentWrongAttempts([]);
        setTurnEarnedPoints([]);
        setDrawingSecondsLeft(turnDuration);
        setPhase('choosing');
        return;
      }

      if (event.type === 'game:finish') {
        setPhase('results');
        return;
      }

      // Live drawing events (ignore our own broadcasts; drawer renders locally)
      if (event.turnIndex !== current.turnIndex || current.phase !== 'drawing') return;
      if (event.senderId === currentPlayerId) return;

      if (event.type === 'draw:stroke_start') {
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
        setLiveStrokes((prev) => prev.slice(0, -1));
      } else if (event.type === 'draw:clear') {
        setLiveStrokes([]);
      }
    });
  }, [subscribeGameEvents, currentPlayerId, turnDuration, getPlayerMeta]);

  // Countdown timer during drawing phase
  useEffect(() => {
    if (phase !== 'drawing') return;
    if (drawingSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setDrawingSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, drawingSecondsLeft]);

  // Host: end turn when drawing timer reaches 0
  useEffect(() => {
    if (!isHost || phase !== 'drawing') return;
    if (drawingSecondsLeft <= 0) {
      emitTurnEnd(turnIndex, 'time_up', secretWord || null);
    }
  }, [isHost, phase, drawingSecondsLeft, turnIndex, secretWord, emitTurnEnd]);

  // Host: end turn when all active guessers have guessed the word
  useEffect(() => {
    if (!isHost || phase !== 'drawing') return;
    const activeGuessers = players.filter((p) => p.id !== drawerId);
    if (activeGuessers.length === 0) return;

    const allGuessed = activeGuessers.every((g) => guessedPlayerIds.includes(g.id));
    if (!allGuessed) return;

    const timer = window.setTimeout(() => {
      emitTurnEnd(turnIndex, 'all_guessed', secretWord || null);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [isHost, phase, players, drawerId, guessedPlayerIds, turnIndex, secretWord, emitTurnEnd]);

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

      const next = findNextValidTurn(turnIndex);
      if (next) {
        sendGameEvent({
          type: 'turn:next',
          turnIndex: next.index,
          round: next.turn.round,
          drawerId: next.turn.drawerId,
        });
      } else {
        sendGameEvent({
          type: 'game:finish',
          turnIndex,
        });
      }
    }, TURN_SUMMARY_SECONDS * 1000);

    return () => window.clearTimeout(timer);
  }, [isHost, phase, turnIndex, findNextValidTurn, sendGameEvent]);

  const isDrawer = currentPlayerId === drawerId;
  const drawerMeta = getPlayerMeta(drawerId);
  const nextTurnCandidate = useMemo(
    () => findNextValidTurn(turnIndex),
    [findNextValidTurn, turnIndex],
  );
  const nextDrawerMeta = nextTurnCandidate ? getPlayerMeta(nextTurnCandidate.turn.drawerId) : null;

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
    emitTurnEnd(turnIndex, 'word_timeout', null);
  }, [emitTurnEnd, turnIndex]);

  const handleStrokeStart = useCallback(
    (strokeId: string, color: string, sizeRatio: number, point: NormalizedPoint) => {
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
    sendGameEvent({
      type: 'draw:undo',
      turnIndex,
      senderId: currentPlayerId,
    });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  const handleClear = useCallback(() => {
    sendGameEvent({
      type: 'draw:clear',
      turnIndex,
      senderId: currentPlayerId,
    });
  }, [sendGameEvent, turnIndex, currentPlayerId]);

  // Callback for guesser
  const handleSubmitGuess = useCallback(
    (rawText: string) => {
      if (guessedPlayerIds.includes(currentPlayerId)) return;
      const myMeta = getPlayerMeta(currentPlayerId);
      const isCorrect =
        normalizeForCompare(rawText) === normalizeForCompare(secretWord) && secretWord.length > 0;
      const elapsedSeconds = Math.max(1, turnDuration - drawingSecondsLeft);
      const points = isCorrect
        ? Math.max(80, Math.round(100 + (drawingSecondsLeft / Math.max(1, turnDuration)) * 120))
        : 0;

      sendGameEvent({
        type: 'turn:guess',
        turnIndex,
        guessId: crypto.randomUUID(),
        playerId: currentPlayerId,
        playerName: myMeta.nickname,
        text: isCorrect ? '' : rawText,
        isCorrect,
        points,
        elapsedSeconds,
      });
    },
    [
      guessedPlayerIds,
      currentPlayerId,
      getPlayerMeta,
      secretWord,
      turnDuration,
      drawingSecondsLeft,
      sendGameEvent,
      turnIndex,
    ],
  );

  const waitingPlayerRows = useMemo<WaitingPlayerRow[]>(
    () =>
      players.map((player) => {
        const meta = getPlayerMeta(player.id);
        return {
          player,
          colorIndex: meta.colorIndex,
          score: scores[player.id] ?? 0,
          isDrawer: player.id === drawerId,
          isNextUp: nextTurnCandidate?.turn.drawerId === player.id && player.id !== drawerId,
        };
      }),
    [players, getPlayerMeta, scores, drawerId, nextTurnCandidate],
  );

  const guessedBadges = useMemo(
    () =>
      guessedPlayerIds.map((id) => {
        const meta = getPlayerMeta(id);
        return {
          id,
          initial: meta.nickname.charAt(0),
          colorIndex: meta.colorIndex,
        };
      }),
    [guessedPlayerIds, getPlayerMeta],
  );

  const standings = useMemo<PlayerScore[]>(() => {
    const ids = Array.from(new Set([...initialOrder, ...players.map((p) => p.id)]));
    return ids.map((id) => {
      const meta = getPlayerMeta(id);
      return {
        id,
        nickname: meta.nickname,
        score: scores[id] ?? 0,
        colorIndex: meta.colorIndex,
      };
    });
  }, [initialOrder, players, getPlayerMeta, scores]);

  if (phase === 'choosing') {
    if (isDrawer) {
      return (
        <SecretWordScreen
          key={`choose-${turnIndex}`}
          round={round}
          totalRounds={totalRounds}
          initialSeconds={CHOOSE_WORD_SECONDS}
          totalChooseSeconds={CHOOSE_WORD_SECONDS}
          onSubmitWord={handleSubmitWord}
          onTimeout={handleChooseWordTimeout}
        />
      );
    }

    return (
      <WaitingForWordScreen
        key={`wait-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawerName={drawerMeta.nickname}
        drawerColorIndex={drawerMeta.colorIndex}
        currentPlayerId={currentPlayerId}
        players={waitingPlayerRows}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
      />
    );
  }

  if (phase === 'drawing') {
    const totalGuessers = Math.max(1, players.filter((p) => p.id !== drawerId).length);

    if (isDrawer) {
      return (
        <DrawerCanvasScreen
          key={`draw-${turnIndex}`}
          secretWord={secretWord}
          totalSeconds={turnDuration}
          secondsLeft={drawingSecondsLeft}
          guessedPlayers={guessedBadges}
          totalGuessers={totalGuessers}
          recentAttempts={recentWrongAttempts}
          onStrokeStart={handleStrokeStart}
          onStrokePoints={handleStrokePoints}
          onStrokeEnd={handleStrokeEnd}
          onUndo={handleUndo}
          onClear={handleClear}
        />
      );
    }

    return (
      <GuesserScreen
        key={`guess-${turnIndex}`}
        drawerName={drawerMeta.nickname}
        round={round}
        totalRounds={totalRounds}
        secretWord={secretWord}
        totalSeconds={turnDuration}
        secondsLeft={drawingSecondsLeft}
        liveStrokes={liveStrokes}
        guesses={guesses}
        hasGuessed={guessedPlayerIds.includes(currentPlayerId)}
        onSubmitGuess={handleSubmitGuess}
      />
    );
  }

  if (phase === 'turn-end') {
    return (
      <TurnSummaryScreen
        key={`summary-${turnIndex}`}
        round={round}
        totalRounds={totalRounds}
        drawerName={drawerMeta.nickname}
        reason={turnEndReason}
        secretWord={revealedWord}
        earnedPoints={turnEarnedPoints}
        nextDrawerName={nextDrawerMeta?.nickname ?? null}
        nextDrawerColorIndex={nextDrawerMeta?.colorIndex ?? 0}
        isFinalTurn={nextTurnCandidate === null}
        summarySeconds={TURN_SUMMARY_SECONDS}
      />
    );
  }

  return (
    <ResultsScreen
      totalRounds={totalRounds}
      standings={standings}
      fastestGuesserLabel={
        fastestGuess ? `${fastestGuess.playerName} · ${fastestGuess.seconds} s` : 'Sin aciertos'
      }
      bestDrawingLabel={
        bestDrawing
          ? `${bestDrawing.drawerName} · ${bestDrawing.word.toLowerCase()}`
          : 'Sin dibujos acertados'
      }
      canPlayAgain={isHost}
      onPlayAgain={onReturnToLobby}
      onLeaveRoom={onLeaveRoom}
    />
  );
}
