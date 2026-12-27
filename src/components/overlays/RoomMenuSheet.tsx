import { useEffect, useRef, useState } from 'react';
import { ROOM_CODE_COLORS } from '../../lib/constants';
import { trapTabKey } from '../../lib/focusTrap';
import { lockBodyScroll } from '../../lib/scrollLock';
import { copyTextToClipboard, shareRoomLink } from '../../lib/share';

export interface RoomMenuSheetProps {
  open: boolean;
  code: string;
  onClose: () => void;
  onOpenHelp: () => void;
  onLeaveRoom: () => void | Promise<void>;
}

const TITLE_ID = 'room-menu-title';

function isTextInputElement(element: HTMLElement): boolean {
  return (
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.isContentEditable
  );
}

export function RoomMenuSheet({
  open,
  code,
  onClose,
  onOpenHelp,
  onLeaveRoom,
}: RoomMenuSheetProps) {
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const leaveTriggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const cancelLeaveButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const skipFocusRestoreRef = useRef(false);
  const shouldFocusLeaveTriggerRef = useRef(false);
  const copiedTimerRef = useRef<number | null>(null);
  const isLeavingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    skipFocusRestoreRef.current = false;

    const unlockScroll = lockBodyScroll();
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (isLeavingRef.current) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab') {
        trapTabKey(event, dialogRef.current);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      unlockScroll();

      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }

      isLeavingRef.current = false;
      shouldFocusLeaveTriggerRef.current = false;
      setConfirmingLeave(false);
      setCopiedTarget(null);
      setIsLeaving(false);

      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      const skipRestore = skipFocusRestoreRef.current;
      skipFocusRestoreRef.current = false;
      if (
        !skipRestore &&
        prev &&
        prev.isConnected &&
        prev !== document.body &&
        !isTextInputElement(prev)
      ) {
        prev.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (confirmingLeave) {
      cancelLeaveButtonRef.current?.focus();
    } else if (shouldFocusLeaveTriggerRef.current) {
      shouldFocusLeaveTriggerRef.current = false;
      leaveTriggerButtonRef.current?.focus();
    }
  }, [open, confirmingLeave]);

  if (!open) return null;

  const triggerCopiedFeedback = (target: 'code' | 'link') => {
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    setCopiedTarget(target);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedTarget((current) => (current === target ? null : current));
    }, 2000);
  };

  const handleClose = () => {
    if (isLeavingRef.current) return;
    onClose();
  };

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(code);
    if (ok) triggerCopiedFeedback('code');
  };

  const handleShareLink = async () => {
    const result = await shareRoomLink(code);
    if (result === 'copied') triggerCopiedFeedback('link');
  };

  const handleOpenHelp = () => {
    if (isLeavingRef.current) return;
    skipFocusRestoreRef.current = true;
    onOpenHelp();
  };

  const handleCancelLeave = () => {
    if (isLeavingRef.current) return;
    shouldFocusLeaveTriggerRef.current = true;
    setConfirmingLeave(false);
  };

  const handleConfirmLeave = async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    skipFocusRestoreRef.current = true;
    setIsLeaving(true);
    try {
      await onLeaveRoom();
    } finally {
      isLeavingRef.current = false;
      setIsLeaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-ink/55"
        aria-hidden="true"
        onClick={handleClose}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full max-w-97.5 flex-col rounded-t-3xl border-2 border-b-0 border-ink bg-paper focus:outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-ink/15 px-5 pt-5 pb-3">
          <h2
            id={TITLE_ID}
            className="font-display text-[24px] leading-tight font-bold text-ink"
          >
            Menú de sala
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            disabled={isLeaving}
            onClick={handleClose}
            aria-label="Cerrar menú"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper text-[16px] font-bold text-ink transition hover:bg-sun focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <section className="rounded-3xl bg-ink p-5 text-white">
            <p className="text-[12px] font-bold tracking-[0.11em] text-sky uppercase">
              Código de sala
            </p>

            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="font-display text-[38px] leading-none font-bold tracking-[0.16em] text-white">
                {code.split('').map((letter, index) => (
                  <span key={index} style={{ color: ROOM_CODE_COLORS[index] }}>
                    {index > 0 && ' '}
                    {letter}
                  </span>
                ))}
              </p>

              <button
                type="button"
                disabled={isLeaving}
                onClick={() => void handleCopyCode()}
                className="shrink-0 rounded-[14px] border-[1.5px] border-white/85 px-4 py-2 text-[14px] font-bold text-white transition hover:bg-white/10 focus-visible:outline-paper active:translate-y-px disabled:opacity-50"
              >
                {copiedTarget === 'code' ? '¡Copiado!' : 'Copiar'}
              </button>
            </div>

            <button
              type="button"
              disabled={isLeaving}
              onClick={() => void handleShareLink()}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-paper px-4 font-display text-[16px] font-bold text-ink transition hover:bg-paint-soft focus-visible:outline-paper active:translate-y-px disabled:opacity-50"
            >
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="15" cy="4.5" r="2.2" stroke="currentColor" strokeWidth="2" />
                <circle cx="5" cy="10" r="2.2" stroke="currentColor" strokeWidth="2" />
                <circle cx="15" cy="15.5" r="2.2" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M7 9L13 5.5M7 11L13 14.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span>{copiedTarget === 'link' ? '¡Enlace copiado!' : 'Compartir enlace'}</span>
            </button>
          </section>

          <button
            type="button"
            disabled={isLeaving}
            onClick={handleOpenHelp}
            className="btn-ink flex h-13.5 w-full items-center justify-center gap-2.5 rounded-2xl bg-paper px-4 font-display text-[17.5px] font-bold text-ink hover:bg-paint-soft"
          >
            <span
              aria-hidden="true"
              className="flex h-6.5 w-6.5 items-center justify-center rounded-full border-2 border-ink bg-sun font-display text-[14px] leading-none font-bold text-ink"
            >
              ?
            </span>
            <span>Cómo se juega</span>
          </button>

          {confirmingLeave ? (
            <section
              aria-labelledby="room-menu-leave-confirm-title"
              className="rounded-2xl border-2 border-ink bg-paint-soft p-4 text-center"
            >
              <h3
                id="room-menu-leave-confirm-title"
                className="font-display text-[19px] leading-snug font-bold text-ink"
              >
                ¿Salir de la sala?
              </h3>
              <p className="mt-1.5 text-[14px] leading-[1.45] font-medium text-muted">
                Si sales ahora, perderás tus puntos de esta partida si vuelves a entrar.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isLeaving}
                  onClick={() => void handleConfirmLeave()}
                  className="btn-ink h-12.5 rounded-2xl bg-paper px-3 font-display text-[16.5px] font-bold text-ink hover:bg-paint-soft"
                >
                  {isLeaving ? 'Saliendo…' : 'Sí, salir'}
                </button>
                <button
                  ref={cancelLeaveButtonRef}
                  type="button"
                  disabled={isLeaving}
                  onClick={handleCancelLeave}
                  className="btn-ink h-12.5 rounded-2xl bg-sun px-3 font-display text-[16.5px] font-bold text-ink hover:bg-sun-hover"
                >
                  Cancelar
                </button>
              </div>
            </section>
          ) : (
            <button
              ref={leaveTriggerButtonRef}
              type="button"
              disabled={isLeaving}
              onClick={() => setConfirmingLeave(true)}
              className="btn-ink flex h-13.5 w-full items-center justify-center gap-2 rounded-2xl bg-paper px-4 font-display text-[17.5px] font-bold text-ink hover:bg-paint-soft"
            >
              <svg width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M12.5 5V4C12.5 3.17 11.83 2.5 11 2.5H4.5C3.67 2.5 3 3.17 3 4V16C3 16.83 3.67 17.5 4.5 17.5H11C11.83 17.5 12.5 16.83 12.5 16V15"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.5 10H17M17 10L14 7M17 10L14 13"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Salir de la sala</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
