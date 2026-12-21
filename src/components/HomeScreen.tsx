import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_STORAGE_KEY,
  ROOM_CODE_LENGTH,
} from '../lib/constants';
import { isValidRoomCode, normalizeRoomCode } from '../lib/roomCode';
import type { RoomErrorCode } from '../types/room';
import { HowToPlaySheet } from './HowToPlaySheet';

interface HomeScreenProps {
  initialRoomCode: string;
  isJoining: boolean;
  /** Going back to the room of the saved session (automatic, after a reload). */
  isRejoining?: boolean;
  error: RoomErrorCode | null;
  errorMessage: string | null;
  onCreateRoom: (nickname: string) => Promise<boolean>;
  onJoinRoom: (code: string, nickname: string) => Promise<boolean>;
  onClearError: () => void;
  defaultNickname?: string;
  defaultHelpOpen?: boolean; // solo para ?preview=7
}

function loadSavedNickname(fallback?: string): string {
  if (fallback !== undefined) return fallback;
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
  isRejoining = false,
  error,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
  onClearError,
  defaultNickname,
  defaultHelpOpen,
}: HomeScreenProps) {
  const [nickname, setNickname] = useState<string>(() => loadSavedNickname(defaultNickname));
  const [roomCode, setRoomCode] = useState<string>(() => normalizeRoomCode(initialRoomCode));
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const codeInputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(defaultHelpOpen ?? false);
  const helpButtonRef = useRef<HTMLButtonElement | null>(null);

  const closeHelp = () => {
    setIsHelpOpen(false);
    helpButtonRef.current?.focus();
  };

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(normalizeRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  const isMissingEnv = error === 'MISSING_ENV';
  const trimmedNickname = nickname.trim();
  const canJoinWithCode = isValidRoomCode(roomCode);

  const codeChars = Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => roomCode[i] ?? '');

  const validateNickname = (): boolean => {
    if (!trimmedNickname) {
      setNicknameError('Escribe tu nombre para continuar.');
      return false;
    }
    setNicknameError(null);
    saveNickname(trimmedNickname);
    return true;
  };

  const handleCodeCharChange = (index: number, rawValue: string) => {
    const cleaned = normalizeRoomCode(rawValue);
    if (error && !isMissingEnv) onClearError();

    if (!cleaned) {
      const next = codeChars.slice();
      next[index] = '';
      setRoomCode(next.join('').slice(0, ROOM_CODE_LENGTH));
      return;
    }

    // If user typed or autofilled multiple chars into one box
    if (cleaned.length > 1) {
      const next = codeChars.slice();
      for (let offset = 0; offset < cleaned.length && index + offset < ROOM_CODE_LENGTH; offset++) {
        next[index + offset] = cleaned[offset];
      }
      const joined = next.join('').slice(0, ROOM_CODE_LENGTH);
      setRoomCode(joined);
      const focusIdx = Math.min(index + cleaned.length, ROOM_CODE_LENGTH - 1);
      codeInputsRef.current[focusIdx]?.focus();
      return;
    }

    const next = codeChars.slice();
    next[index] = cleaned[0];
    setRoomCode(next.join('').slice(0, ROOM_CODE_LENGTH));
    if (index < ROOM_CODE_LENGTH - 1) {
      codeInputsRef.current[index + 1]?.focus();
    }
  };

  const handleCodeKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (codeChars[index]) {
        const next = codeChars.slice();
        next[index] = '';
        setRoomCode(next.join(''));
      } else if (index > 0) {
        const next = codeChars.slice();
        next[index - 1] = '';
        setRoomCode(next.join(''));
        codeInputsRef.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      codeInputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < ROOM_CODE_LENGTH - 1) {
      codeInputsRef.current[index + 1]?.focus();
    }
  };

  const handleCodePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = normalizeRoomCode(e.clipboardData.getData('text'));
    if (!pasted) return;
    e.preventDefault();
    setRoomCode(pasted.slice(0, ROOM_CODE_LENGTH));
    if (error && !isMissingEnv) onClearError();
    const focusIdx = Math.min(pasted.length, ROOM_CODE_LENGTH - 1);
    codeInputsRef.current[focusIdx]?.focus();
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
    <main className="relative mx-auto flex min-h-dvh w-full max-w-97.5 flex-col justify-center px-5 py-7">
      <button
        ref={helpButtonRef}
        type="button"
        onClick={() => setIsHelpOpen(true)}
        aria-label="Cómo se juega"
        aria-haspopup="dialog"
        aria-expanded={isHelpOpen}
        className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-[#FFFDF8] font-display text-[19px] font-bold text-ink transition hover:bg-cream active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2"
      >
        ?
      </button>

      <header className="mb-7 text-center">
        <div className="mx-auto mb-3 flex justify-center" aria-hidden="true">
          <svg width="88" height="44" viewBox="0 0 88 44" fill="none">
            <path
              d="M9 37C14 27 21 26 29 29C37 32 42 29 48 18C54 7 61 6 68 12L78 29"
              stroke="#D2401F"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="67" cy="11.5" r="8.5" fill="#FFC93C" />
          </svg>
        </div>

        <h1 className="font-display text-[44px] leading-none font-bold tracking-[-0.02em] text-ink">
          Píntalo
        </h1>
        <p className="mx-auto mt-3 max-w-72.5 text-[15px] leading-[1.45] text-muted">
          Dibuja, adivina y ríe con tu grupo. Sin cuentas, sin registro.
        </p>
      </header>

      {isRejoining && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 flex items-center justify-center gap-2.5 rounded-2xl border-2 border-ink bg-cream px-4 py-3 font-display text-[16px] font-bold text-ink"
        >
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-[2.5px] border-ink border-t-transparent"
          />
          Volviendo a la partida…
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-2xl border-2 border-coral bg-rose-tint px-4 py-3 text-[13.5px] font-medium text-rose-ink"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="leading-snug">{errorMessage}</p>
            {!isMissingEnv && (
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 rounded-lg px-1.5 py-0.5 text-xs font-bold text-rose-ink hover:bg-coral/10"
                aria-label="Cerrar aviso"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      <section className="card-ink p-5">
        <h2 className="font-display text-[21px] font-bold text-ink">
          Unirse a una sala
        </h2>

        <form onSubmit={handleJoinSubmit} className="mt-4">
          <div>
            <label
              htmlFor="nickname-input"
              className="mb-1.5 block text-[13.5px] font-bold text-ink"
            >
              Tu nombre
            </label>
            <input
              id="nickname-input"
              type="text"
              value={nickname}
              maxLength={NICKNAME_MAX_LENGTH}
              autoComplete="nickname"
              placeholder="Ej. Sofía"
              disabled={isJoining || isMissingEnv}
              onChange={(e) => {
                setNickname(e.target.value);
                if (nicknameError) setNicknameError(null);
              }}
              className="w-full rounded-[14px] border-[1.5px] border-[#DFD8CA] bg-[#FFFDF8] px-4 py-3 text-[15.5px] font-medium text-ink placeholder:text-border-dashed focus:border-ink focus:outline-none disabled:opacity-50"
            />
            {nicknameError && (
              <p className="mt-1.5 text-[12.5px] font-semibold text-coral">{nicknameError}</p>
            )}
          </div>

          <div className="mt-4">
            <label
              htmlFor="room-code-0"
              className="mb-2 block text-[13.5px] font-bold text-ink"
            >
              Código de sala
            </label>

            <div className="grid grid-cols-4 gap-2.5">
              {codeChars.map((char, index) => {
                const filled = Boolean(char);
                return (
                  <input
                    key={index}
                    id={`room-code-${index}`}
                    ref={(el) => {
                      codeInputsRef.current[index] = el;
                    }}
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label={`Letra ${index + 1} del código de sala`}
                    value={char}
                    disabled={isJoining || isMissingEnv}
                    onChange={(e) => handleCodeCharChange(index, e.target.value)}
                    onKeyDown={(e) => handleCodeKeyDown(index, e)}
                    onPaste={handleCodePaste}
                    className={`h-15 w-full rounded-2xl text-center font-display text-[26px] font-bold uppercase text-ink transition focus:border-2 focus:border-solid focus:border-ink focus:bg-cream focus:outline-none disabled:opacity-50 ${
                      filled
                        ? 'border-2 border-solid border-ink bg-cream'
                        : 'border-2 border-dashed border-border-dashed bg-white'
                    }`}
                  />
                );
              })}
            </div>

            <p className="mt-2 text-[12.5px] leading-snug text-muted">
              Pídeselo a quien creó la sala o abre su enlace.
            </p>
          </div>

          <button
            type="submit"
            disabled={isJoining || isMissingEnv || !canJoinWithCode}
            className="mt-4 h-13.5 w-full rounded-2xl bg-coral px-4 font-display text-[18px] font-bold text-white transition hover:bg-coral-hover active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isRejoining ? 'Volviendo a la partida…' : isJoining ? 'Entrando...' : 'Entrar a la sala'}
          </button>
        </form>
      </section>

      <div className="my-5 flex items-center gap-3">
        <div className="h-[1.5px] flex-1 bg-track" />
        <span className="text-[13px] font-bold text-muted">o</span>
        <div className="h-[1.5px] flex-1 bg-track" />
      </div>

      <button
        type="button"
        onClick={handleCreate}
        disabled={isJoining || isMissingEnv}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-sun px-4 font-display text-[18px] font-bold text-ink transition hover:bg-sun-hover active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
          <path
            d="M9 3.5V14.5M3.5 9H14.5"
            stroke="#1D1B2E"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        <span>{isJoining ? 'Creando...' : 'Crear sala nueva'}</span>
      </button>

      <p className="mt-7 text-center text-[13px] text-muted">
        De 3 a 12 jugadores · turnos de 60 a 90 s
      </p>

      <HowToPlaySheet open={isHelpOpen} onClose={closeHelp} />
    </main>
  );
}
