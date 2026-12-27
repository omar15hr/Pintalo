import { useState } from 'react';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import type { RejoinMode } from '../../types/room';

interface RejoiningScreenProps {
  round: number;
  totalRounds: number;
  mode?: RejoinMode;
  failed?: boolean;
  onRetry?: () => void;
  onLeaveRoom?: () => void | Promise<void>;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
}

/** Shown to a player entering or coming back to a game until the host's state or next turn arrives. */
export function RejoiningScreen({
  round,
  totalRounds,
  mode = 'rejoin',
  failed = false,
  onRetry,
  onLeaveRoom,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: RejoiningScreenProps) {
  useScreenPaint('sky');

  const [isLeaving, setIsLeaving] = useState(false);

  const heading = failed
    ? 'No pudimos sincronizar la partida'
    : mode === 'join'
      ? 'Entrando a la partida…'
      : 'Volviendo a la partida…';

  const subtitle = failed
    ? 'Revisa tu conexión e inténtalo de nuevo, o sal de la sala.'
    : 'Te ponemos al día en un momento.';

  const handleLeave = async () => {
    if (!onLeaveRoom || isLeaving) return;
    setIsLeaving(true);
    try {
      await onLeaveRoom();
    } finally {
      setIsLeaving(false);
    }
  };

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-97.5 flex-col justify-center px-5 py-7">
      {(sound?.supported || onOpenRoomMenu) && (
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <SoundToggleButton sound={sound} />
          {onOpenRoomMenu && (
            <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
          )}
        </div>
      )}

      <section className="card-ink p-6 text-center" role="status" aria-live="polite">
        <span className="text-[14.5px] font-bold text-muted">
          Ronda {round} de {totalRounds}
        </span>
        <h1 className="mt-3 font-display text-[28px] leading-tight font-bold text-ink">
          {heading}
        </h1>
        <p className="mx-auto mt-2 max-w-70 text-[15px] leading-[1.45] text-muted">
          {subtitle}
        </p>

        {failed ? (
          <div className="mt-6 space-y-3">
            <button
              type="button"
              disabled={isLeaving}
              onClick={onRetry}
              className="btn-ink h-13 w-full rounded-2xl bg-sun px-4 font-display text-[17.5px] font-bold text-ink hover:bg-sun-hover"
            >
              Reintentar
            </button>
            <button
              type="button"
              disabled={isLeaving}
              onClick={() => void handleLeave()}
              className="btn-ink h-13 w-full rounded-2xl bg-paper px-4 font-display text-[17.5px] font-bold text-ink hover:bg-paint-soft"
            >
              {isLeaving ? 'Saliendo…' : 'Salir de la sala'}
            </button>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-center gap-1.5" aria-hidden="true">
            <span className="h-3 w-3 animate-bounce rounded-full border-2 border-ink bg-pink [animation-delay:-0.25s] motion-reduce:animate-none" />
            <span className="h-3 w-3 animate-bounce rounded-full border-2 border-ink bg-sun [animation-delay:-0.125s] motion-reduce:animate-none" />
            <span className="h-3 w-3 animate-bounce rounded-full border-2 border-ink bg-mint motion-reduce:animate-none" />
          </div>
        )}
      </section>
    </main>
  );
}
