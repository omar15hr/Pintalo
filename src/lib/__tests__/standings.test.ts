import { describe, expect, it } from 'vitest';
import {
  buildPodiumModel,
  formatResultsHeadline,
  rankStandings,
  type PlayerScore,
} from '../standings';

const makePlayer = (id: string, nickname: string, score: number, idx = 0): PlayerScore => ({
  id,
  nickname,
  score,
  colorIndex: idx,
});

describe('rankStandings', () => {
  it('assigns Olympic ranks (1, 1, 3, 4) with deterministic Spanish alphabetical tie-break', () => {
    const ranked = rankStandings([
      makePlayer('p1', 'Tomás', 500, 0),
      makePlayer('p2', 'Ángela', 900, 1),
      makePlayer('p3', 'Sofía', 900, 2),
      makePlayer('p4', 'Diego', 300, 3),
    ]);

    expect(ranked.map((p) => ({ name: p.nickname, rank: p.rank, tied: p.tiedCount }))).toEqual([
      { name: 'Ángela', rank: 1, tied: 2 },
      { name: 'Sofía', rank: 1, tied: 2 },
      { name: 'Tomás', rank: 3, tied: 1 },
      { name: 'Diego', rank: 4, tied: 1 },
    ]);
  });
});

describe('buildPodiumModel & formatResultsHeadline', () => {
  it('detects all-zero matches without podium groups', () => {
    const model = buildPodiumModel([
      makePlayer('p1', 'Sofía', 0),
      makePlayer('p2', 'Diego', 0),
    ]);

    expect(model.mode).toBe('all-zero');
    expect(model.podiumGroups).toHaveLength(0);
    expect(model.rest).toHaveLength(2);
    expect(formatResultsHeadline(model)).toBe('¡Nadie sumó puntos!');
  });

  it('builds classic-podium when ranks 1..3 have no ties', () => {
    const model = buildPodiumModel([
      makePlayer('p1', 'Sofía', 1200),
      makePlayer('p2', 'Martina', 900),
      makePlayer('p3', 'Diego', 600),
      makePlayer('p4', 'Tomás', 400),
    ]);

    expect(model.mode).toBe('classic-podium');
    expect(model.podiumGroups.map((g) => g.rank)).toEqual([1, 2, 3]);
    expect(model.rest.map((p) => p.nickname)).toEqual(['Tomás']);
    expect(formatResultsHeadline(model)).toBe('¡Ganó Sofía!');
  });

  it('builds classic-podium with two ranks for a non-tied 2-player match', () => {
    const model = buildPodiumModel([
      makePlayer('p1', 'Sofía', 540),
      makePlayer('p2', 'Martina', 360),
    ]);

    expect(model.mode).toBe('classic-podium');
    expect(model.podiumGroups.map((g) => g.rank)).toEqual([1, 2]);
    expect(model.rest).toHaveLength(0);
    expect(formatResultsHeadline(model)).toBe('¡Ganó Sofía!');
  });

  it('builds tied-podium and formats 2-way and 3-way first-place ties', () => {
    const twoWay = buildPodiumModel([
      makePlayer('p1', 'Sofía', 1000),
      makePlayer('p2', 'Martina', 1000),
      makePlayer('p3', 'Diego', 500),
    ]);
    expect(twoWay.mode).toBe('tied-podium');
    expect(formatResultsHeadline(twoWay)).toBe('¡Empate entre Martina y Sofía!');

    const threeWay = buildPodiumModel([
      makePlayer('p1', 'Sofía', 1000),
      makePlayer('p2', 'Martina', 1000),
      makePlayer('p3', 'Diego', 1000),
    ]);
    expect(threeWay.mode).toBe('tied-podium');
    expect(formatResultsHeadline(threeWay)).toBe('¡Empate en el 1.º puesto!');
  });
});
