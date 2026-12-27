let lockCount = 0;
let savedOverflow: string | null = null;

/**
 * Reference-counted scroll lock on `document.body`. Safe when multiple
 * modals overlap (e.g. ExitConfirmDialog over RoomMenuSheet or confirm-word).
 * Returns an idempotent unlock function.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      document.body.style.overflow = savedOverflow ?? '';
      savedOverflow = null;
    }
  };
}
