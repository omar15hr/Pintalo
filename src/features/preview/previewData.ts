import type { GuessItem } from '../../components/game/ChatFeed';
import type { PlayerScore, TeamResultEntry } from '../../screens/game/ResultsScreen';
import type { TeamIntroMember } from '../../screens/game/TeamIntroScreen';
import type { TurnEarnedItem } from '../../screens/game/TurnSummaryScreen';
import type {
  DrawStroke,
  Player,
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
} from '../../types/room';
import type { PreviewTieMode } from './previewParams';

export const PREVIEW_USED_WORDS = ['elefante', 'pizza'] as const;

export const PREVIEW_PLAYERS: Player[] = [
  { id: 'p-sofia', nickname: 'Sofía', joinedAt: 1 },
  { id: 'p-martina', nickname: 'Martina', joinedAt: 2 },
  { id: 'p-diego', nickname: 'Diego', joinedAt: 3 },
  { id: 'p-tomas', nickname: 'Tomás', joinedAt: 4 },
  { id: 'p-camila', nickname: 'Camila', joinedAt: 5 },
];

export const PREVIEW_TEAM_PLAYERS: Player[] = PREVIEW_PLAYERS.slice(0, 4);

export const PREVIEW_TEAM_GUESSES: GuessItem[] = [
  { id: 't0', playerName: 'Diego', text: 'caballo', status: 'normal' },
  { id: 't1', playerName: 'Tú', text: 'cebra', status: 'close', isOwn: true },
];

/** Dibujo de ejemplo (casa + sol) en coordenadas normalizadas [0, 1] para la miniatura rival (SPEC 27). */
export const PREVIEW_RIVAL_STROKES: DrawStroke[] = [
  {
    id: 'rival-grass',
    color: '#12B552',
    sizeRatio: 0.032,
    points: [
      { x: 0.1, y: 0.82 },
      { x: 0.36, y: 0.79 },
      { x: 0.66, y: 0.8 },
      { x: 0.9, y: 0.82 },
    ],
  },
  {
    id: 'rival-sun',
    color: '#FFC400',
    sizeRatio: 0.03,
    points: [
      { x: 0.28, y: 0.21 },
      { x: 0.269, y: 0.25 },
      { x: 0.24, y: 0.279 },
      { x: 0.2, y: 0.29 },
      { x: 0.16, y: 0.279 },
      { x: 0.131, y: 0.25 },
      { x: 0.12, y: 0.21 },
      { x: 0.131, y: 0.17 },
      { x: 0.16, y: 0.141 },
      { x: 0.2, y: 0.13 },
      { x: 0.24, y: 0.141 },
      { x: 0.269, y: 0.17 },
      { x: 0.28, y: 0.21 },
    ],
  },
  {
    id: 'rival-wall-left',
    color: '#1D1B2E',
    sizeRatio: 0.028,
    points: [
      { x: 0.31, y: 0.49 },
      { x: 0.31, y: 0.8 },
    ],
  },
  {
    id: 'rival-wall-right',
    color: '#1D1B2E',
    sizeRatio: 0.028,
    points: [
      { x: 0.79, y: 0.49 },
      { x: 0.79, y: 0.8 },
    ],
  },
  {
    id: 'rival-wall-bottom',
    color: '#1D1B2E',
    sizeRatio: 0.028,
    points: [
      { x: 0.31, y: 0.8 },
      { x: 0.79, y: 0.8 },
    ],
  },
  {
    id: 'rival-roof-left',
    color: '#F0263C',
    sizeRatio: 0.032,
    points: [
      { x: 0.23, y: 0.49 },
      { x: 0.55, y: 0.2 },
    ],
  },
  {
    id: 'rival-roof-right',
    color: '#F0263C',
    sizeRatio: 0.032,
    points: [
      { x: 0.55, y: 0.2 },
      { x: 0.87, y: 0.49 },
    ],
  },
  {
    id: 'rival-roof-base',
    color: '#F0263C',
    sizeRatio: 0.032,
    points: [
      { x: 0.23, y: 0.49 },
      { x: 0.87, y: 0.49 },
    ],
  },
  {
    id: 'rival-door-left',
    color: '#9A5526',
    sizeRatio: 0.028,
    points: [
      { x: 0.58, y: 0.8 },
      { x: 0.58, y: 0.6 },
    ],
  },
  {
    id: 'rival-door-top',
    color: '#9A5526',
    sizeRatio: 0.028,
    points: [
      { x: 0.58, y: 0.6 },
      { x: 0.71, y: 0.6 },
    ],
  },
  {
    id: 'rival-door-right',
    color: '#9A5526',
    sizeRatio: 0.028,
    points: [
      { x: 0.71, y: 0.6 },
      { x: 0.71, y: 0.8 },
    ],
  },
  {
    id: 'rival-window-top',
    color: '#1F6BFF',
    sizeRatio: 0.026,
    points: [
      { x: 0.38, y: 0.56 },
      { x: 0.5, y: 0.56 },
    ],
  },
  {
    id: 'rival-window-right',
    color: '#1F6BFF',
    sizeRatio: 0.026,
    points: [
      { x: 0.5, y: 0.56 },
      { x: 0.5, y: 0.68 },
    ],
  },
  {
    id: 'rival-window-bottom',
    color: '#1F6BFF',
    sizeRatio: 0.026,
    points: [
      { x: 0.5, y: 0.68 },
      { x: 0.38, y: 0.68 },
    ],
  },
  {
    id: 'rival-window-left',
    color: '#1F6BFF',
    sizeRatio: 0.026,
    points: [
      { x: 0.38, y: 0.68 },
      { x: 0.38, y: 0.56 },
    ],
  },
];

