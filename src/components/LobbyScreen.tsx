import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../lib/constants';
import type { Player } from '../types/room';

interface LobbyScreenProps {
  code: string;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isHost: boolean;
  canStartGame: boolean;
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

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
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
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 py-6">
      <header className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
            Sala de espera
          </p>
          <h1 className="text-2xl font-extrabold text-white">Píntalo</h1>
        </div>
        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
        >
          Salir
        </button>
      </header>

      <section className="mb-5 rounded-3xl border border-slate-800 bg-slate-900/90 p-5 text-center shadow-lg">
        <p className="text-xs font-semibold tracking-widest text-slate-400 uppercase">
          Código de sala
        </p>
        <p className="mt-1 font-mono text-5xl font-black tracking-[0.28em] text-indigo-300 pl-[0.28em]">
          {code}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800 active:scale-[0.98]"
          >
            {copiedTarget === 'code' ? '¡Código copiado!' : 'Copiar código'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/25 active:scale-[0.98]"
          >
            {copiedTarget === 'link' ? '¡Enlace copiado!' : 'Copiar enlace'}
          </button>
        </div>
      </section>

      <section className="flex-1 rounded-3xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-slate-200 uppercase">
            Jugadores
          </h2>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-bold text-slate-200">
            {players.length} / {MAX_PLAYERS}
          </span>
        </div>

        <ul className="space-y-2">
          {players.map((player) => {
            const isCurrent = player.id === currentPlayerId;
            const playerIsHost = player.id === hostId;

            return (
              <li
                key={player.id}
                className="flex items-center justify-between rounded-2xl border border-slate-800/90 bg-slate-950/70 px-4 py-3"
              >
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-sm font-bold text-indigo-300 uppercase">
                    {player.nickname.charAt(0)}
                  </span>
                  <span className="truncate font-medium text-white">
                    {player.nickname}
                  </span>
                  {isCurrent && (
                    <span className="shrink-0 text-xs text-slate-400">(Tú)</span>
                  )}
                </div>

                {playerIsHost && (
                  <span className="shrink-0 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                    Host
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="mt-5">
        {isHost ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={!canStartGame || isStarting}
              onClick={() => void handleStart()}
              className="w-full rounded-2xl bg-emerald-500 px-4 py-4 text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none"
            >
              {isStarting ? 'Iniciando...' : 'Iniciar partida'}
            </button>
            {missingPlayers > 0 && (
              <p className="text-center text-xs text-slate-400">
                Se necesitan al menos {MIN_PLAYERS} jugadores (faltan{' '}
                {missingPlayers}).
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-3.5 text-center text-sm text-slate-300">
            {missingPlayers > 0
              ? `Esperando jugadores (faltan ${missingPlayers})...`
              : 'Esperando a que el host inicie la partida...'}
          </div>
        )}
      </footer>
    </main>
  );
}
