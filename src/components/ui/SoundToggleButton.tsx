import type { SoundControls } from '../../hooks/useSound';

interface SoundToggleButtonProps {
  sound?: SoundControls;
  /** 'hud' añade la sombra de píldora para la cabecera de GuesserScreen. */
  variant?: 'header' | 'hud';
  /** 'md' (h-10 w-10, por defecto) o 'lg' (h-11 w-11, cabecera de LobbyScreen). */
  size?: 'md' | 'lg';
  className?: string;
}

export function SoundToggleButton({
  sound,
  variant = 'header',
  size = 'md',
  className = '',
}: SoundToggleButtonProps) {
  if (!sound?.supported) return null;

  const { muted, unlocked = true, toggleMuted } = sound;
  const isSilenced = muted || !unlocked;
  const sizeClass = size === 'lg' ? 'h-11 w-11' : 'h-10 w-10';
  const stateClass = isSilenced
    ? 'bg-disabled text-disabled-ink hover:bg-paper'
    : 'bg-paper text-ink hover:bg-sun';
  const hudShadow = variant === 'hud' ? ' shadow-[3px_4px_0_var(--color-ink)]' : '';

  return (
    <button
      type="button"
      onClick={toggleMuted}
      data-sound-toggle="true"
      aria-label="Silenciar audio"
      aria-pressed={isSilenced}
      title={isSilenced ? 'Activar audio' : 'Silenciar audio'}
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full border-2 border-ink ${stateClass} transition active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2${hudShadow}${className ? ` ${className}` : ''}`}
    >
      {isSilenced ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M11 5L6 9H3V15H6L11 19V5Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.5 9.5L20.5 14.5M20.5 9.5L15.5 14.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M11 5L6 9H3V15H6L11 19V5Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15 9.2C16.3 10.5 16.3 13.5 15 14.8"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M17.8 6.8C20.2 9.2 20.2 14.8 17.8 17.2"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  );
}
