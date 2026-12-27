import { useEffect, useRef, useState } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import type { SoundControls } from '../hooks/useSound';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  MIN_TEAM_PLAYERS,
  ROOM_CODE_COLORS,
  TOTAL_ROUNDS_OPTIONS,
  TURN_DURATION_OPTIONS,
  getAvatarColor,
} from '../lib/constants';
import { copyTextToClipboard, shareRoomLink } from '../lib/share';
import { canUseTeamMode } from '../lib/teams';
import { WORD_CATEGORY_OPTIONS } from '../lib/wordSuggestions';
import type { GameMode, Player, TotalRounds, TurnDuration, WordCategory } from '../types/room';
import { HowToPlaySheet } from './HowToPlaySheet';
import { SoundToggleButton } from './SoundToggleButton';

interface LobbyScreenProps {
  code: string;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isHost: boolean;
  canStartGame: boolean;
  turnDuration: TurnDuration;
  totalRounds: TotalRounds;
  wordCategory: WordCategory;
  gameMode: GameMode;
  onChangeTurnDuration: (duration: TurnDuration) => Promise<void>;
  onChangeTotalRounds: (rounds: TotalRounds) => Promise<void>;
  onChangeWordCategory: (category: WordCategory) => Promise<void>;
  onChangeGameMode: (mode: GameMode) => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  sound?: SoundControls;
}

