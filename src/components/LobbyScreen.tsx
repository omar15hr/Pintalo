import { useState } from 'react';
import {
  DEFAULT_TOTAL_ROUNDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  TURN_DURATION_OPTIONS,
  getAvatarColor,
} from '../lib/constants';
import type { Player, TurnDuration } from '../types/room';

interface LobbyScreenProps {
  code: string;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isHost: boolean;
  canStartGame: boolean;
  turnDuration: TurnDuration;
  onChangeTurnDuration: (duration: TurnDuration) => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export function LobbyScreen({
  code,
  players,
  currentPlayerId,
  hostId,
  isHost,
  canStartGame,
  turnDuration,
  onChangeTurnDuration,
  onStartGame,
  onLeaveRoom,
}: LobbyScreenProps) {
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const missingPlayers = Math.max(0, MIN_PLAYERS - players.length);

  const triggerCopiedFeedback = (target: 'code' | 'link') => {
    setCopiedTarget(target);
    setTimeout(() => {
      setCopiedTarget((current) => (current === target ? null : current));
    }, 2000);
  };

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(code);
    if (ok) triggerCopiedFeedback('code');
  };

  const handleShareLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Únete a mi sala de Píntalo',
          text: `Entra a mi sala de Píntalo con el código ${code}`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard copy if share is dismissed or unavailable
      }
    }

    const ok = await copyTextToClipboard(shareUrl);
    if (ok) triggerCopiedFeedback('link');
  };

  const handleStart = async () => {
    if (!canStartGame || isStarting) return;
    setIsStarting(true);
    try {
      await onStartGame();
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col px-5 py-5">
      <header className="mb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          aria-label="Salir de la sala"
          className="flex h-11 w-11 items-center justify-center rounded-[14px] border-2 border-[#1D1B2E] bg-white text-[#1D1B2E] transition hover:bg-[#FFFDF8] active:translate-y-[1px]"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M12.5 5L7.5 10L12.5 15"
              stroke="#1D1B2E"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <h1 className="font-display text-[20px] font-bold text-[#1D1B2E]">Sala de espera</h1>

        <div className="h-11 w-11" aria-hidden="true" />
      </header>

      <section className="rounded-[24px] bg-[#1D1B2E] p-5 text-white">
        <p className="text-[12px] font-bold tracking-[0.11em] text-[#B7B2C6] uppercase">
          Código de sala
        </p>

        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="font-display text-[38px] leading-none font-bold tracking-[0.16em] text-white">
            {code.split('').join(' ')}
          </p>

          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="shrink-0 rounded-[14px] border-[1.5px] border-white/85 px-4 py-2 text-[14px] font-bold text-white transition hover:bg-white/10 active:translate-y-[1px]"
          >
            {copiedTarget === 'code' ? '¡Copiado!' : 'Copiar'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleShareLink()}
          className="mt-4 flex h-[48px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#FFC93C] px-4 font-display text-[16px] font-bold text-[#1D1B2E] transition hover:bg-[#F4BD2D] active:translate-y-[1px]"
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="15" cy="4.5" r="2.2" stroke="#1D1B2E" strokeWidth="2" />
            <circle cx="5" cy="10" r="2.2" stroke="#1D1B2E" strokeWidth="2" />
            <circle cx="15" cy="15.5" r="2.2" stroke="#1D1B2E" strokeWidth="2" />
            <path
              d="M7 9L13 5.5M7 11L13 14.5"
              stroke="#1D1B2E"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span>{copiedTarget === 'link' ? '¡Enlace copiado!' : 'Compartir enlace'}</span>
        </button>
      </section>

      <section className="mt-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-[22px] font-bold text-[#1D1B2E]">Jugadores</h2>
          <span className="text-[15px] font-bold text-[#625D70]">
            {players.length} / {MAX_PLAYERS}
          </span>
        </div>

        <ul className="grid grid-cols-2 gap-3">
          {players.map((player, index) => {
            const isCurrent = player.id === currentPlayerId;
            const playerIsHost = player.id === hostId;

            return (
              <li
                key={player.id}
                className={`flex min-h-[64px] items-center gap-2.5 rounded-[16px] bg-white px-3 py-2.5 ${
                  isCurrent
                    ? 'border-2 border-[#1D1B2E]'
                    : 'border-[1.5px] border-[#E3DDD0]'
                }`}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-[15px] font-bold text-[#1D1B2E] uppercase"
                  style={{ backgroundColor: getAvatarColor(index) }}
                >
                  {player.nickname.charAt(0)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] leading-tight font-bold text-[#1D1B2E]">
                    {player.nickname}
                    {isCurrent ? ' (tú)' : ''}
                  </p>
                  {playerIsHost && (
                    <p className="mt-0.5 text-[12px] font-medium text-[#625D70]">Anfitrión</p>
                  )}
                </div>
              </li>
            );
          })}

          {players.length < MAX_PLAYERS && (
            <li
              aria-label="Esperando más jugadores"
              className="flex min-h-[64px] items-center justify-center rounded-[16px] border-2 border-dashed border-[#9A93A8] px-3 py-2.5 text-[14px] font-semibold text-[#625D70]"
            >
              Esperando...
            </li>
          )}
        </ul>
      </section>

      <section className="mt-5">
        <p className="mb-2.5 text-[14px] font-bold text-[#1D1B2E]">Tiempo por turno</p>
        <div className="grid grid-cols-3 gap-2.5">
          {TURN_DURATION_OPTIONS.map((seconds) => {
            const selected = turnDuration === seconds;
            return (
              <button
                key={seconds}
                type="button"
                disabled={!isHost}
                onClick={() => void onChangeTurnDuration(seconds)}
                className={`h-[46px] rounded-[14px] text-[15px] font-bold transition ${
                  selected
                    ? 'border-2 border-[#1D1B2E] bg-[#1D1B2E] text-white'
                    : 'border-[1.5px] border-[#E3DDD0] bg-white text-[#1D1B2E] hover:border-[#1D1B2E]/50'
                } disabled:cursor-default`}
              >
                {seconds} s
              </button>
            );
          })}
        </div>
      </section>

      <footer className="mt-auto pt-6">
        <p className="mb-3 text-center text-[13px] text-[#625D70]">
          {missingPlayers > 0
            ? `Se necesitan al menos ${MIN_PLAYERS} jugadores (faltan ${missingPlayers}) · ${DEFAULT_TOTAL_ROUNDS} rondas`
            : `Cada jugador dibuja una vez por ronda · ${DEFAULT_TOTAL_ROUNDS} rondas`}
        </p>

        {isHost ? (
          <button
            type="button"
            disabled={!canStartGame || isStarting}
            onClick={() => void handleStart()}
            className="h-[56px] w-full rounded-[16px] bg-[#D2401F] px-4 font-display text-[18px] font-bold text-white transition hover:bg-[#BE3719] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStarting ? 'Empezando...' : 'Empezar partida'}
          </button>
        ) : (
          <div className="rounded-[16px] border-[1.5px] border-[#E3DDD0] bg-white px-4 py-3.5 text-center text-[14px] font-semibold text-[#625D70]">
            {missingPlayers > 0
              ? `Esperando jugadores (faltan ${missingPlayers})...`
              : 'Esperando a que el anfitrión empiece la partida...'}
          </div>
        )}
      </footer>
    </main>
  );
}