export const PREVIEW_GUESSES: GuessItem[] = [
  { id: '0', playerName: 'Camila', text: 'perro', status: 'normal' },
  { id: '1', playerName: 'Diego', text: 'caballo', status: 'normal' },
  { id: '2', playerName: 'Tomás', text: 'llama', status: 'normal' },
  { id: '3', playerName: 'Camila', text: 'dinosaurio', status: 'normal' },
  { id: '4', playerName: 'Tú', text: 'cebra', status: 'close', isOwn: true },
];

export const PREVIEW_STANDINGS: PlayerScore[] = [
  { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
  { id: 'p-martina', nickname: 'Martina', score: 1240, colorIndex: 1 },
  { id: 'p-diego', nickname: 'Diego', score: 980, colorIndex: 2 },
  { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
  { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
];

export const PREVIEW_TIE_STANDINGS: Record<PreviewTieMode, PlayerScore[]> = {
  primero: [
    { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
    { id: 'p-martina', nickname: 'Martina', score: 1510, colorIndex: 1 },
    { id: 'p-diego', nickname: 'Diego', score: 980, colorIndex: 2 },
    { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
    { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
  ],
  triple: [
    { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
    { id: 'p-martina', nickname: 'Martina', score: 1510, colorIndex: 1 },
    { id: 'p-diego', nickname: 'Diego', score: 1510, colorIndex: 2 },
    { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
    { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
  ],
  segundo: [
    { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
    { id: 'p-martina', nickname: 'Martina', score: 1240, colorIndex: 1 },
    { id: 'p-diego', nickname: 'Diego', score: 1240, colorIndex: 2 },
    { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
    { id: 'p-camila', nickname: 'Camila', score: 760, colorIndex: 4 },
  ],
  tercero: [
    { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
    { id: 'p-martina', nickname: 'Martina', score: 1240, colorIndex: 1 },
    { id: 'p-diego', nickname: 'Diego', score: 980, colorIndex: 2 },
    { id: 'p-tomas', nickname: 'Tomás', score: 980, colorIndex: 3 },
    { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
  ],
  cero: [
    { id: 'p-sofia', nickname: 'Sofía', score: 0, colorIndex: 0 },
    { id: 'p-martina', nickname: 'Martina', score: 0, colorIndex: 1 },
    { id: 'p-diego', nickname: 'Diego', score: 0, colorIndex: 2 },
    { id: 'p-tomas', nickname: 'Tomás', score: 0, colorIndex: 3 },
    { id: 'p-camila', nickname: 'Camila', score: 0, colorIndex: 4 },
  ],
};

export const PREVIEW_SUMMARY_STANDINGS: PlayerScore[] = [
  { id: 'p-sofia', nickname: 'Sofía', score: 620, colorIndex: 0 },
  { id: 'p-martina', nickname: 'Martina', score: 620, colorIndex: 1 },
  { id: 'p-diego', nickname: 'Diego', score: 450, colorIndex: 2 },
  { id: 'p-tomas', nickname: 'Tomás', score: 310, colorIndex: 3 },
  { id: 'p-camila', nickname: 'Camila', score: 240, colorIndex: 4 },
  { id: 'p-lucas', nickname: 'Lucas', score: 180, colorIndex: 5, isDisconnected: true },
];

export const PREVIEW_SUMMARY_EARNED: TurnEarnedItem[] = [
  { playerId: 'p-sofia', playerName: 'Sofía', colorIndex: 0, points: 185, role: 'guesser' },
  { playerId: 'p-martina', playerName: 'Martina', colorIndex: 1, points: 150, role: 'drawer' },
  { playerId: 'p-diego', playerName: 'Diego', colorIndex: 2, points: 10, role: 'near_miss' },
];

export function buildPreviewTeamFixtures(
  previewTeamId: TeamId,
  tieMode: PreviewTieMode | null,
  summaryReason: 'word_guessed' | 'time_up',
): {
  teamsMap: TeamAssignments;
  blueIntro: TeamIntroMember[];
  pinkIntro: TeamIntroMember[];
  teamStandings: PlayerScore[];
  teamResults: TeamResultEntry[];
  summaryScores: TeamScores;
  nextTeamDrawers: TeamDrawers;
} {
  const isPink = previewTeamId === 'pink';
  const teamsMap: TeamAssignments = isPink
    ? {
        'p-martina': 'blue',
        'p-tomas': 'blue',
        'p-sofia': 'pink',
        'p-diego': 'pink',
      }
    : {
        'p-sofia': 'blue',
        'p-diego': 'blue',
        'p-martina': 'pink',
        'p-tomas': 'pink',
      };

  const sofiaPair: TeamIntroMember[] = [
    { id: 'p-sofia', nickname: 'Sofía', colorIndex: 0, isDrawer: true },
    { id: 'p-diego', nickname: 'Diego', colorIndex: 2, isDrawer: false },
  ];
  const martinaPair: TeamIntroMember[] = [
    { id: 'p-martina', nickname: 'Martina', colorIndex: 1, isDrawer: true },
    { id: 'p-tomas', nickname: 'Tomás', colorIndex: 3, isDrawer: false },
  ];

  const teamStandings = PREVIEW_STANDINGS.slice(0, 4);
  const blueMembers = teamStandings.filter((p) => teamsMap[p.id] === 'blue');
  const pinkMembers = teamStandings.filter((p) => teamsMap[p.id] === 'pink');

  let teamResults: TeamResultEntry[];
  if (tieMode === 'cero') {
    teamResults = [
      { teamId: 'blue', score: 0, members: blueMembers },
      { teamId: 'pink', score: 0, members: pinkMembers },
    ];
  } else if (tieMode === 'primero') {
    teamResults = [
      { teamId: 'blue', score: 620, members: blueMembers },
      { teamId: 'pink', score: 620, members: pinkMembers },
    ];
  } else {
    teamResults = [
      { teamId: 'blue', score: isPink ? 540 : 720, members: blueMembers },
      { teamId: 'pink', score: isPink ? 720 : 540, members: pinkMembers },
    ];
  }

  const summaryScores: TeamScores =
    summaryReason === 'word_guessed'
      ? isPink
        ? { blue: 320, pink: 495 }
        : { blue: 495, pink: 320 }
      : { blue: 320, pink: 320 };

  const nextTeamDrawers: TeamDrawers = isPink
    ? { blue: 'p-tomas', pink: 'p-diego' }
    : { blue: 'p-diego', pink: 'p-tomas' };

  return {
    teamsMap,
    blueIntro: isPink ? martinaPair : sofiaPair,
    pinkIntro: isPink ? sofiaPair : martinaPair,
    teamStandings,
    teamResults,
    summaryScores,
    nextTeamDrawers,
  };
}
