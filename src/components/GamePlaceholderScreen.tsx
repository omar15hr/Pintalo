import { useState } from 'react';
import type { Player } from '../types/room';

interface GamePlaceholderScreenProps {
  code: string;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isHost: boolean;
  onReturnToLobby: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export function GamePlaceholderScreen({
  code,
  players,
  currentPlayerId,
  hostId,
  isHost,
  onReturnToLobby,
  onLeaveRoom,
}: GamePlaceholderScreenProps) {
  const [isReturning, setIsReturning] = useState(false);

  const handleReturn = async () => {
    if (!isHost || isReturning) return;
    setIsReturning(true);
    try {
      await onReturnToLobby();
    } finally {
      setIsReturning(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-5 py-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-emerald-400 uppercase">
            Sala {code}
          </p>
          <h1 className="text-2xl font-extrabold text-white">Partida iniciada</h1>
        </div>
        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
        >
          Salir
        </button>
      </header>

      <section className="my-6 space-y-5">
        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/30 p-6 text-center">
          <p className="text-base font-semibold text-emerald-200">
            Todos los jugadores están sincronizados en la partida.
          </p>
          <p className="mt-2 text-sm text-slate-400">
            El canvas de dibujo en vivo y el bucle de rondas se implementarán en
            las próximas specs (SPEC 02 y SPEC 03).
          </p>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
          <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
            En partida ({players.length})
          </h2>
          <ul className="space-y-2">
            {players.map((player) => (
              <li
                key={player.id}
                className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3.5 py-2.5 text-sm"
              >
                <span className="truncate font-medium text-white">
                  {player.nickname}
                  {player.id === currentPlayerId ? ' (Tú)' : ''}
                </span>
                {player.id === hostId && (
                  <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                    Host
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer>
        {isHost ? (
          <button
            type="button"
            disabled={isReturning}
            onClick={() => void handleReturn()}
            className="w-full rounded-2xl bg-indigo-500 px-4 py-4 text-base font-bold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.99] disabled:opacity-50"
          >
            {isReturning ? 'Volviendo...' : 'Volver al lobby'}
          </button>
        ) : (
          <p className="rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-3.5 text-center text-sm text-slate-400">
            Solo el host puede regresar la sala al lobby.
          </p>
        )}
      </footer>
    </main>
  );
}
