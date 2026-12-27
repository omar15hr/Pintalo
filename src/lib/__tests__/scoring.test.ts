import { describe, expect, it } from 'vitest';
import { DEFAULT_TURN_DURATION } from '../constants';
import {
  computeDrawerPoints,
  computeElapsedSeconds,
  computeGuesserPoints,
  computeSpeedRatio,
  computeTurnScores,
} from '../scoring';

describe('scoring', () => {
  it('computes speed ratio clamped to [0, 1] and handles invalid inputs safely', () => {
    expect(computeSpeedRatio(90, 90)).toBe(1);
    expect(computeSpeedRatio(45, 90)).toBe(0.5);
    expect(computeSpeedRatio(0, 90)).toBe(0);
    expect(computeSpeedRatio(-10, 90)).toBe(0);
    expect(computeSpeedRatio(120, 90)).toBe(1);
    expect(computeSpeedRatio(Number.NaN, 90)).toBe(0);
    expect(computeSpeedRatio(10, 0)).toBe(1);
  });

  it('awards 100..220 for guesser and 80..180 for drawer based on speed', () => {
    expect(computeGuesserPoints(DEFAULT_TURN_DURATION, DEFAULT_TURN_DURATION)).toBe(220);
    expect(computeGuesserPoints(0, DEFAULT_TURN_DURATION)).toBe(100);
    expect(computeGuesserPoints(45, DEFAULT_TURN_DURATION)).toBe(160);

    expect(computeDrawerPoints(DEFAULT_TURN_DURATION, DEFAULT_TURN_DURATION)).toBe(180);
    expect(computeDrawerPoints(0, DEFAULT_TURN_DURATION)).toBe(80);
    expect(computeDrawerPoints(45, DEFAULT_TURN_DURATION)).toBe(130);
  });

  it('clamps elapsedSeconds to [1, turnDuration]', () => {
    expect(computeElapsedSeconds(90, 90)).toBe(1);
    expect(computeElapsedSeconds(89, 90)).toBe(1);
    expect(computeElapsedSeconds(45, 90)).toBe(45);
    expect(computeElapsedSeconds(0, 90)).toBe(90);
    expect(computeElapsedSeconds(-5, 90)).toBe(90);
  });

  it('combines guesser, drawer and elapsed seconds in computeTurnScores', () => {
    expect(computeTurnScores(45, 90)).toEqual({
      guesserPoints: 160,
      drawerPoints: 130,
      elapsedSeconds: 45,
    });
  });
});
