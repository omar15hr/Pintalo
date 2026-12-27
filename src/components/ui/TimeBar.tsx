import { memo } from 'react';
import { getTimeColor } from '../../lib/timeColor';

interface TimeBarProps {
  /** Tiempo que queda, de 0 a 1. */
  progress: number;
  /** Sin prisa para quien mira (esperar un turno): no cambia de color. */
  calm?: boolean;
}

export const TimeBar = memo(function TimeBar({ progress, calm = false }: TimeBarProps) {
  const clamped = Math.max(0, Math.min(1, progress));

  return (
    <div className="h-3 w-full overflow-hidden rounded-full border-2 border-ink bg-paper">
      <div
        className="h-full transition-[width,background-color] duration-300"
        style={{
          width: `${clamped * 100}%`,
          backgroundColor: calm ? 'var(--color-sky)' : getTimeColor(clamped),
        }}
      />
    </div>
  );
});
