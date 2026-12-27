import { useEffect, useRef } from 'react';
import type { ExitGuardStatus } from '../../hooks/useExitGuard';

export type ExitDialogContext = 'home' | 'lobby' | 'game';

export interface ExitConfirmDialogProps {
  status: ExitGuardStatus;
  context: ExitDialogContext;
  onStay: () => void;
  onConfirmExit: () => void;
}

const TITLE_ID = 'exit-confirm-title';
const DESCRIPTION_ID = 'exit-confirm-description';

const CONFIRM_SUBTITLES: Record<ExitDialogContext, string> = {
  home: '¿Seguro que quieres salir de la web?',
  lobby: 'Si sales ahora, saldrás de la sala actual.',
  game: 'Si sales ahora, abandonarás la partida actual.',
};

const CANNOT_CLOSE_MESSAGE =
  'No podemos cerrar la pestaña automáticamente. Pulsa «Atrás» una vez más o cierra la pestaña.';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isTextInputElement(element: HTMLElement): boolean {
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.isContentEditable
  );
}

export function ExitConfirmDialog({
  status,
  context,
  onStay,
  onConfirmExit,
}: ExitConfirmDialogProps) {
  const isOpen = status !== 'closed';
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const stayButtonRef = useRef<HTMLButtonElement | null>(null);
  const continueButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onStayRef = useRef(onStay);
  onStayRef.current = onStay;

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onStayRef.current();
        return;
      }

      if (event.key === 'Tab') {
        event.stopImmediatePropagation();
        const container = dialogRef.current;
        if (!container) return;

        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) {
          event.preventDefault();
          container.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (focusables.length === 1) {
          event.preventDefault();
          first.focus();
          return;
        }

        if (event.shiftKey) {
          if (active === first || !container.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !container.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.body.style.overflow = previousOverflow;

      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected && !isTextInputElement(prev)) {
        prev.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (status === 'confirm') {
      stayButtonRef.current?.focus();
    } else if (status === 'cannot-close') {
      continueButtonRef.current?.focus();
    }
  }, [status]);

  if (!isOpen) return null;

  const description =
    status === 'cannot-close' ? CANNOT_CLOSE_MESSAGE : CONFIRM_SUBTITLES[context];

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-ink/55 p-5">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        aria-describedby={DESCRIPTION_ID}
        tabIndex={-1}
        className="card-ink w-full max-w-87.5 p-6 text-center focus:outline-none"
      >
        <h2
          id={TITLE_ID}
          className="font-display text-[22px] leading-snug font-bold text-ink"
        >
          ¿Salir de Píntalo?
        </h2>

        <p
          id={DESCRIPTION_ID}
          className="mt-3 text-[15px] leading-[1.45] font-medium text-muted"
        >
          {description}
        </p>

        {status === 'confirm' ? (
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onConfirmExit}
              className="btn-ink h-13 rounded-2xl bg-paper px-4 font-display text-[18px] font-bold text-ink hover:bg-paint-soft"
            >
              Salir
            </button>
            <button
              ref={stayButtonRef}
              type="button"
              onClick={onStay}
              className="btn-ink h-13 rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
            >
              Quedarse
            </button>
          </div>
        ) : (
          <div className="mt-5">
            <button
              ref={continueButtonRef}
              type="button"
              onClick={onStay}
              className="btn-ink h-13 w-full rounded-2xl bg-sun px-4 font-display text-[18px] font-bold text-ink hover:bg-sun-hover"
            >
              Seguir en Píntalo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
