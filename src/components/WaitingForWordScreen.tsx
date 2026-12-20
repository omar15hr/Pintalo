import { useEffect, useState } from 'react';
import { CHOOSE_WORD_SECONDS, getAvatarColor } from '../lib/constants';
import type { Player } from '../types/room';

export interface WaitingPlayerRow {
  player: Player;
  colorIndex: number;
  score: number;
  isDrawer: boolean;
  isNextUp: boolean;
}

interface WaitingForWordScreenProps {
  round: number;
  totalRounds: number;
  drawerName: string;
  drawerColorIndex: number;
  currentPlayerId: string;
  players: WaitingPlayerRow[];
  totalChooseSeconds?: number;
}

export function WaitingForWordScreen({
  round,
  totalRounds,
  drawerName,
  drawerColorIndex,
  currentPlayerId,
  players,
  totalChooseSeconds = CHOOSE_WORD_SECONDS,
}: WaitingForWordScreenProps) {
  const [secondsLeft, setSecondsLeft] = useState(totalChooseSeconds);

  useEffect(() => {
    setSecondsLeft(totalChooseSeconds);
  }, [totalChooseSeconds, drawerName, round]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const progressPercent = Math.max(
    0,
    Math.min(100, (secondsLeft / Math.max(1, totalChooseSeconds)) * 100),
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14.5px] font-bold text-[#625D70]">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex items-center gap-1.5 rounded-full bg-[#1D1B2E] px-3.5 py-1.5 text-[13.5px] font-bold text-white">
            <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <circle cx="9" cy="10" r="6" stroke="white" strokeWidth="1.8" />
              <path d="M9 7V10L11 11.2" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M7 2.2H11" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <span>0:{String(secondsLeft).padStart(2, '0')}</span>
          </div>
        </div>

        <div className="mt-3.5 h-[7px] w-full overflow-hidden rounded-full bg-[#E6DFD0]">
          <div
            className="h-full rounded-full bg-[#1D1B2E] transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div className="relative mx-auto flex h-[80px] w-[80px] items-center justify-center">
          <span
            className="flex h-[76px] w-[76px] items-center justify-center rounded-full border-2 border-[#1D1B2E] font-display text-[32px] font-bold text-[#1D1B2E] uppercase"
            style={{ backgroundColor: getAvatarColor(drawerColorIndex) }}
          >
            {drawerName.charAt(0)}
          </span>
          <span
            className="absolute -right-1 -bottom-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#1D1B2E] bg-[#FFC93C]"
            aria-hidden="true"
          >
            <svg width="16" height="16" viewBox="0 0 42 42" fill="none">
              <g transform="rotate(-45 21 21)">
                <rect
                  x="7"
                  y="15.5"
                  width="24"
                  height="11"
                  rx="2"
                  fill="white"
                  stroke="#1D1B2E"
                  strokeWidth="3.2"
                />
                <path
                  d="M7 15.5L1.5 21L7 26.5V15.5Z"
                  fill="white"
                  stroke="#1D1B2E"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
                <rect
                  x="27"
                  y="15.5"
                  width="5"
                  height="11"
                  fill="#D2401F"
                  stroke="#1D1B2E"
                  strokeWidth="3"
                />
              </g>
            </svg>
          </span>
        </div>

        <h1 className="mt-4 font-display text-[30px] leading-tight font-bold text-[#1D1B2E]">
          Turno de {drawerName}
        </h1>
        <p className="mx-auto mt-2 max-w-[300px] text-[15px] leading-[1.45] text-[#625D70]">
          Está eligiendo su palabra secreta. Prepárate para ver el dibujo en vivo y adivinar.
        </p>
      </section>

      <section className="card-ink mt-6 p-5" aria-label="Estado del turno">
        <div className="flex items-center justify-between gap-2 rounded-[14px] bg-[#FFF8EC] px-4 py-3">
          <span className="text-[14px] font-bold text-[#1D1B2E]">
            Esperando palabra secreta
          </span>
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2 w-2 animate-bounce rounded-full bg-[#D2401F] [animation-delay:-0.25s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-[#FFC93C] [animation-delay:-0.12s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-[#1D1B2E]" />
          </span>
        </div>

        <div className="mt-4">
          <p className="mb-2.5 text-[13px] font-bold text-[#625D70]">Jugadores en la sala</p>
          <ul className="divide-y divide-[#ECE6DA]">
            {players.map((row) => {
              const isCurrent = row.player.id === currentPlayerId;
              return (
                <li
                  key={row.player.id}
                  className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#1D1B2E] font-display text-[13px] font-bold text-[#1D1B2E] uppercase"
                      style={{ backgroundColor: getAvatarColor(row.colorIndex) }}
                    >
                      {row.player.nickname.charAt(0)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-bold text-[#1D1B2E]">
                        {row.player.nickname}
                        {isCurrent ? ' (tú)' : ''}
                      </p>
                      <p className="text-[12px] font-semibold text-[#625D70]">
                        {row.score.toLocaleString('es-ES')} pts
                      </p>
                    </div>
                  </div>

                  {row.isDrawer ? (
                    <span className="shrink-0 rounded-full border-[1.5px] border-[#1D1B2E] bg-[#FFC93C] px-2.5 py-0.5 text-[11.5px] font-bold text-[#1D1B2E]">
                      Dibuja
                    </span>
                  ) : row.isNextUp ? (
                    <span className="shrink-0 rounded-full bg-[#FFF8EC] px-2.5 py-0.5 text-[11.5px] font-bold text-[#625D70]">
                      Siguiente
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <footer className="mt-auto pt-6 text-center">
        <p className="text-[13.5px] font-medium text-[#625D70]">
          En cuanto {drawerName} confirme su palabra, empezará el dibujo en vivo.
        </p>
      </footer>
    </main>
  );
}
