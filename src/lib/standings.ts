export interface PlayerScore {
  id: string;
  nickname: string;
  score: number;
  colorIndex: number;
  /** True si el jugador no está actualmente en Presence pero sigue en el marcador (SPEC 04). */
  isDisconnected?: boolean;
}

export interface RankedPlayerScore extends PlayerScore {
  /** Puesto según ranking olímpico (1, 1, 3...). */
  rank: number;
  /** Cantidad de jugadores que comparten este mismo puesto. */
  tiedCount: number;
}

export interface RankGroup {
  rank: number;
  score: number;
  players: RankedPlayerScore[];
}

export type PodiumMode = 'classic-podium' | 'tied-podium' | 'all-zero';

export interface PodiumModel {
  mode: PodiumMode;
  ranked: RankedPlayerScore[];
  /** Grupos con rank <= 3 (vacío cuando mode === 'all-zero'). */
  podiumGroups: RankGroup[];
  /** Jugadores fuera del podio (rank > 3, o todos cuando mode === 'all-zero'). */
  rest: RankedPlayerScore[];
}

export function formatPoints(points: number): string {
  return `${points.toLocaleString('es-ES')} pts`;
}

function compareStandings(a: PlayerScore, b: PlayerScore): number {
  if (b.score !== a.score) return b.score - a.score;
  const byName = a.nickname.localeCompare(b.nickname, 'es', { sensitivity: 'base' });
  if (byName !== 0) return byName;
  return a.id.localeCompare(b.id);
}

/**
 * Ordena la clasificación de forma determinista y asigna puestos con ranking olímpico
 * (`1, 1, 3, 4`). El desempate alfabético es solo visual: todos los empatados comparten `rank`.
 */
export function rankStandings(standings: readonly PlayerScore[]): RankedPlayerScore[] {
  if (standings.length === 0) return [];

  const sorted = [...standings].sort(compareStandings);
  const ranked: RankedPlayerScore[] = [];

  let groupStart = 0;
  while (groupStart < sorted.length) {
    const score = sorted[groupStart].score;
    let groupEnd = groupStart + 1;
    while (groupEnd < sorted.length && sorted[groupEnd].score === score) {
      groupEnd++;
    }

    const rank = groupStart + 1;
    const tiedCount = groupEnd - groupStart;
    for (let i = groupStart; i < groupEnd; i++) {
      ranked.push({
        ...sorted[i],
        rank,
        tiedCount,
      });
    }

    groupStart = groupEnd;
  }

  return ranked;
}

export function groupStandingsByRank(ranked: readonly RankedPlayerScore[]): RankGroup[] {
  const groups: RankGroup[] = [];

  for (const player of ranked) {
    const last = groups[groups.length - 1];
    if (last && last.rank === player.rank) {
      last.players.push(player);
    } else {
      groups.push({
        rank: player.rank,
        score: player.score,
        players: [player],
      });
    }
  }

  return groups;
}

export function buildPodiumModel(standings: readonly PlayerScore[]): PodiumModel {
  const ranked = rankStandings(standings);
  if (ranked.length === 0) {
    return {
      mode: 'classic-podium',
      ranked: [],
      podiumGroups: [],
      rest: [],
    };
  }

  if (ranked[0].score <= 0) {
    return {
      mode: 'all-zero',
      ranked,
      podiumGroups: [],
      rest: ranked,
    };
  }

  const groups = groupStandingsByRank(ranked);
  const podiumGroups = groups.filter((group) => group.rank <= 3);
  const rest = ranked.filter((player) => player.rank > 3);
  const hasPodiumTie = podiumGroups.some((group) => group.players.length > 1);

  return {
    mode: hasPodiumTie ? 'tied-podium' : 'classic-podium',
    ranked,
    podiumGroups,
    rest,
  };
}

export function formatResultsHeadline(podium: PodiumModel): string {
  if (podium.ranked.length === 0) return '¡Fin de la partida!';
  if (podium.mode === 'all-zero') return '¡Nadie sumó puntos!';

  const firstGroup = podium.podiumGroups.find((group) => group.rank === 1);
  if (!firstGroup || firstGroup.players.length === 0) return '¡Fin de la partida!';
  if (firstGroup.players.length === 1) return `¡Ganó ${firstGroup.players[0].nickname}!`;
  if (firstGroup.players.length === 2) {
    return `¡Empate entre ${firstGroup.players[0].nickname} y ${firstGroup.players[1].nickname}!`;
  }
  return '¡Empate en el 1.º puesto!';
}