export function LobbyScreen({
  code,
  players,
  currentPlayerId,
  hostId,
  isHost,
  canStartGame,
  turnDuration,
  totalRounds,
  wordCategory,
  gameMode,
  onChangeTurnDuration,
  onChangeTotalRounds,
  onChangeWordCategory,
  onChangeGameMode,
  onStartGame,
  onLeaveRoom,
  sound,
}: LobbyScreenProps) {
  useScreenPaint('sky');

  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const helpButtonRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const closeHelp = () => {
    setIsHelpOpen(false);
    helpButtonRef.current?.focus();
  };

  const missingPlayers = Math.max(0, MIN_PLAYERS - players.length);
  const teamModeAllowed = canUseTeamMode(players.length);
  const drawsLabel = totalRounds === 1 ? '1 vez' : `${totalRounds} veces`;
  const roundsLabel = totalRounds === 1 ? '1 ronda' : `${totalRounds} rondas`;

  const triggerCopiedFeedback = (target: 'code' | 'link') => {
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    setCopiedTarget(target);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedTarget((current) => (current === target ? null : current));
    }, 2000);
  };

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(code);
    if (ok) triggerCopiedFeedback('code');
  };

  const handleShareLink = async () => {
    const result = await shareRoomLink(code);
    if (result === 'copied') triggerCopiedFeedback('link');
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
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header className="mb-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          aria-label="Salir de la sala"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border-2 border-ink bg-paper text-ink transition hover:bg-sun active:translate-y-px"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M12.5 5L7.5 10L12.5 15"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <h1 className="min-w-0 truncate font-display text-[20px] font-bold text-ink">
          Sala de espera
        </h1>

        <div className="flex shrink-0 items-center gap-2">
          <SoundToggleButton sound={sound} size="lg" />
          <button
            ref={helpButtonRef}
            type="button"
            onClick={() => setIsHelpOpen(true)}
            aria-label="Cómo se juega"
            aria-haspopup="dialog"
            aria-expanded={isHelpOpen}
            className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-ink bg-paper font-display text-[19px] font-bold text-ink transition hover:bg-sun active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            ?
          </button>
        </div>
      </header>

      <section className="rounded-3xl bg-ink p-5 text-white">
        <p className="text-[12px] font-bold tracking-[0.11em] text-sky uppercase">
          Código de sala
        </p>

        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="font-display text-[38px] leading-none font-bold tracking-[0.16em] text-white">
            {code.split('').map((letter, index) => (
              <span key={index} style={{ color: ROOM_CODE_COLORS[index] }}>
                {index > 0 && ' '}
                {letter}
              </span>
            ))}
          </p>

          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="shrink-0 rounded-[14px] border-[1.5px] border-white/85 px-4 py-2 text-[14px] font-bold text-white transition hover:bg-white/10 focus-visible:outline-paper active:translate-y-px"
          >
            {copiedTarget === 'code' ? '¡Copiado!' : 'Copiar'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleShareLink()}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-paper px-4 font-display text-[16px] font-bold text-ink transition hover:bg-paint-soft focus-visible:outline-paper active:translate-y-px"
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="15" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="2" />
            <circle cx="5" cy="10" r="2.2" stroke="currentColor" strokeWidth="2" />
            <circle cx="15" cy="15.5" r="2.2" stroke="currentColor" strokeWidth="2" />
            <path
              d="M7 9L13 5.5M7 11L13 14.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span>{copiedTarget === 'link' ? '¡Enlace copiado!' : 'Compartir enlace'}</span>
        </button>
      </section>

      <section className="mt-6">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-[22px] font-bold text-ink">Jugadores</h2>
          <span className="text-[15px] font-bold text-ink">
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
                className={`flex min-h-16 items-center gap-2.5 rounded-2xl border-2 border-ink px-3 py-2.5 ${
                  isCurrent ? 'bg-sun-soft shadow-[2px_3px_0_var(--color-ink)]' : 'bg-paper'
                }`}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[15px] font-bold text-ink uppercase"
                  style={{ backgroundColor: getAvatarColor(index) }}
                >
                  {player.nickname.charAt(0)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] leading-tight font-bold text-ink">
                    {player.nickname}
                    {isCurrent ? ' (tú)' : ''}
                  </p>
                  {playerIsHost && (
                    <p className="mt-0.5 text-[12px] font-medium text-muted">Anfitrión</p>
                  )}
                </div>
              </li>
            );
          })}

          {players.length < MAX_PLAYERS && (
            <li
              aria-label="Esperando más jugadores"
              className="flex min-h-16 items-center justify-center rounded-2xl border-2 border-dashed border-ink/60 px-3 py-2.5 text-[14px] font-semibold text-ink"
            >
              Esperando...
            </li>
          )}
        </ul>
      </section>

      <section className="mt-5">
        <p className="mb-2.5 text-[14px] font-bold text-ink">Tiempo por turno</p>
        <div className="grid grid-cols-3 gap-2.5">
          {TURN_DURATION_OPTIONS.map((seconds) => {
            const selected = turnDuration === seconds;
            return (
              <button
                key={seconds}
                type="button"
                disabled={!isHost}
                aria-pressed={selected}
                onClick={() => void onChangeTurnDuration(seconds)}
                className={`h-11.5 rounded-[14px] border-2 border-ink text-[15px] font-bold text-ink transition ${
                  selected ? 'bg-sun' : 'bg-paper enabled:hover:bg-paint-soft'
                } disabled:cursor-default`}
              >
                {seconds} s
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-4">
        <p className="mb-2.5 text-[14px] font-bold text-ink">Dibujos por jugador</p>
        <div className="grid grid-cols-3 gap-2.5">
          {TOTAL_ROUNDS_OPTIONS.map((rounds) => {
            const selected = totalRounds === rounds;
            return (
              <button
                key={rounds}
                type="button"
                disabled={!isHost}
                aria-pressed={selected}
                onClick={() => void onChangeTotalRounds(rounds)}
                className={`h-11.5 rounded-[14px] border-2 border-ink text-[15px] font-bold text-ink transition ${
                  selected ? 'bg-sun' : 'bg-paper enabled:hover:bg-paint-soft'
                } disabled:cursor-default`}
              >
                {rounds === 1 ? '1 vez' : `${rounds} veces`}
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-4">
        <p className="mb-2.5 text-[14px] font-bold text-ink">Modo de juego</p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!isHost}
            aria-pressed={gameMode === 'classic'}
            onClick={() => void onChangeGameMode('classic')}
            className={`h-11.5 rounded-[14px] border-2 border-ink text-[15px] font-bold text-ink transition ${
              gameMode === 'classic' ? 'bg-sun' : 'bg-paper enabled:hover:bg-paint-soft'
            } disabled:cursor-default`}
          >
            Individual
          </button>
          <button
            type="button"
            disabled={!isHost || !teamModeAllowed}
            aria-pressed={gameMode === 'teams'}
            onClick={() => void onChangeGameMode('teams')}
            className={`h-11.5 rounded-[14px] border-2 text-[15px] font-bold transition ${
              !teamModeAllowed
                ? 'cursor-not-allowed border-disabled-ink bg-disabled text-disabled-ink'
                : gameMode === 'teams'
                  ? 'border-ink bg-sun text-ink disabled:cursor-default'
                  : 'border-ink bg-paper text-ink enabled:hover:bg-paint-soft disabled:cursor-default'
            }`}
          >
            Equipos
          </button>
        </div>
        {!teamModeAllowed && (
          <p className="mt-2 text-[12.5px] font-semibold text-ink">
            Equipos necesita cantidad par de jugadores (mín. {MIN_TEAM_PLAYERS})
          </p>
        )}
      </section>

      <section className="mt-4">
        <p className="mb-2.5 text-[14px] font-bold text-ink">Temática de palabras</p>
        <div className="grid grid-cols-2 gap-2.5">
          {WORD_CATEGORY_OPTIONS.map((option) => {
            const selected = wordCategory === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={!isHost}
                aria-pressed={selected}
                onClick={() => void onChangeWordCategory(option.id)}
                className={`min-h-11.5 rounded-[14px] border-2 border-ink px-2.5 py-2 text-center text-[14px] leading-tight font-bold text-ink transition ${
                  selected ? 'bg-sun' : 'bg-paper enabled:hover:bg-paint-soft'
                } disabled:cursor-default`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      <footer className="mt-auto pt-6">
        <p className="mb-3 text-center text-[13px] font-medium text-ink">
          {missingPlayers > 0
            ? `Se necesitan al menos ${MIN_PLAYERS} jugadores (faltan ${missingPlayers}) · cada jugador dibuja ${drawsLabel}`
            : gameMode === 'teams'
              ? `2 equipos aleatorios · cada jugador dibuja ${drawsLabel} · ${roundsLabel}`
              : `Cada jugador dibuja ${drawsLabel} · ${roundsLabel}`}
        </p>

        {isHost ? (
          <button
            type="button"
            disabled={!canStartGame || isStarting}
            onClick={() => void handleStart()}
            className="btn-ink h-14 w-full rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
          >
            {isStarting ? 'Empezando...' : 'Empezar partida'}
          </button>
        ) : (
          <div className="rounded-2xl border-2 border-ink bg-paper px-4 py-3.5 text-center text-[14px] font-semibold text-ink">
            {missingPlayers > 0
              ? `Esperando jugadores (faltan ${missingPlayers})...`
              : 'Esperando a que el anfitrión empiece la partida...'}
          </div>
        )}
      </footer>

      <HowToPlaySheet open={isHelpOpen} onClose={closeHelp} />
    </main>
  );
}
