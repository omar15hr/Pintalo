import { useEffect, useState, type FormEvent } from 'react';
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_STORAGE_KEY,
  ROOM_CODE_LENGTH,
} from '../lib/constants';
import { isValidRoomCode, normalizeRoomCode } from '../lib/roomCode';
import type { RoomErrorCode } from '../types/room';

interface HomeScreenProps {
  initialRoomCode: string;
  isJoining: boolean;
  error: RoomErrorCode | null;
  errorMessage: string | null;
  onCreateRoom: (nickname: string) => Promise<boolean>;
  onJoinRoom: (code: string, nickname: string) => Promise<boolean>;
  onClearError: () => void;
}

function loadSavedNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_STORAGE_KEY, nickname);
  } catch {
    // Ignore storage errors in private browsing mode
  }
}

export function HomeScreen({
  initialRoomCode,
  isJoining,
  error,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
  onClearError,
}: HomeScreenProps) {
  const [nickname, setNickname] = useState<string>(() => loadSavedNickname());
  const [roomCode, setRoomCode] = useState<string>(() => normalizeRoomCode(initialRoomCode));
  const [nicknameError, setNicknameError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(normalizeRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  const isMissingEnv = error === 'MISSING_ENV';
  const trimmedNickname = nickname.trim();
  const canJoinWithCode = isValidRoomCode(roomCode);

  const validateNickname = (): boolean => {
    if (!trimmedNickname) {
      setNicknameError('Escribe tu nombre para continuar.');
      return false;
    }
    setNicknameError(null);
    saveNickname(trimmedNickname);
    return true;
  };

  const handleCreate = async () => {
    if (isMissingEnv || isJoining) return;
    if (!validateNickname()) return;
    await onCreateRoom(trimmedNickname);
  };

  const handleJoinSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMissingEnv || isJoining) return;
    if (!validateNickname()) return;
    if (!canJoinWithCode) return;
    await onJoinRoom(roomCode, trimmedNickname);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-8">
      <div className="mb-8 text-center">
        <span className="inline-block rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold tracking-wider text-indigo-300 uppercase">
          Juego grupal en vivo
        </span>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-white">
          Píntalo
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Dibuja en tu teléfono y adivina antes que el resto del grupo.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-rose-500/40 bg-rose-950/60 p-4 text-sm text-rose-100"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="leading-relaxed">{errorMessage}</p>
            {!isMissingEnv && (
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/60"
                aria-label="Cerrar aviso"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      <div className="space-y-6 rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
        <div>
          <label
            htmlFor="nickname-input"
            className="mb-2 block text-sm font-medium text-slate-200"
          >
            Tu nombre
          </label>
          <input
            id="nickname-input"
            type="text"
            value={nickname}
            maxLength={NICKNAME_MAX_LENGTH}
            autoComplete="nickname"
            placeholder="Ej. Omar"
            disabled={isJoining || isMissingEnv}
            onChange={(e) => {
              setNickname(e.target.value);
              if (nicknameError) setNicknameError(null);
            }}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-base text-white placeholder:text-slate-500 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none disabled:opacity-50"
          />
          {nicknameError && (
            <p className="mt-1.5 text-xs text-rose-400">{nicknameError}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleCreate}
          disabled={isJoining || isMissingEnv}
          className="w-full rounded-xl bg-indigo-500 px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isJoining ? 'Conectando...' : 'Crear sala nueva'}
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-800" />
          <span className="mx-3 shrink-0 text-xs font-medium text-slate-500 uppercase">
            o únete con código
          </span>
          <div className="flex-grow border-t border-slate-800" />
        </div>

        <form onSubmit={handleJoinSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="room-code-input"
              className="mb-2 block text-sm font-medium text-slate-200"
            >
              Código de sala ({ROOM_CODE_LENGTH} letras)
            </label>
            <input
              id="room-code-input"
              type="text"
              value={roomCode}
              maxLength={ROOM_CODE_LENGTH}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ABCD"
              disabled={isJoining || isMissingEnv}
              onChange={(e) => {
                setRoomCode(normalizeRoomCode(e.target.value));
                if (error && !isMissingEnv) onClearError();
              }}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.35em] text-white uppercase placeholder:tracking-[0.2em] placeholder:text-slate-600 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/30 focus:outline-none disabled:opacity-50"
            />
          </div>

          <button
            type="submit"
            disabled={isJoining || isMissingEnv || !canJoinWithCode}
            className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3.5 text-base font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isJoining ? 'Entrando...' : 'Unirse a sala'}
          </button>
        </form>
      </div>
    </main>
  );
}
