import { useEffect, useState } from 'react';
import { TURN_SUMMARY_SECONDS, getAvatarColor } from '../lib/constants';
import type { TurnEndReason } from '../types/room';

export interface TurnEarnedItem {
  playerId: string;
  playerName: string;
  colorIndex: number;
  points: number;
  role: 'guesser' | 'drawer';
}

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
}: TurnSummaryScreenProps) {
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

  const progressPercent = Math.max(
    0,
    Math.min(100, (secondsLeft / Math.max(1, summarySeconds)) * 100),
  );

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

  const badgeBg =
    reason === 'word_guessed'
      ? 'bg-[#DDF2E7]'
      : reason === 'time_up'
        ? 'bg-[#FFC93C]'
        : 'bg-[#FDE7E1]';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14.5px] font-bold text-[#625D70]">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex items-center gap-1.5 rounded-full bg-[#1D1B2E] px-3.5 py-1.5 text-[13px] font-bold text-white">
            <span>
              {isFinalTurn ? `Podio en ${secondsLeft}s` : `Siguiente en ${secondsLeft}s`}
            </span>
          </div>
        </div>

        <div className="mt-3.5 h-[7px] w-full overflow-hidden rounded-full bg-[#E6DFD0]">
          <div
            className="h-full rounded-full bg-[#D2401F] transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div
          className={`mx-auto flex h-[74px] w-[74px] items-center justify-center rounded-full border-2 border-[#1D1B2E] ${badgeBg}`}
          aria-hidden="true"
        >
          {reason === 'word_guessed' ? (
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 13L9.5 17.5L19 7.5"
                stroke="#17603F"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="13" r="7.5" stroke="#1D1B2E" strokeWidth="2.4" />
              <path
                d="M12 9V13L14.8 14.8M9.5 3H14.5"
                stroke="#1D1B2E"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        <h1 className="mt-4 font-display text-[30px] leading-tight font-bold text-[#1D1B2E]">
          {headline}
        </h1>
        <p className="mt-1.5 text-[15px] text-[#625D70]">{subtitle}</p>
      </section>

      {secretWord && (
        <section className="card-ink mt-6 px-5 py-4 text-center">
          <p className="text-[12.5px] font-bold text-[#625D70]">La palabra secreta era</p>
          <p className="mt-1 font-display text-[30px] leading-tight font-bold tracking-wide text-[#1D1B2E] uppercase">
            {secretWord}
          </p>
        </section>
      )}

      <section
        className="mt-5 rounded-[20px] border-[1.5px] border-[#E3DDD0] bg-white p-4"
        aria-label="Puntos del turno"
      >
        <p className="mb-3 text-[13.5px] font-bold text-[#625D70]">Puntos de este turno</p>

        {earnedPoints.length > 0 ? (
          <ul className="space-y-2.5">
            {earnedPoints.map((item) => (
              <li key={`${item.playerId}-${item.role}`} className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-[13px] font-bold text-[#1D1B2E] uppercase"
                    style={{ backgroundColor: getAvatarColor(item.colorIndex) }}
                  >
                    {item.playerName.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14.5px] font-bold text-[#1D1B2E]">
                      {item.playerName}
                    </p>
                    <p className="text-[12px] text-[#625D70]">
                      {item.role === 'drawer' ? 'Dibujante' : 'Adivinó'}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-[#DDF2E7] px-2.5 py-1 text-[13px] font-bold text-[#17603F]">
                  +{item.points}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[#625D70]">Nadie sumó puntos en este turno.</p>
        )}
      </section>

      <footer className="mt-auto pt-6">
        <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#1D1B2E] px-4 py-3.5 text-white">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[#B7B2C6]">
              {isFinalTurn ? 'Fin de la partida' : 'Siguiente en dibujar'}
            </p>
            <p className="truncate font-display text-[18px] font-bold text-white">
              {isFinalTurn ? '¡Vamos al podio final!' : nextDrawerName ?? 'Siguiente jugador'}
            </p>
          </div>

          {!isFinalTurn && nextDrawerName && (
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white font-display text-[16px] font-bold text-[#1D1B2E] uppercase"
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
