import { describe, expect, it } from 'vitest';
import { computeIsKeyboardOpen } from '../useKeyboardOpen';

describe('computeIsKeyboardOpen', () => {
  it('detects a real mobile soft keyboard on portrait and landscape phones', () => {
    // iPhone 14 portrait (844 -> 508 when keyboard opens)
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 844,
        viewportHeight: 508,
        viewportScale: 1,
        layoutHeight: 844,
        hasCoarsePointer: true,
      }),
    ).toBe(true);

    // Landscape phone (375 -> 195 when keyboard opens)
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 375,
        viewportHeight: 195,
        viewportScale: 1,
        layoutHeight: 375,
        hasCoarsePointer: true,
      }),
    ).toBe(true);
  });

  it('does not hide chat on browser toolbar height changes (~125px) on tall phones', () => {
    // Android Back closed keyboard keeping inputFocused=true, but URL + bottom bars take 125px
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 844,
        viewportHeight: 719,
        viewportScale: 1,
        layoutHeight: 719,
        hasCoarsePointer: true,
      }),
    ).toBe(false);
  });

  it('does not falsely detect keyboard when pinch-zoomed (visualViewport.scale > 1)', () => {
    // Zoomed 1.25x without keyboard: visualViewport.height is 675.2, unscaled is 844
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 844,
        viewportHeight: 675.2,
        viewportScale: 1.25,
        layoutHeight: 844,
        hasCoarsePointer: true,
      }),
    ).toBe(false);

    // Zoomed 1.25x WITH keyboard open: visualViewport.height is 406, unscaled is 507.5
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 844,
        viewportHeight: 406,
        viewportScale: 1.25,
        layoutHeight: 844,
        hasCoarsePointer: true,
      }),
    ).toBe(true);
  });

  it('ignores desktop window resizing or docked DevTools when there is no coarse touch pointer', () => {
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: true,
        referenceHeight: 950,
        viewportHeight: 600,
        viewportScale: 1,
        layoutHeight: 600,
        hasCoarsePointer: false,
      }),
    ).toBe(false);
  });

  it('returns false when input is not focused or visualViewport is unavailable', () => {
    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: true,
        inputFocused: false,
        referenceHeight: 844,
        viewportHeight: 450,
        viewportScale: 1,
        layoutHeight: 844,
        hasCoarsePointer: true,
      }),
    ).toBe(false);

    expect(
      computeIsKeyboardOpen({
        hasVisualViewport: false,
        inputFocused: true,
        referenceHeight: 844,
        viewportHeight: 450,
        viewportScale: 1,
        layoutHeight: 844,
        hasCoarsePointer: true,
      }),
    ).toBe(false);
  });
});
