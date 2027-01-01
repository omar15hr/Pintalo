import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ConnectionBanner } from './components/overlays/ConnectionBanner';
import { ExitConfirmDialog, type ExitDialogContext } from './components/overlays/ExitConfirmDialog';
import { getPreviewScreenFromUrl } from './features/preview/previewParams';
import { useRoom } from './hooks/room/useRoom';
import { useExitGuard } from './hooks/useExitGuard';
import { useSound } from './hooks/useSound';
import { useWakeLock } from './hooks/useWakeLock';
import { normalizeRoomCode } from './lib/roomCode';
import { loadSession } from './lib/session';
import { HomeScreen } from './screens/home/HomeScreen';
import { LobbyScreen } from './screens/lobby/LobbyScreen';
import type { RoomErrorCode } from './types/room';

const loadGameFlow = () =>
  import('./features/game/GameFlow').then((mod) => ({ default: mod.GameFlow }));
const GameFlow = lazy(loadGameFlow);

const PreviewRouter = lazy(() =>
  import('./features/preview/PreviewRouter').then((mod) => ({ default: mod.PreviewRouter })),
);

function GameFlowFallback() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col items-center justify-center px-5 py-7">
      <div
        role="status"
        aria-live="polite"
        className="flex items-center justify-center gap-2.5 rounded-2xl border-2 border-ink bg-paper px-4 py-3 font-display text-[16px] font-bold text-ink"
      >
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin motion-reduce:animate-none rounded-full border-[2.5px] border-ink border-t-transparent"
        />
        Cargando partida…
      </div>
    </main>
  );
}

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

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('room') ?? '');
}

function updateRoomQueryParam(code: string | null): string {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
  return nextUrl;
}

export default function App() {
  const [previewScreen] = useState<string | null>(() => getPreviewScreenFromUrl());
  const [initialRoomCode, setInitialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const sound = useSound();
  const room = useRoom();
  const { rejoinRoom, leaveRoom } = room;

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

  const expectedUrlRef = useRef<string>(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );
  const getExpectedUrl = useCallback(() => expectedUrlRef.current, []);

  // Global Back-button confirmation guard (disabled in ?preview=... mode, SPEC 15)
  const exitGuard = useExitGuard({
    enabled: !previewScreen,
    getExpectedUrl,
  });

  useEffect(() => {
    if (previewScreen) return;
    if (room.isConnected && room.code) {
      expectedUrlRef.current = updateRoomQueryParam(room.code);
    }
  }, [previewScreen, room.isConnected, room.code]);

  // Preload GameFlow chunk while waiting in the lobby so starting a game is instant.
  useEffect(() => {
    if (previewScreen || !room.isConnected || room.status !== 'lobby') return;
    const timer = window.setTimeout(() => {
      void loadGameFlow();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [previewScreen, room.isConnected, room.status]);

  const handleLeaveRoom = useCallback(async () => {
    await leaveRoom();
    expectedUrlRef.current = updateRoomQueryParam(null);
    setInitialRoomCode('');
  }, [leaveRoom]);

  if (previewScreen) {
    return (
      <Suspense fallback={null}>
        <PreviewRouter screen={previewScreen} sound={sound} />
      </Suspense>
    );
  }

  const exitContext: ExitDialogContext =
    !room.isConnected || !room.code
      ? 'home'
      : room.status === 'playing'
        ? 'game'
        : 'lobby';

  let content: ReactNode;

  if (!room.isConnected || !room.code) {
    content = (
      <HomeScreen
        initialRoomCode={initialRoomCode}
        isJoining={room.isJoining}
        isRejoining={room.isAutoRejoining}
        error={room.error}
        errorMessage={room.error ? ERROR_MESSAGES[room.error] : null}
        onCreateRoom={room.createRoom}
        onJoinRoom={room.joinRoom}
        onClearError={room.clearError}
        sound={sound}
      />
    );
  } else if (room.status === 'playing') {
    content = (
      <Suspense fallback={<GameFlowFallback />}>
        <GameFlow
          key={room.gameStartConfig?.startedAt ?? 'active-game'}
          roomCode={room.code}
          players={room.players}
          currentPlayerId={room.currentPlayerId}
          isHost={room.isHost}
          gameStartConfig={room.gameStartConfig}
          isRejoining={room.isRejoining}
          resyncNonce={room.resyncNonce}
          rejoinMode={room.rejoinMode}
          onRejoinHandled={room.clearRejoining}
          onRetryRejoin={room.retryConnection}
          sendGameEvent={room.sendGameEvent}
          subscribeGameEvents={room.subscribeGameEvents}
          onRestartGame={room.startGame}
          onReturnToLobby={room.returnToLobby}
          onLeaveRoom={handleLeaveRoom}
          sound={sound}
        />
      </Suspense>
    );
  } else {
    content = (
      <LobbyScreen
        code={room.code}
        players={room.players}
        currentPlayerId={room.currentPlayerId}
        hostId={room.hostId}
        isHost={room.isHost}
        canStartGame={room.canStartGame}
        totalRounds={room.totalRounds}
        gameMode={room.gameMode}
        onChangeTotalRounds={room.setTotalRounds}
        onChangeGameMode={room.setGameMode}
        onStartGame={room.startGame}
        onLeaveRoom={handleLeaveRoom}
        sound={sound}
      />
    );
  }

  return (
    <>
      {content}
      <ConnectionBanner visible={room.isConnected && room.isConnectionLost} />
      <ExitConfirmDialog
        status={exitGuard.status}
        context={exitContext}
        onStay={exitGuard.stay}
        onConfirmExit={exitGuard.confirmExit}
      />
    </>
  );
}
