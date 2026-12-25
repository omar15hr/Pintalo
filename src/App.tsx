import { useEffect, useRef, useState } from 'react';
import { DrawerCanvasScreen } from './components/DrawerCanvasScreen';
import { GameFlow } from './components/GameFlow';
import { GuesserScreen, type GuessItem } from './components/GuesserScreen';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { ResultsScreen, type PlayerScore } from './components/ResultsScreen';
import { SecretWordScreen } from './components/SecretWordScreen';
import type { Announcement } from './components/TurnAnnouncement';
import { useRoom } from './hooks/useRoom';
import { useWakeLock } from './hooks/useWakeLock';
import { CHOOSE_WORD_SECONDS } from './lib/constants';
import { normalizeRoomCode } from './lib/roomCode';
import { loadSession } from './lib/session';
import type { Player, RoomErrorCode, TurnDuration } from './types/room';

const ERROR_MESSAGES: Record<RoomErrorCode, string> = {
  ROOM_NOT_FOUND: 'Sala no encontrada. Verifica el código de 4 letras e inténtalo de nuevo.',
  ROOM_FULL: 'La sala está llena (máximo 12 jugadores).',
  GAME_ALREADY_STARTED: 'La partida ya comenzó. Espera a que termine o crea otra sala.',
  MISSING_ENV:
    'Falta configurar Supabase. Crea un archivo .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver .env.example).',
  CONNECTION_ERROR:
    'No se pudo conectar con Supabase Realtime. Revisa tu conexión y las credenciales en .env.local.',
  REJOIN_FAILED: 'No se pudo entrar a la partida. Puede que ya haya terminado.',
};

const PREVIEW_PLAYERS: Player[] = [
  { id: 'p-sofia', nickname: 'Sofía', joinedAt: 1 },
  { id: 'p-martina', nickname: 'Martina', joinedAt: 2 },
  { id: 'p-diego', nickname: 'Diego', joinedAt: 3 },
  { id: 'p-tomas', nickname: 'Tomás', joinedAt: 4 },
  { id: 'p-camila', nickname: 'Camila', joinedAt: 5 },
];

const PREVIEW_GUESSES: GuessItem[] = [
  { id: '0', playerName: 'Camila', text: 'perro', status: 'normal' },
  { id: '1', playerName: 'Diego', text: 'caballo', status: 'normal' },
  { id: '2', playerName: 'Tomás', text: 'llama', status: 'normal' },
  { id: '3', playerName: 'Camila', text: 'dinosaurio', status: 'normal' },
  { id: '4', playerName: 'Tú', text: 'cebra', status: 'close', isOwn: true },
];

const PREVIEW_STANDINGS: PlayerScore[] = [
  { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
  { id: 'p-martina', nickname: 'Martina', score: 1240, colorIndex: 1 },
  { id: 'p-diego', nickname: 'Diego', score: 980, colorIndex: 2 },
  { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
  { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
];

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('room') ?? '');
}

function getPreviewScreenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('preview');
}

/** `&anuncio=acierto|tiempo`: tarjeta de fin de turno en las vistas previas 4 y 5. */
function getPreviewAnnouncementFromUrl(): Announcement | null {
  const kind = new URLSearchParams(window.location.search).get('anuncio');
  if (kind === 'acierto') {
    return { kind: 'guessed', winnerName: 'Diego', isOwn: false, word: 'jirafa' };
  }
  if (kind === 'tiempo') return { kind: 'time_up', word: 'jirafa' };
  return null;
}

/** `&teclado=1`: vista previa 5 como si el teclado del móvil estuviera abierto (SPEC 13). */
function getPreviewKeyboardOpenFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('teclado') === '1';
}

