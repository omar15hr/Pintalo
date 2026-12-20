import { useMemo, useState } from 'react';
import { DEFAULT_TOTAL_ROUNDS } from '../lib/constants';
import type { Player, TurnDuration } from '../types/room';
import { DrawerCanvasScreen } from './DrawerCanvasScreen';
import { GuesserScreen, type GuessItem } from './GuesserScreen';
import { ResultsScreen, type PlayerScore } from './ResultsScreen';
import { SecretWordScreen } from './SecretWordScreen';

type GamePhase = 'secret-word' | 'drawer-canvas' | 'guesser' | 'results';

interface GameFlowProps {
  players: Player[];
  currentPlayerId: string;
  isHost: boolean;
  turnDuration: TurnDuration;
  onReturnToLobby: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export function GameFlow({
  players,
  currentPlayerId,
  isHost,
  turnDuration,
  onReturnToLobby,
  onLeaveRoom,
}: GameFlowProps) {
  const [phase, setPhase] = useState<GamePhase>('secret-word');
  const [secretWord, setSecretWord] = useState<string>('Jirafa');
  const [drawingDataUrl, setDrawingDataUrl] = useState<string | null>(null);

  const currentPlayer = players.find((p) => p.id === currentPlayerId) ?? players[0];
  const drawerName = currentPlayer?.nickname ?? 'Dibujante';

  const guessedBadges = useMemo(
    () =>
      players
        .filter((p) => p.id !== currentPlayerId)
        .slice(0, 2)
        .map((p, idx) => ({
          id: p.id,
          initial: p.nickname.charAt(0),
          colorIndex: idx,
        })),
    [players, currentPlayerId],
  );

  const initialGuesses = useMemo<GuessItem[]>(() => {
    const others = players.filter((p) => p.id !== currentPlayerId);
    const items: GuessItem[] = [];
    if (others[0]) {
      items.push({
        id: 'g-1',
        playerName: others[0].nickname,
        text: 'caballo',
        status: 'normal',
      });
    }
    if (others[1]) {
      items.push({
        id: 'g-2',
        playerName: others[1].nickname,
        text: 'llama',
        status: 'normal',
      });
    }
    return items;
  }, [players, currentPlayerId]);

  const standings = useMemo<PlayerScore[]>(() => {
    const baseScores = [1510, 1240, 980, 760, 615, 520, 440, 380, 310, 260, 200, 150];
    return players.map((player, index) => ({
      id: player.id,
      nickname: player.nickname,
      score: baseScores[index] ?? 100,
      colorIndex: index,
    }));
  }, [players]);

  if (phase === 'secret-word') {
    return (
      <SecretWordScreen
        round={1}
        totalRounds={DEFAULT_TOTAL_ROUNDS}
        onSubmitWord={(word) => {
          setSecretWord(word);
          setPhase('drawer-canvas');
        }}
      />
    );
  }

  if (phase === 'drawer-canvas') {
    return (
      <DrawerCanvasScreen
        secretWord={secretWord}
        totalSeconds={turnDuration}
        guessedPlayers={guessedBadges}
        totalGuessers={Math.max(1, players.length - 1)}
        recentAttempts={[]}
        onCanvasSnapshot={setDrawingDataUrl}
        onViewAsGuesser={(snapshot) => {
          if (snapshot) setDrawingDataUrl(snapshot);
          setPhase('guesser');
        }}
      />
    );
  }

  if (phase === 'guesser') {
    return (
      <GuesserScreen
        drawerName={drawerName}
        round={1}
        totalRounds={DEFAULT_TOTAL_ROUNDS}
        secretWord={secretWord}
        totalSeconds={turnDuration}
        drawingDataUrl={drawingDataUrl}
        initialGuesses={initialGuesses}
        onFinishGame={() => setPhase('results')}
      />
    );
  }

  const fastest = standings[0]?.nickname ?? drawerName;
  const bestDrawer = standings[1]?.nickname ?? drawerName;

  return (
    <ResultsScreen
      totalRounds={DEFAULT_TOTAL_ROUNDS}
      standings={standings}
      fastestGuesserLabel={`${fastest} · 4 s`}
      bestDrawingLabel={`${bestDrawer} · ${secretWord.toLowerCase()}`}
      canPlayAgain={isHost}
      onPlayAgain={onReturnToLobby}
      onLeaveRoom={onLeaveRoom}
    />
  );
}
