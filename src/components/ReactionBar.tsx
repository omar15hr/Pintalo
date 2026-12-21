import { useEffect, useState } from 'react';
import { REACTION_COOLDOWN_MS } from '../lib/constants';
import { REACTION_EMOJIS, type ReactionEmoji } from '../types/room';

interface ReactionBarProps {
  disabled: boolean;
  onReact: (emoji: ReactionEmoji) => void;
}

const REACTION_LABELS: Record<ReactionEmoji, string> = {
  '😂': 'Reaccionar con risa',
  '🔥': 'Reaccionar con fuego',
  '👏': 'Reaccionar con aplauso',
  '😮': 'Reaccionar con sorpresa',
  '🤔': 'Reaccionar con duda',
  '💀': 'Reaccionar con calavera',
};

export function ReactionBar({ disabled, onReact }: ReactionBarProps) {
  const [coolingDown, setCoolingDown] = useState(false);

  useEffect(() => {
    if (!coolingDown) return;
    const timer = window.setTimeout(() => setCoolingDown(false), REACTION_COOLDOWN_MS);
    return () => window.clearTimeout(timer);
  }, [coolingDown]);

  return (
    <div role="group" aria-label="Reacciones" className="flex gap-1">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={REACTION_LABELS[emoji]}
          disabled={disabled || coolingDown}
          // Sin robar el foco: en el móvil no se cierra el teclado al reaccionar
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            setCoolingDown(true);
            onReact(emoji);
          }}
          className="flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-ink bg-white/80 text-[16px] leading-none transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-coral active:translate-y-px disabled:opacity-40"
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
    </div>
  );
}
