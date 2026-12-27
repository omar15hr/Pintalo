import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../constants';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../roomCode';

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
});
