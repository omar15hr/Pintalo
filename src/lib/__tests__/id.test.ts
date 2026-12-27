import { describe, expect, it } from 'vitest';
import { createId } from '../id';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('createId (UUID v4 & LAN HTTP fallback)', () => {
  it('generates unique valid UUID v4 values using crypto.randomUUID', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const id = createId();
      expect(id).toMatch(UUID_V4_REGEX);
      ids.add(id);
    }
    expect(ids.size).toBe(50);
  });

  it('falls back to crypto.getRandomValues when crypto.randomUUID is unavailable (LAN HTTP)', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: {
        getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
      },
    });
    try {
      const ids = new Set<string>();
      for (let i = 0; i < 20; i++) {
        const id = createId();
        expect(id).toMatch(UUID_V4_REGEX);
        ids.add(id);
      }
      expect(ids.size).toBe(20);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });

  it('falls back to Math.random when globalThis.crypto is completely absent', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: undefined,
    });
    try {
      const id = createId();
      expect(id).toMatch(UUID_V4_REGEX);
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        configurable: true,
        value: originalCrypto,
      });
    }
  });
});
