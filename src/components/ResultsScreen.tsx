import { getAvatarColor } from '../lib/constants';

export interface PlayerScore {
  id: string;
  nickname: string;
  score: number;
  colorIndex: number;
}

interface ResultsScreenProps {
  totalRounds: number;
  standings: PlayerScore[];
  fastestGuesserLabel: string;
  fastestDrawingLabel: string;
  canPlayAgain: boolean;
  onPlayAgain: () => void | Promise<void>;
  onLeaveRoom: () => void | Promise<void>;
}

function formatPoints(points: number): string {
  return `${points.toLocaleString('es-ES')} pts`;
}

export function ResultsScreen({
  totalRounds,
  standings,
  fastestGuesserLabel,
  fastestDrawingLabel,
  canPlayAgain,
  onPlayAgain,
  onLeaveRoom,
}: ResultsScreenProps) {
  const sorted = [...standings].sort((a, b) => b.score - a.score);
  const first = sorted[0];
  const second = sorted[1];
  const third = sorted[2];
  const rest = sorted.slice(3);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col px-5 py-6">
      <header className="text-center">
        <p className="text-[14px] font-bold text-[#625D70]">
          Fin de la partida · {totalRounds} rondas
        </p>
        <h1 className="mt-1 font-display text-[38px] leading-tight font-bold text-[#1D1B2E]">
          {first ? `¡Ganó ${first.nickname}!` : '¡Fin de la partida!'}
        </h1>
      </header>

      <section className="mt-5" aria-label="Podio de ganadores">
        <div className="grid grid-cols-3 items-end gap-1.5">
          {/* 2nd place */}
          <div className="flex flex-col items-center">
            {second && (
              <>
                <span
                  className="flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-[#1D1B2E] font-display text-[20px] font-bold text-[#1D1B2E] uppercase"
                  style={{ backgroundColor: getAvatarColor(second.colorIndex) }}
                >
                  {second.nickname.charAt(0)}
                </span>
                <p className="mt-1.5 max-w-full truncate text-[14px] font-bold text-[#1D1B2E]">
                  {second.nickname}
                </p>
                <div className="mt-2 flex h-[112px] w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-[#1D1B2E] bg-white px-2">
                  <span className="font-display text-[30px] leading-none font-bold text-[#1D1B2E]">
                    2
                  </span>
                  <span className="mt-1.5 text-[13px] font-bold text-[#625D70]">
                    {formatPoints(second.score)}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* 1st place */}
          <div className="flex flex-col items-center">
            {first && (
              <>
                <svg
                  width="34"
                  height="24"
                  viewBox="0 0 34 24"
                  fill="none"
                  className="mb-1"
                  aria-hidden="true"
                >
                  <path
                    d="M3 20L5.5 6L12 13L17 4L22 13L28.5 6L31 20H3Z"
                    fill="#FFC93C"
                    stroke="#1D1B2E"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                </svg>
                <span
                  className="flex h-[64px] w-[64px] items-center justify-center rounded-full border-2 border-[#1D1B2E] font-display text-[24px] font-bold text-[#1D1B2E] uppercase"
                  style={{ backgroundColor: getAvatarColor(first.colorIndex) }}
                >
                  {first.nickname.charAt(0)}
                </span>
                <p className="mt-1.5 max-w-full truncate text-[15px] font-bold text-[#1D1B2E]">
                  {first.nickname}
                </p>
                <div className="mt-2 flex h-[152px] w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-[#1D1B2E] bg-[#D2401F] px-2 text-white">
                  <span className="font-display text-[36px] leading-none font-bold">1</span>
                  <span className="mt-1.5 text-[13.5px] font-bold text-white/95">
                    {formatPoints(first.score)}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* 3rd place */}
          <div className="flex flex-col items-center">
            {third && (
              <>
                <span
                  className="flex h-[50px] w-[50px] items-center justify-center rounded-full border-2 border-[#1D1B2E] font-display text-[19px] font-bold text-[#1D1B2E] uppercase"
                  style={{ backgroundColor: getAvatarColor(third.colorIndex) }}
                >
                  {third.nickname.charAt(0)}
                </span>
                <p className="mt-1.5 max-w-full truncate text-[14px] font-bold text-[#1D1B2E]">
                  {third.nickname}
                </p>
                <div className="mt-2 flex h-[90px] w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-[#1D1B2E] bg-white px-2">
                  <span className="font-display text-[28px] leading-none font-bold text-[#1D1B2E]">
                    3
                  </span>
                  <span className="mt-1.5 text-[13px] font-bold text-[#625D70]">
                    {formatPoints(third.score)}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {rest.length > 0 ? (
          <ul className="divide-y divide-[#ECE6DA] overflow-hidden rounded-b-[20px] border-2 border-[#1D1B2E] bg-white">
            {rest.map((player, idx) => (
              <li
                key={player.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-4 text-center text-[14px] font-bold text-[#625D70]">
                    {idx + 4}
                  </span>
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-[14px] font-bold text-[#1D1B2E] uppercase"
                    style={{ backgroundColor: getAvatarColor(player.colorIndex) }}
                  >
                    {player.nickname.charAt(0)}
                  </span>
                  <span className="truncate text-[15px] font-bold text-[#1D1B2E]">
                    {player.nickname}
                  </span>
                </div>
                <span className="shrink-0 text-[15px] font-bold text-[#1D1B2E]">
                  {formatPoints(player.score)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="h-[2px] w-full bg-[#1D1B2E]" />
        )}
      </section>

      <section className="mt-4 grid grid-cols-2 gap-3" aria-label="Destacados de la partida">
        <div className="rounded-[18px] border-[1.5px] border-[#E3DDD0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-bold tracking-[0.06em] text-[#625D70] uppercase">
            Adivinó más rápido
          </p>
          <p className="mt-1 truncate text-[15px] font-bold text-[#1D1B2E]">
            {fastestGuesserLabel}
          </p>
        </div>

        <div className="rounded-[18px] border-[1.5px] border-[#E3DDD0] bg-white px-3.5 py-3">
          <p className="text-[11px] font-bold tracking-[0.06em] text-[#625D70] uppercase">
            Dibujo más rápido
          </p>
          <p className="mt-1 truncate text-[15px] font-bold text-[#1D1B2E]">
            {fastestDrawingLabel}
          </p>
        </div>
      </section>

      <footer className="mt-auto space-y-3 pt-6">
        <button
          type="button"
          disabled={!canPlayAgain}
          onClick={() => void onPlayAgain()}
          className="h-[56px] w-full rounded-[16px] bg-[#D2401F] px-4 font-display text-[17.5px] font-bold text-white transition hover:bg-[#BE3719] active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-55"
        >
          Jugar otra vez
        </button>

        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          className="h-[56px] w-full rounded-[16px] border-2 border-[#1D1B2E] bg-white px-4 font-display text-[17.5px] font-bold text-[#1D1B2E] transition hover:bg-[#FFFDF8] active:translate-y-[1px]"
        >
          Salir de la sala
        </button>
      </footer>
    </main>
  );
}
