import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lockBodyScroll } from '../scrollLock';

describe('lockBodyScroll', () => {
  const originalDocument = globalThis.document;
  let bodyStyle: { overflow: string };

  beforeEach(() => {
    bodyStyle = { overflow: 'auto' };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { body: { style: bodyStyle } },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: originalDocument,
    });
  });

  it('keeps body locked across overlapping modals even when unlocked out of order', () => {
    const unlockModalA = lockBodyScroll();
    expect(bodyStyle.overflow).toBe('hidden');

    const unlockModalB = lockBodyScroll();
    expect(bodyStyle.overflow).toBe('hidden');

    // Lower modal unmounts before upper modal (e.g. turn ends under ExitConfirmDialog)
    unlockModalA();
    expect(bodyStyle.overflow).toBe('hidden');

    // Calling the same unlock twice is idempotent and must not release Modal B's lock
    unlockModalA();
    expect(bodyStyle.overflow).toBe('hidden');

    // Once the last modal closes, original overflow is restored cleanly
    unlockModalB();
    expect(bodyStyle.overflow).toBe('auto');
  });
});
