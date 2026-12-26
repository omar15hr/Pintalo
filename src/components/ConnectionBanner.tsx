interface ConnectionBannerProps {
  visible: boolean;
}

/**
 * Aviso fijo superior discreto y no bloqueante cuando se pierde la red o el canal
 * dentro de una sala (SPEC 17). Queda en `z-55`, debajo de `ExitConfirmDialog` (`z-60`).
 */
export function ConnectionBanner({ visible }: ConnectionBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-55 flex justify-center px-4"
    >
      {visible && (
        <div className="inline-flex max-w-full items-center gap-2 rounded-full border-2 border-ink bg-tomato-soft px-3.5 py-1.5 text-[13px] leading-tight font-bold text-tomato-ink shadow-[3px_4px_0_var(--color-ink)]">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full border-[1.5px] border-ink bg-tomato motion-reduce:animate-none"
          />
          <span>Sin conexión · Reconectando…</span>
        </div>
      )}
    </div>
  );
}
