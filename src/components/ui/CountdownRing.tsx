import { memo } from 'react';
import { getTimeColor } from '../../lib/timeColor';

interface CountdownRingProps {
  secondsLeft: number;
  totalSeconds: number;
  size?: number;
}

export const CountdownRing = memo(function CountdownRing({
  secondsLeft,
  totalSeconds,
  size = 62,
}: CountdownRingProps) {
  const strokeWidth = Math.max(4, Math.round(size * 0.11));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const dashOffset = circumference * (1 - progress);
  // 22px at the default 62px ring; scales down for compact HUD rings.
  const fontSize = Math.round(size * 0.355);

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`${secondsLeft} segundos restantes`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="fill-paper stroke-ink/15"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={getTimeColor(progress)}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset,stroke] duration-300"
        />
      </svg>
      <span
        className="absolute font-display leading-none font-bold text-ink"
        style={{ fontSize }}
      >
        {secondsLeft}
      </span>
    </div>
  );
});
