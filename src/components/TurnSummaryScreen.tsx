import { useEffect, useState } from 'react';
import { useScreenPaint } from '../hooks/useScreenPaint';
import { TURN_SUMMARY_SECONDS, getAvatarColor } from '../lib/constants';
import type { TurnEndReason } from '../types/room';
import { RoomMenuButton } from './RoomMenuButton';
import { TimeBar } from './TimeBar';

export interface TurnEarnedItem {
  playerId: string;
  playerName: string;
  colorIndex: number;
  points: number;
  role: 'guesser' | 'drawer' | 'near_miss';
}

const ROLE_LABELS: Record<TurnEarnedItem['role'], string> = {
  guesser: 'Adivinó',
  drawer: 'Dibujante',
  near_miss: 'Casi lo adivina',
};

interface TurnSummaryScreenProps {
  round: number;
  totalRounds: number;
  drawerName: string;
  reason: TurnEndReason;
  /** Who guessed the word, when `reason === 'word_guessed'`. */
  winnerName?: string | null;
  secretWord: string | null;
  earnedPoints: TurnEarnedItem[];
  nextDrawerName: string | null;
  nextDrawerColorIndex?: number;
  isFinalTurn: boolean;
  summarySeconds?: number;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
}

export function TurnSummaryScreen({
  round,
  totalRounds,
  drawerName,
  reason,
  winnerName = null,
  secretWord,
  earnedPoints,
  nextDrawerName,
  nextDrawerColorIndex = 0,
  isFinalTurn,
  summarySeconds = TURN_SUMMARY_SECONDS,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
}: TurnSummaryScreenProps) {
  useScreenPaint(reason === 'word_guessed' ? 'mint' : 'sun');

  const [secondsLeft, setSecondsLeft] = useState(summarySeconds);

  useEffect(() => {
    setSecondsLeft(summarySeconds);
  }, [summarySeconds, round, drawerName, reason]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const headline =
    reason === 'word_guessed'
      ? `¡${winnerName ?? 'Alguien'} adivinó!`
      : reason === 'time_up'
        ? '¡Se acabó el tiempo!'
        : reason === 'word_timeout'
          ? `${drawerName} perdió el turno`
          : `${drawerName} salió de la sala`;

  const subtitle =
    reason === 'word_guessed'
      ? `Gran dibujo de ${drawerName}.`
      : reason === 'time_up'
        ? `Terminó el turno de ${drawerName}.`
        : reason === 'word_timeout'
          ? 'No alcanzó a escribir su palabra a tiempo.'
          : 'Pasando automáticamente al siguiente jugador.';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[14.5px] font-bold text-ink">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[13px] font-bold text-white">
              <span>
                {isFinalTurn ? `Podio en ${secondsLeft}s` : `Siguiente en ${secondsLeft}s`}
              </span>
            </div>

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-3.5">
          <TimeBar progress={secondsLeft / Math.max(1, summarySeconds)} calm />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div
          className="mx-auto flex h-18.5 w-18.5 items-center justify-center rounded-full border-2 border-ink bg-paper shadow-[3px_4px_0_var(--color-ink)]"
          aria-hidden="true"
        >
          {reason === 'word_guessed' ? (
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 13L9.5 17.5L19 7.5"
                className="stroke-mint-ink"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="2.4" />
              <path
                d="M12 9V13L14.8 14.8M9.5 3H14.5"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        <h1 className="text-sticker mt-4 font-display text-[33px] leading-tight font-bold tracking-[0.01em] [overflow-wrap:anywhere]">
          {headline}
        </h1>
        <p className="mt-2 text-[15px] font-medium text-ink">{subtitle}</p>
      </section>

      {secretWord && (
        <section className="card-ink mt-6 px-5 py-4 text-center">
          <p className="text-[12.5px] font-bold text-muted">La palabra secreta era</p>
          <p className="mt-1 font-display text-[30px] leading-tight font-bold tracking-wide text-ink uppercase">
            {secretWord}
          </p>
        </section>
      )}

      <section
        className="mt-5 rounded-[20px] border-2 border-ink bg-paper p-4"
        aria-label="Puntos del turno"
      >
        <p className="mb-3 text-[13.5px] font-bold text-muted">Puntos de este turno</p>

        {earnedPoints.length > 0 ? (
          <ul className="space-y-2.5">
            {earnedPoints.map((item) => (
              <li key={`${item.playerId}-${item.role}`} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[13px] font-bold text-ink uppercase"
                    style={{ backgroundColor: getAvatarColor(item.colorIndex) }}
                  >
                    {item.playerName.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-bold text-ink">
                      {item.playerName}
                    </p>
                    <p className="text-[12px] text-muted">
                      {ROLE_LABELS[item.role]}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border-2 border-ink px-2.5 py-0.5 text-[13px] font-bold text-ink ${
                    item.role === 'near_miss' ? 'bg-tangerine' : 'bg-mint'
                  }`}
                >
                  +{item.points}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-muted">Nadie sumó puntos en este turno.</p>
        )}
      </section>

      <footer className="mt-auto pt-6">
        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-white">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-sun">
              {isFinalTurn ? 'Fin de la partida' : 'Siguiente en dibujar'}
            </p>
            <p className="truncate font-display text-[18px] font-bold text-white">
              {isFinalTurn ? '¡Vamos al podio final!' : nextDrawerName ?? 'Siguiente jugador'}
            </p>
          </div>

          {!isFinalTurn && nextDrawerName && (
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white font-display text-[16px] font-bold text-ink uppercase"
              style={{ backgroundColor: getAvatarColor(nextDrawerColorIndex) }}
            >
              {nextDrawerName.charAt(0)}
            </span>
          )}
        </div>
      </footer>
    </main>
  );
}
