import { useEffect, useRef } from 'react';
import type { GuessItem } from './GuesserScreen';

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
export function ChatFeed({ items, emptyText, className = '', compact = false }: ChatFeedProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [items.length]);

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
        <p className={`m-auto px-2 text-center ${textSize} font-medium text-border-dashed`}>{emptyText}</p>
      ) : (
        items.map((item) => {
          if (item.status === 'correct') {
            return (
              <div
                key={item.id}
                className={`flex shrink-0 items-center justify-between gap-2 rounded-xl border-[1.5px] border-emerald-accent bg-emerald-tint px-3 py-2 ${textSize} font-bold text-emerald-ink`}
              >
                <span className="min-w-0 truncate">
                  {item.isOwn
                    ? `¡Adivinaste! ${item.text.toUpperCase()}`
                    : `${item.playerName} adivinó: ${item.text.toUpperCase()}`}
                </span>
                {item.points !== undefined && <span className="shrink-0">+{item.points}</span>}
              </div>
            );
          }

          if (item.status === 'timeout') {
            return (
              <div
                key={item.id}
                className={`shrink-0 rounded-xl border-[1.5px] border-[#C9862B] bg-[#FFF3CC] px-3 py-2 ${textSize} font-bold break-words text-ink`}
              >
                Se acabó el tiempo · era {item.text.toUpperCase()}
              </div>
            );
          }

          if (item.status === 'close') {
            return (
              <div
                key={item.id}
                className={`shrink-0 rounded-xl bg-rose-tint px-3 py-2 ${textSize} break-words text-rose-ink`}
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
}
