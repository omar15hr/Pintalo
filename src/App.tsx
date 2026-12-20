import { useEffect, useState } from 'react';
import { GamePlaceholderScreen } from './components/GamePlaceholderScreen';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { useRoom } from './hooks/useRoom';
import { normalizeRoomCode } from './lib/roomCode';
import type { RoomErrorCode } from './types/room';

const ERROR_MESSAGES: Record<RoomErrorCode, string> = {
  ROOM_NOT_FOUND: 'Sala no encontrada. Verifica el código de 4 letras e inténtalo de nuevo.',
  ROOM_FULL: 'La sala está llena (máximo 12 jugadores).',
  GAME_ALREADY_STARTED: 'La partida ya comenzó. Espera a que termine o crea otra sala.',
  MISSING_ENV:
    'Falta configurar Supabase. Crea un archivo .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver .env.example).',
  CONNECTION_ERROR:
    'No se pudo conectar con Supabase Realtime. Revisa tu conexión y las credenciales en .env.local.',
};

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('room') ?? '');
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

export default function App() {
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const room = useRoom();

  useEffect(() => {
    if (room.isConnected && room.code) {
      updateRoomQueryParam(room.code);
    }
  }, [room.isConnected, room.code]);

  const handleLeaveRoom = async () => {
    await room.leaveRoom();
    updateRoomQueryParam(null);
  };

  if (!room.isConnected || !room.code) {
    return (
      <HomeScreen
        initialRoomCode={initialRoomCode}
        isJoining={room.isJoining}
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
      <GamePlaceholderScreen
        code={room.code}
        players={room.players}
        currentPlayerId={room.currentPlayerId}
        hostId={room.hostId}
        isHost={room.isHost}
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
      onStartGame={room.startGame}
      onLeaveRoom={handleLeaveRoom}
    />
  );
}