function updateRoomQueryParam(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

function PreviewRouter({ screen }: { screen: string }) {
  const [step, setStep] = useState(screen);
  const [turnDuration, setTurnDuration] = useState<TurnDuration>(75);
  const [announcement] = useState<Announcement | null>(() => getPreviewAnnouncementFromUrl());
  const [keyboardOpen] = useState(() => getPreviewKeyboardOpenFromUrl());

  if (step === '1' || step === '7') {
    return (
      <HomeScreen
        defaultHelpOpen={step === '7'}
        initialRoomCode="KPL"
        defaultNickname="Sofía"
        isJoining={false}
        error={null}
        errorMessage={null}
        onCreateRoom={async () => {
          setStep('2');
          return true;
        }}
        onJoinRoom={async () => {
          setStep('2');
          return true;
        }}
        onClearError={() => {}}
      />
    );
  }

  if (step === '2') {
    return (
      <LobbyScreen
        code="KPLM"
        players={PREVIEW_PLAYERS}
        currentPlayerId="p-sofia"
        hostId="p-sofia"
        isHost={true}
        canStartGame={true}
        turnDuration={turnDuration}
        onChangeTurnDuration={async (d) => setTurnDuration(d)}
        onStartGame={async () => setStep('3')}
        onLeaveRoom={async () => setStep('1')}
      />
    );
  }

  if (step === '3') {
    return (
      <SecretWordScreen
        round={2}
        totalRounds={3}
        initialSeconds={CHOOSE_WORD_SECONDS}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
        initialWord="jirafa"
        onSubmitWord={() => setStep('4')}
      />
    );
  }

  if (step === '4') {
    return (
      <DrawerCanvasScreen
        secretWord="JIRAFA"
        round={2}
        totalRounds={3}
        totalSeconds={75}
        initialSeconds={47}
        recentAttempts={['caballo', 'llama', 'dinosaurio']}
        previewIllustration={true}
        locked={announcement !== null}
        announcement={announcement}
        onViewAsGuesser={() => setStep('5')}
      />
    );
  }

  if (step === '5') {
    return (
      <GuesserScreen
        drawerName="Martina"
        drawerColorIndex={1}
        round={2}
        totalRounds={3}
        secretWord="jirafa"
        totalSeconds={75}
        initialSeconds={32}
        initialGuesses={PREVIEW_GUESSES}
        previewIllustration={true}
        revealedPositions={[2]}
        locked={announcement !== null}
        winnerName={announcement?.kind === 'guessed' ? announcement.winnerName : null}
        announcement={announcement}
        onReact={() => {}}
        previewKeyboardOpen={keyboardOpen}
        onFinishGame={() => setStep('6')}
      />
    );
  }

  return (
    <ResultsScreen
      totalRounds={3}
      standings={PREVIEW_STANDINGS}
      fastestGuesserLabel="Sofía · 4 s"
      fastestDrawingLabel="Martina · jirafa · 8 s"
      playAgainMode="restart"
      onPlayAgain={() => setStep('2')}
      onLeaveRoom={() => setStep('1')}
    />
  );
}

export default function App() {
  const [previewScreen] = useState<string | null>(() => getPreviewScreenFromUrl());
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const room = useRoom();
  const { rejoinRoom } = room;

  // Keep the screen on while in a room (lobby and game)
  useWakeLock(room.isConnected && !previewScreen);

  // Reload with `?room=CODE` of the saved session: go back on our own, once
  const autoRejoinStartedRef = useRef(false);
  useEffect(() => {
    if (previewScreen || autoRejoinStartedRef.current) return;
    autoRejoinStartedRef.current = true;
    if (initialRoomCode && loadSession()?.code === initialRoomCode) {
      void rejoinRoom();
    }
  }, [previewScreen, initialRoomCode, rejoinRoom]);

  useEffect(() => {
    if (previewScreen) return;
    if (room.isConnected && room.code) {
      updateRoomQueryParam(room.code);
    }
  }, [previewScreen, room.isConnected, room.code]);

  if (previewScreen && ['1', '2', '3', '4', '5', '6', '7'].includes(previewScreen)) {
    return <PreviewRouter screen={previewScreen} />;
  }

  const handleLeaveRoom = async () => {
    await room.leaveRoom();
    updateRoomQueryParam(null);
  };

  if (!room.isConnected || !room.code) {
    return (
      <HomeScreen
        initialRoomCode={initialRoomCode}
        isJoining={room.isJoining}
        isRejoining={room.isAutoRejoining}
        error={room.error}
        errorMessage={room.error ? ERROR_MESSAGES[room.error] : null}
        onCreateRoom={room.createRoom}
        onJoinRoom={room.joinRoom}
        onClearError={room.clearError}
      />
    );
  }

  if (room.status === 'playing') {
    return (
      <GameFlow
        key={room.gameStartConfig?.startedAt ?? 'active-game'}
        players={room.players}
        currentPlayerId={room.currentPlayerId}
        isHost={room.isHost}
        turnDuration={room.turnDuration}
        gameStartConfig={room.gameStartConfig}
        isRejoining={room.isRejoining}
        rejoinMode={room.rejoinMode}
        onRejoinHandled={room.clearRejoining}
        sendGameEvent={room.sendGameEvent}
        subscribeGameEvents={room.subscribeGameEvents}
        onRestartGame={room.startGame}
        onReturnToLobby={room.returnToLobby}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  return (
    <LobbyScreen
      code={room.code}
      players={room.players}
      currentPlayerId={room.currentPlayerId}
      hostId={room.hostId}
      isHost={room.isHost}
      canStartGame={room.canStartGame}
      turnDuration={room.turnDuration}
      onChangeTurnDuration={room.setTurnDuration}
      onStartGame={room.startGame}
      onLeaveRoom={handleLeaveRoom}
    />
  );
}
