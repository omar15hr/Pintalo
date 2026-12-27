import { memo, useEffect, useRef } from 'react';
import { TEAM_META } from '../../lib/teams';
import type { TeamId } from '../../types/room';

export interface GuessItem {
  id: string;
  playerName: string;
  text: string;
  /** 'timeout' carries the revealed word in `text` and an empty `playerName`. */
  status: 'normal' | 'correct' | 'close' | 'timeout';
  points?: number;
  isOwn?: boolean;
  /** Equipo ganador cuando el mensaje cierra un turno en modo equipos (SPEC 26). */
  winnerTeamId?: TeamId;
  isOwnTeam?: boolean;
}

interface ChatFeedProps {
  items: GuessItem[];
  emptyText: string;
  className?: string;
  /** Smaller text, used by the drawer's side panel. */
  compact?: boolean;
}

/**
 * Live chat of guesses, auto-scrolled to the newest message.
 * The single `correct` item is created from the host's `turn:end` and carries
 * the revealed word in `text`. The `timeout` item is created from a `time_up`
 * `turn:end` and also carries the revealed word.
 */
export const ChatFeed = memo(function ChatFeed({
  items,
  emptyText,
  className = '',
  compact = false,
}: ChatFeedProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastItemId = items.length > 0 ? items[items.length - 1].id : null;

  useEffect(() => {
    const el = listRef.current;
    if (!el || lastItemId === null) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [items.length, lastItemId]);

  const textSize = compact ? 'text-[13.5px]' : 'text-[14.5px]';

  return (
    <div
      ref={listRef}
      role="log"
      aria-live="polite"
      aria-label="Chat de intentos"
      className={`flex flex-col gap-1.5 overflow-y-auto overscroll-contain ${className}`}
    >
      {items.length === 0 ? (
        <p className={`m-auto px-2 text-center ${textSize} font-medium text-muted`}>{emptyText}</p>
      ) : (
        items.map((item) => {
          if (item.status === 'correct') {
            const hasTeam = item.winnerTeamId !== undefined;
            const isOwnTeam = hasTeam ? item.isOwnTeam !== false : true;
            const bgClass =
              hasTeam && !isOwnTeam && item.winnerTeamId
                ? TEAM_META[item.winnerTeamId].softBgClass
                : 'bg-mint';
            const message =
              hasTeam && item.winnerTeamId
                ? isOwnTeam
                  ? item.isOwn
                    ? `¡Tu equipo adivinó! (Tú): ${item.text.toUpperCase()}`
                    : `¡Tu equipo adivinó! (${item.playerName}): ${item.text.toUpperCase()}`
                  : `Ganó ${TEAM_META[item.winnerTeamId].name} (${item.playerName}): ${item.text.toUpperCase()}`
                : item.isOwn
                  ? `¡Adivinaste! ${item.text.toUpperCase()}`
                  : `${item.playerName} adivinó: ${item.text.toUpperCase()}`;

            return (
              <div
                key={item.id}
                className={`flex shrink-0 items-center justify-between gap-2 rounded-xl border-2 border-ink ${bgClass} px-3 py-2 ${textSize} font-bold text-ink`}
              >
                <span className="min-w-0 truncate">{message}</span>
                {item.points !== undefined && <span className="shrink-0">+{item.points}</span>}
              </div>
            );
          }

          if (item.status === 'timeout') {
            return (
              <div
                key={item.id}
                className={`shrink-0 rounded-xl border-2 border-ink bg-sun px-3 py-2 ${textSize} font-bold break-words text-ink`}
              >
                Se acabó el tiempo · era {item.text.toUpperCase()}
              </div>
            );
          }

          if (item.status === 'close') {
            return (
              <div
                key={item.id}
                className={`shrink-0 rounded-xl border-2 border-tangerine bg-tangerine-soft px-3 py-1.5 ${textSize} break-words text-tangerine-ink`}
              >
                <strong className="font-bold">{item.playerName}:</strong> {item.text} ·{' '}
                <strong className="font-bold">¡casi!</strong>
              </div>
            );
          }

          return (
            <p
              key={item.id}
              className={`shrink-0 px-1 ${textSize} break-words ${
                item.isOwn ? 'text-muted' : 'text-ink'
              }`}
            >
              <strong className="font-bold">{item.playerName}:</strong> {item.text}
            </p>
          );
        })
      )}
    </div>
  );
});
