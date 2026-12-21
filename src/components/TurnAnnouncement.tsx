import type { CSSProperties } from 'react';

export type Announcement =
  | { kind: 'guessed'; winnerName: string; isOwn: boolean; word: string }
  | { kind: 'time_up'; word: string };

interface TurnAnnouncementProps {
  announcement: Announcement;
}

const CONFETTI_COUNT = 18;
const CONFETTI_COLORS = ['#FFC93C', '#D2401F', '#2E9C6A', '#2F6FD1', '#F4B8D1'];

/** Papelitos repartidos en círculo. Distancias en cqw: relativas al lienzo. */
const CONFETTI_STYLES = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
  const angle = (i / CONFETTI_COUNT) * Math.PI * 2;
  const distance = 38 + (i % 3) * 7;
  return {
    backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    animationDelay: `${(i % 4) * 40}ms`,
    '--confetti-x': `${(Math.cos(angle) * distance).toFixed(1)}cqw`,
    '--confetti-y': `${(Math.sin(angle) * distance).toFixed(1)}cqw`,
    '--confetti-turn': `${(i % 2 === 0 ? 1 : -1) * (240 + i * 20)}deg`,
  } as CSSProperties;
});

/**
 * Tarjeta central al terminar el turno (SPEC 12). El contenedor padre debe ser
 * `relative`. No captura toques.
 */
export function TurnAnnouncement({ announcement }: TurnAnnouncementProps) {
  const guessed = announcement.kind === 'guessed';
  const title =
    announcement.kind === 'time_up'
      ? '¡Se acabó el tiempo!'
      : announcement.isOwn
        ? '¡Adivinaste!'
        : `${announcement.winnerName} adivinó`;

  return (
    <div
      role="status"
      className="announcement-backdrop pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden bg-cream/70 [container-type:size]"
    >
      {guessed &&
        CONFETTI_STYLES.map((style, i) => (
          <span key={i} aria-hidden="true" className="announcement-confetti" style={style} />
        ))}
      <div
        className={`announcement-card relative max-w-[84cqw] rounded-[5cqw] border-2 border-ink px-[5cqw] py-[4cqw] text-center font-display shadow-[4px_5px_0_#1D1B2E] [overflow-wrap:anywhere] ${
          guessed ? 'bg-emerald-tint text-emerald-ink' : 'bg-sun text-ink'
        }`}
      >
        <p className="text-[7cqw] leading-tight font-semibold">{title}</p>
        {announcement.word && (
          <p className="mt-[1cqw] text-[10cqw] leading-tight font-bold text-ink">
            {announcement.word.toLocaleUpperCase('es')}
          </p>
        )}
      </div>
    </div>
  );
}
