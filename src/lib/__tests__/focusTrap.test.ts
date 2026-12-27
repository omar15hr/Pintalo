import { afterEach, describe, expect, it, vi } from 'vitest';
import { trapTabKey } from '../focusTrap';

function createFakeElement() {
  return { focus: vi.fn() } as unknown as HTMLElement;
}

describe('trapTabKey', () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    if (originalDocument === undefined) {
      delete (globalThis as { document?: Document }).document;
    } else {
      globalThis.document = originalDocument;
    }
  });

  function setupDom(focusables: HTMLElement[], activeElement: HTMLElement | null) {
    const container = {
      focus: vi.fn(),
      querySelectorAll: vi.fn(() => focusables),
      contains: vi.fn((el: unknown) => focusables.includes(el as HTMLElement)),
    } as unknown as HTMLElement;

    globalThis.document = { activeElement } as unknown as Document;
    return container;
  }

  it('focuses container when there are no focusable elements', () => {
    const container = setupDom([], null);
    const event = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;

    trapTabKey(event, container);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(container.focus).toHaveBeenCalledTimes(1);
  });

  it('keeps focus on the single focusable element for Tab and Shift+Tab', () => {
    const only = createFakeElement();
    const container = setupDom([only], only);
    const event = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;

    trapTabKey(event, container);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(only.focus).toHaveBeenCalledTimes(1);
  });

  it('wraps forward from last to first and backward from first to last', () => {
    const first = createFakeElement();
    const middle = createFakeElement();
    const last = createFakeElement();

    // Forward wrap from last -> first
    const containerForward = setupDom([first, middle, last], last);
    const forwardEvent = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapTabKey(forwardEvent, containerForward);
    expect(forwardEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(first.focus).toHaveBeenCalledTimes(1);

    // Backward wrap from first -> last
    const containerBackward = setupDom([first, middle, last], first);
    const backwardEvent = { shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapTabKey(backwardEvent, containerBackward);
    expect(backwardEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(last.focus).toHaveBeenCalledTimes(1);

    // Middle element lets browser advance naturally
    const containerMiddle = setupDom([first, middle, last], middle);
    const middleEvent = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapTabKey(middleEvent, containerMiddle);
    expect(middleEvent.preventDefault).not.toHaveBeenCalled();
  });

  it('pulls focus back inside when activeElement is outside the container', () => {
    const first = createFakeElement();
    const last = createFakeElement();
    const outside = createFakeElement();

    const container = setupDom([first, last], outside);
    const event = { shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapTabKey(event, container);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(last.focus).toHaveBeenCalledTimes(1);
  });
});
