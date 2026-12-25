import { useScreenPaint } from '../hooks/useScreenPaint';
import type { RejoinMode } from '../types/room';

interface RejoiningScreenProps {
  round: number;
  totalRounds: number;
  mode?: RejoinMode;
}

/** Shown to a player entering or coming back to a game until the host's state or next turn arrives. */
export function RejoiningScreen({ round, totalRounds, mode = 'rejoin' }: RejoiningScreenProps) {
  useScreenPaint('sky');

  const heading = mode === 'join' ? 'Entrando a la partida…' : 'Volviendo a la partida…';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col justify-center px-5 py-7">
      <section className="card-ink p-6 text-center" role="status" aria-live="polite">
        <span className="text-[14.5px] font-bold text-muted">
          Ronda {round} de {totalRounds}
        </span>
        <h1 className="mt-3 font-display text-[28px] leading-tight font-bold text-ink">
          {heading}
        </h1>
        <p className="mx-auto mt-2 max-w-70 text-[15px] leading-[1.45] text-muted">
          Te ponemos al día en un momento.
        </p>
        <div className="mt-5 flex items-center justify-center gap-1.5" aria-hidden="true">
          <span className="h-3 w-3 animate-bounce border-2 border-ink rounded-full bg-pink [animation-delay:-0.25s]" />
          <span className="h-3 w-3 animate-bounce border-2 border-ink rounded-full bg-sun [animation-delay:-0.125s]" />
          <span className="h-3 w-3 animate-bounce border-2 border-ink rounded-full bg-mint" />
        </div>
      </section>
    </main>
  );
}
