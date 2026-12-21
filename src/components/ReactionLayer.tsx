import { REACTION_DURATION_MS } from '../lib/constants';
import type { ReactionEmoji } from '../types/room';

export interface FloatingReaction {
  /** reactionId */
  id: string;
  emoji: ReactionEmoji;
  /** 0–1, posición horizontal aleatoria calculada al recibir. */
  left: number;
}

interface ReactionLayerProps {
  reactions: FloatingReaction[];
}

/** Emojis que flotan sobre el lienzo. El contenedor padre debe ser `relative`. */
export function ReactionLayer({ reactions }: ReactionLayerProps) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {reactions.map((reaction) => (
        <span
          key={reaction.id}
          className="reaction-float"
          style={{
            // Deja margen para que el emoji no se corte en los bordes
            left: `calc((100% - 2.5rem) * ${reaction.left})`,
            animationDuration: `${REACTION_DURATION_MS}ms`,
          }}
        >
          <span className="reaction-emoji">{reaction.emoji}</span>
        </span>
      ))}
    </div>
  );
}
