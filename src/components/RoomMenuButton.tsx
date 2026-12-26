export interface RoomMenuButtonProps {
  onClick: () => void;
  expanded?: boolean;
  /** 'hud' añade sombra de píldora para integrarse en la cabecera de GuesserScreen. */
  variant?: 'header' | 'hud';
  className?: string;
}

export function RoomMenuButton({
  onClick,
  expanded = false,
  variant = 'header',
  className = '',
}: RoomMenuButtonProps) {
  const hudShadow = variant === 'hud' ? ' shadow-[3px_4px_0_var(--color-ink)]' : '';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Menú de sala"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper text-ink transition hover:bg-sun active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2${hudShadow}${className ? ` ${className}` : ''}`}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="4.5" cy="10" r="1.75" fill="currentColor" />
        <circle cx="10" cy="10" r="1.75" fill="currentColor" />
        <circle cx="15.5" cy="10" r="1.75" fill="currentColor" />
      </svg>
    </button>
  );
}
