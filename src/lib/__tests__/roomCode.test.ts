import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../constants';
import {
  applyRoomCodeInput,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from '../roomCode';

describe('roomCode', () => {
  it('generates 4-letter codes exclusively from ROOM_CODE_ALPHABET (no I or O)', () => {
    for (let i = 0; i < 30; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(isValidRoomCode(code)).toBe(true);
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch);
      }
      expect(code).not.toContain('I');
      expect(code).not.toContain('O');
    }
  });

  it('normalizes and validates room codes', () => {
    expect(normalizeRoomCode(' kplm-99 ')).toBe('KPLM');
    expect(normalizeRoomCode('ab')).toBe('AB');
    expect(isValidRoomCode('KPLM')).toBe(true);
    expect(isValidRoomCode('KPLO')).toBe(false);
    expect(isValidRoomCode('KPLI')).toBe(false);
    expect(isValidRoomCode('KPL')).toBe(false);
  });

  it('replaces a single edited slot without overwriting the next slot, and distributes multi-char paste', () => {
    expect(applyRoomCodeInput(['', '', '', ''], 0, 'k')).toEqual({
      slots: ['K', '', '', ''],
      focusIndex: 1,
    });

    // Cursor after existing 'P' -> rawValue 'PR': replaces slot 1 with 'R' without touching 'L'
    expect(applyRoomCodeInput(['K', 'P', 'L', 'M'], 1, 'PR')).toEqual({
      slots: ['K', 'R', 'L', 'M'],
      focusIndex: 2,
    });

    // Cursor before existing 'P' -> rawValue 'RP': replaces slot 1 with 'R'
    expect(applyRoomCodeInput(['K', 'P', 'L', 'M'], 1, 'RP')).toEqual({
      slots: ['K', 'R', 'L', 'M'],
      focusIndex: 2,
    });

    // Typing the same letter 'PP' keeps 'P' and moves focus forward without overwriting 'L'
    expect(applyRoomCodeInput(['K', 'P', 'L', 'M'], 1, 'PP')).toEqual({
      slots: ['K', 'P', 'L', 'M'],
      focusIndex: 2,
    });

    // Clearing a slot keeps focus on that slot
    expect(applyRoomCodeInput(['K', 'P', 'L', 'M'], 2, '')).toEqual({
      slots: ['K', 'P', '', 'M'],
      focusIndex: 2,
    });

    // Full 4-letter autofill/paste into an already-filled slot distributes across all 4 slots
    expect(applyRoomCodeInput(['X', '', '', ''], 0, 'XKPLM')).toEqual({
      slots: ['K', 'P', 'L', 'M'],
      focusIndex: 3,
    });
  });
});
