import type { CSSProperties } from 'react';
import { TEAM_META } from '../../lib/teams';
import type { TeamId } from '../../types/room';

export type Announcement =
  | {
      kind: 'guessed';
      winnerName: string;
      isOwn: boolean;
      word: string;
      winnerTeamId?: TeamId;
      isOwnTeam?: boolean;
    }
  | { kind: 'time_up'; word: string };

interface TurnAnnouncementProps {
  announcement: Announcement;
}

const CONFETTI_COUNT = 18;
const CONFETTI_COLORS = [
  'var(--color-sun)',
  'var(--color-pink)',
  'var(--color-sky)',
  'var(--color-tangerine)',
  'var(--color-grape)',
];

/** Papelitos repartidos en círculo. Distancias en cqmin: relativas a la dimensión menor del lienzo. */
const CONFETTI_STYLES = Array.from({ length: CONFETTI_COUNT }, (_, i) => {
  const angle = (i / CONFETTI_COUNT) * Math.PI * 2;
  const distance = 38 + (i % 3) * 7;
  return {
    backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    animationDelay: `${(i % 4) * 40}ms`,
    '--confetti-x': `${(Math.cos(angle) * distance).toFixed(1)}cqmin`,
    '--confetti-y': `${(Math.sin(angle) * distance).toFixed(1)}cqmin`,
    '--confetti-turn': `${(i % 2 === 0 ? 1 : -1) * (240 + i * 20)}deg`,
  } as CSSProperties;
});

/**
 * Tarjeta central al terminar el turno (SPEC 12). El contenedor padre debe ser
 * `relative`. No captura toques.
 */
export function TurnAnnouncement({ announcement }: TurnAnnouncementProps) {
  const guessed = announcement.kind === 'guessed';
  const hasTeam = guessed && announcement.winnerTeamId !== undefined;
  const isOpposingTeamWin = hasTeam && announcement.isOwnTeam === false;
  const showConfetti = guessed && !isOpposingTeamWin;

  const title =
    announcement.kind === 'time_up'
      ? '¡Se acabó el tiempo!'
      : hasTeam && announcement.winnerTeamId
        ? announcement.isOwnTeam
          ? '¡Tu equipo adivinó!'
          : `¡Ganó ${TEAM_META[announcement.winnerTeamId].name}!`
        : announcement.isOwn
          ? '¡Adivinaste!'
          : `${announcement.winnerName} adivinó`;

  const authorLabel = hasTeam
    ? announcement.isOwn
      ? 'Acertaste tú'
      : `Acertó ${announcement.winnerName}`
    : null;

  const cardBgClass =
    announcement.kind === 'time_up'
      ? 'bg-sun'
      : isOpposingTeamWin && announcement.winnerTeamId
        ? TEAM_META[announcement.winnerTeamId].bgClass
        : 'bg-mint';

  return (
    <div
      role="status"
      className="announcement-backdrop pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden bg-paper/70 [container-type:size]"
    >
      {showConfetti &&
        CONFETTI_STYLES.map((style, i) => (
          <span key={i} aria-hidden="true" className="announcement-confetti" style={style} />
        ))}
      <div
        className={`announcement-card relative max-w-[84cqw] rounded-[5cqmin] border-2 border-ink px-[5cqmin] py-[4cqmin] text-center font-display text-ink shadow-[4px_5px_0_var(--color-ink)] [overflow-wrap:anywhere] ${cardBgClass}`}
      >
        <p className="text-[7cqmin] leading-tight font-semibold">{title}</p>
        {authorLabel && (
          <p className="mt-[0.8cqmin] font-sans text-[4.5cqmin] leading-tight font-bold">
            {authorLabel}
          </p>
        )}
        {announcement.word && (
          <p className="mt-[1cqmin] text-[10cqmin] leading-tight font-bold">
            {announcement.word.toLocaleUpperCase('es')}
          </p>
        )}
      </div>
    </div>
  );
}
