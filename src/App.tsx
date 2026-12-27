import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ConnectionBanner } from './components/ConnectionBanner';
import { DrawerCanvasScreen } from './components/DrawerCanvasScreen';
import { ExitConfirmDialog, type ExitDialogContext } from './components/ExitConfirmDialog';
import { GameFlow } from './components/GameFlow';
import { GuesserScreen, type GuessItem } from './components/GuesserScreen';
import { HomeScreen } from './components/HomeScreen';
import { HowToPlaySheet } from './components/HowToPlaySheet';
import { LobbyScreen } from './components/LobbyScreen';
import { RejoiningScreen } from './components/RejoiningScreen';
import { ResultsScreen, type PlayerScore, type TeamResultEntry } from './components/ResultsScreen';
import { RoomMenuSheet } from './components/RoomMenuSheet';
import { SecretWordScreen } from './components/SecretWordScreen';
import { TeamIntroScreen, type TeamIntroMember } from './components/TeamIntroScreen';
import type { Announcement } from './components/TurnAnnouncement';
import { TurnSummaryScreen, type TurnEarnedItem } from './components/TurnSummaryScreen';
import { useExitGuard, type ExitGuardStatus } from './hooks/useExitGuard';
import { useRoom } from './hooks/useRoom';
import { useSound, type SoundControls } from './hooks/useSound';
import { useWakeLock } from './hooks/useWakeLock';
import {
  CHOOSE_WORD_SECONDS,
  DEFAULT_GAME_MODE,
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_WORD_CATEGORY,
  TEAM_INTRO_SECONDS,
} from './lib/constants';
import { normalizeRoomCode } from './lib/roomCode';
import { loadSession } from './lib/session';
import { canUseTeamMode, getOpposingTeam } from './lib/teams';
import type {
  DrawStroke,
  GameMode,
  Player,
  RoomErrorCode,
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
  TotalRounds,
  TurnDuration,
  WordCategory,
} from './types/room';

const ERROR_MESSAGES: Record<RoomErrorCode, string> = {
  ROOM_NOT_FOUND: 'Sala no encontrada. Verifica el código de 4 letras e inténtalo de nuevo.',
  ROOM_FULL: 'La sala está llena (máximo 12 jugadores).',
  GAME_ALREADY_STARTED: 'La partida ya comenzó. Espera a que termine o crea otra sala.',
  MISSING_ENV:
    'Falta configurar Supabase. Crea un archivo .env.local con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver .env.example).',
  CONNECTION_ERROR:
    'No se pudo conectar con Supabase Realtime. Revisa tu conexión y las credenciales en .env.local.',
  REJOIN_FAILED: 'No se pudo entrar a la partida. Puede que ya haya terminado.',
};

const PREVIEW_USED_WORDS = ['elefante', 'pizza'] as const;

const PREVIEW_PLAYERS: Player[] = [
  { id: 'p-sofia', nickname: 'Sofía', joinedAt: 1 },
  { id: 'p-martina', nickname: 'Martina', joinedAt: 2 },
  { id: 'p-diego', nickname: 'Diego', joinedAt: 3 },
  { id: 'p-tomas', nickname: 'Tomás', joinedAt: 4 },
  { id: 'p-camila', nickname: 'Camila', joinedAt: 5 },
];

const PREVIEW_TEAM_PLAYERS: Player[] = PREVIEW_PLAYERS.slice(0, 4);

const PREVIEW_TEAM_GUESSES: GuessItem[] = [
  { id: 't0', playerName: 'Diego', text: 'caballo', status: 'normal' },
  { id: 't1', playerName: 'Tú', text: 'cebra', status: 'close', isOwn: true },
];

/** Dibujo de ejemplo (casa + sol) en coordenadas normalizadas [0, 1] para la miniatura rival (SPEC 27). */
const PREVIEW_RIVAL_STROKES: DrawStroke[] = [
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

const PREVIEW_GUESSES: GuessItem[] = [
  { id: '0', playerName: 'Camila', text: 'perro', status: 'normal' },
  { id: '1', playerName: 'Diego', text: 'caballo', status: 'normal' },
  { id: '2', playerName: 'Tomás', text: 'llama', status: 'normal' },
  { id: '3', playerName: 'Camila', text: 'dinosaurio', status: 'normal' },
  { id: '4', playerName: 'Tú', text: 'cebra', status: 'close', isOwn: true },
];

const PREVIEW_STANDINGS: PlayerScore[] = [
  { id: 'p-sofia', nickname: 'Sofía', score: 1510, colorIndex: 0 },
  { id: 'p-martina', nickname: 'Martina', score: 1240, colorIndex: 1 },
  { id: 'p-diego', nickname: 'Diego', score: 980, colorIndex: 2 },
  { id: 'p-tomas', nickname: 'Tomás', score: 760, colorIndex: 3 },
  { id: 'p-camila', nickname: 'Camila', score: 615, colorIndex: 4 },
];

type PreviewTieMode = 'primero' | 'triple' | 'segundo' | 'tercero' | 'cero';

const PREVIEW_TIE_STANDINGS: Record<PreviewTieMode, PlayerScore[]> = {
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

const PREVIEW_SUMMARY_STANDINGS: PlayerScore[] = [
  { id: 'p-sofia', nickname: 'Sofía', score: 620, colorIndex: 0 },
  { id: 'p-martina', nickname: 'Martina', score: 620, colorIndex: 1 },
  { id: 'p-diego', nickname: 'Diego', score: 450, colorIndex: 2 },
  { id: 'p-tomas', nickname: 'Tomás', score: 310, colorIndex: 3 },
  { id: 'p-camila', nickname: 'Camila', score: 240, colorIndex: 4 },
  { id: 'p-lucas', nickname: 'Lucas', score: 180, colorIndex: 5, isDisconnected: true },
];

const PREVIEW_SUMMARY_EARNED: TurnEarnedItem[] = [
  { playerId: 'p-sofia', playerName: 'Sofía', colorIndex: 0, points: 185, role: 'guesser' },
  { playerId: 'p-martina', playerName: 'Martina', colorIndex: 1, points: 150, role: 'drawer' },
  { playerId: 'p-diego', playerName: 'Diego', colorIndex: 2, points: 10, role: 'near_miss' },
];

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('room') ?? '');
}

function getPreviewScreenFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('preview');
}

/** `&equipos=1`: vista previa en modo por equipos (SPEC 26). */
function getPreviewTeamsEnabledFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('equipos') === '1';
}

/** `&equipo=azul|rosa`: equipo del jugador actual en vista previa por equipos (por defecto `azul`). */
function getPreviewTeamIdFromUrl(): TeamId {
  return new URLSearchParams(window.location.search).get('equipo') === 'rosa' ? 'pink' : 'blue';
}

/** `&anuncio=acierto|rival|tiempo`: tarjeta de fin de turno en las vistas previas 4 y 5. */
function getPreviewAnnouncementFromUrl(
  teamsEnabled: boolean,
  teamId: TeamId,
): Announcement | null {
  const kind = new URLSearchParams(window.location.search).get('anuncio');
  if (kind === 'acierto') {
    return teamsEnabled
      ? {
          kind: 'guessed',
          winnerName: 'Diego',
          isOwn: false,
          word: 'jirafa',
          winnerTeamId: teamId,
          isOwnTeam: true,
        }
      : { kind: 'guessed', winnerName: 'Diego', isOwn: false, word: 'jirafa' };
  }
  if (kind === 'rival' && teamsEnabled) {
    return {
      kind: 'guessed',
      winnerName: 'Tomás',
      isOwn: false,
      word: 'jirafa',
      winnerTeamId: getOpposingTeam(teamId),
      isOwnTeam: false,
    };
  }
  if (kind === 'tiempo') return { kind: 'time_up', word: 'jirafa' };
  return null;
}

/** `&teclado=1`: vista previa 5 como si el teclado del móvil estuviera abierto (SPEC 13). */
function getPreviewKeyboardOpenFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('teclado') === '1';
}

/** `&salir=1`: diálogo de confirmación al salir abierto sobre la vista previa (SPEC 15). */
function getPreviewExitDialogFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('salir') === '1';
}

/** `&red=1`: aviso de conexión perdida sobre cualquier pantalla de vista previa (SPEC 17). */
function getPreviewConnectionLostFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('red') === '1';
}

/** `&estado=error`: estado de fallo en la vista previa 8 (`RejoiningScreen`, SPEC 17). */
function getPreviewRejoinFailedFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('estado') === 'error';
}

/** `&invitado=1`: vista previa 2 (`LobbyScreen`) como invitado en solo lectura (SPEC 18). */
function getPreviewGuestFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('invitado') === '1';
}

/** `&menu=1`: menú de sala abierto sobre las pantallas de partida en vista previa (SPEC 19). */
function getPreviewMenuOpenFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('menu') === '1';
}

/** `&empate=primero|triple|segundo|tercero|cero`: escenarios de empate en `?preview=6` (SPEC 23). */
function getPreviewTieModeFromUrl(): PreviewTieMode | null {
  const value = new URLSearchParams(window.location.search).get('empate');
  if (
    value === 'primero' ||
    value === 'triple' ||
    value === 'segundo' ||
    value === 'tercero' ||
    value === 'cero'
  ) {
    return value;
  }
  return null;
}

/** `&motivo=acierto|tiempo`: motivo del fin de turno en `?preview=9` (`TurnSummaryScreen`, SPEC 23). */
function getPreviewSummaryReasonFromUrl(): 'word_guessed' | 'time_up' {
  return new URLSearchParams(window.location.search).get('motivo') === 'tiempo'
    ? 'time_up'
    : 'word_guessed';
}

function updateRoomQueryParam(code: string | null): string {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
  return nextUrl;
}

function PreviewRouter({ screen, sound }: { screen: string; sound: SoundControls }) {
  const [step, setStep] = useState(screen);
  const [turnDuration, setTurnDuration] = useState<TurnDuration>(75);
  const [totalRounds, setTotalRounds] = useState<TotalRounds>(DEFAULT_TOTAL_ROUNDS);
  const [wordCategory, setWordCategory] = useState<WordCategory>(DEFAULT_WORD_CATEGORY);
  const [initialTeamsFlag] = useState(() => screen === '10' || getPreviewTeamsEnabledFromUrl());
  const [gameMode, setGameMode] = useState<GameMode>(() =>
    screen === '10' || getPreviewTeamsEnabledFromUrl() ? 'teams' : DEFAULT_GAME_MODE,
  );
  const [previewTeamId] = useState<TeamId>(() => getPreviewTeamIdFromUrl());
  const [previewStrokes, setPreviewStrokes] = useState<DrawStroke[] | undefined>(undefined);
  const [rivalPipCollapsed, setRivalPipCollapsed] = useState<boolean>(false);
  const [isGuest] = useState(() => getPreviewGuestFromUrl());
  const [announcement] = useState<Announcement | null>(() =>
    getPreviewAnnouncementFromUrl(
      screen === '10' || getPreviewTeamsEnabledFromUrl(),
      getPreviewTeamIdFromUrl(),
    ),
  );
  const [keyboardOpen] = useState(() => getPreviewKeyboardOpenFromUrl());
  const [connectionLost] = useState(() => getPreviewConnectionLostFromUrl());
  const [rejoinFailed, setRejoinFailed] = useState(() => getPreviewRejoinFailedFromUrl());
  const [tieMode] = useState<PreviewTieMode | null>(() => getPreviewTieModeFromUrl());
  const [summaryReason] = useState<'word_guessed' | 'time_up'>(() =>
    getPreviewSummaryReasonFromUrl(),
  );
  const [exitDialogStatus, setExitDialogStatus] = useState<ExitGuardStatus>(() =>
    getPreviewExitDialogFromUrl() ? 'confirm' : 'closed',
  );
  const [gameOverlay, setGameOverlay] = useState<'none' | 'menu' | 'help'>(() =>
    screen !== '1' && screen !== '2' && screen !== '7' && getPreviewMenuOpenFromUrl()
      ? 'menu'
      : 'none',
  );

  const previewRound = Math.min(2, totalRounds);
  const isTeamPreview = gameMode === 'teams';
  const previewRivalTeamId = isTeamPreview ? getOpposingTeam(previewTeamId) : undefined;
  const isGamePreview = step !== '1' && step !== '2' && step !== '7';
  const exitContext: ExitDialogContext =
    step === '1' || step === '7' ? 'home' : step === '2' ? 'lobby' : 'game';

  const previewTeamsMap: TeamAssignments =
    previewTeamId === 'pink'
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

  const previewTeamBlueIntro: TeamIntroMember[] =
    previewTeamId === 'pink'
      ? [
          { id: 'p-martina', nickname: 'Martina', colorIndex: 1, isDrawer: true },
          { id: 'p-tomas', nickname: 'Tomás', colorIndex: 3, isDrawer: false },
        ]
      : [
          { id: 'p-sofia', nickname: 'Sofía', colorIndex: 0, isDrawer: true },
          { id: 'p-diego', nickname: 'Diego', colorIndex: 2, isDrawer: false },
        ];

  const previewTeamPinkIntro: TeamIntroMember[] =
    previewTeamId === 'pink'
      ? [
          { id: 'p-sofia', nickname: 'Sofía', colorIndex: 0, isDrawer: true },
          { id: 'p-diego', nickname: 'Diego', colorIndex: 2, isDrawer: false },
        ]
      : [
          { id: 'p-martina', nickname: 'Martina', colorIndex: 1, isDrawer: true },
          { id: 'p-tomas', nickname: 'Tomás', colorIndex: 3, isDrawer: false },
        ];

  const previewTeamStandings: PlayerScore[] = PREVIEW_STANDINGS.slice(0, 4);
  const previewTeamResults: TeamResultEntry[] = (() => {
    const blueMembers = previewTeamStandings.filter((p) => previewTeamsMap[p.id] === 'blue');
    const pinkMembers = previewTeamStandings.filter((p) => previewTeamsMap[p.id] === 'pink');
    if (tieMode === 'cero') {
      return [
        { teamId: 'blue', score: 0, members: blueMembers },
        { teamId: 'pink', score: 0, members: pinkMembers },
      ];
    }
    if (tieMode === 'primero') {
      return [
        { teamId: 'blue', score: 620, members: blueMembers },
        { teamId: 'pink', score: 620, members: pinkMembers },
      ];
    }
    return [
      { teamId: 'blue', score: previewTeamId === 'pink' ? 540 : 720, members: blueMembers },
      { teamId: 'pink', score: previewTeamId === 'pink' ? 720 : 540, members: pinkMembers },
    ];
  })();
  const previewTeamSummaryScores: TeamScores =
    summaryReason === 'word_guessed'
      ? previewTeamId === 'pink'
        ? { blue: 320, pink: 495 }
        : { blue: 495, pink: 320 }
      : { blue: 320, pink: 320 };
  const previewNextTeamDrawers: TeamDrawers =
    previewTeamId === 'pink'
      ? { blue: 'p-tomas', pink: 'p-diego' }
      : { blue: 'p-diego', pink: 'p-tomas' };

  const handleOpenRoomMenu = () => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable)
    ) {
      active.blur();
    }
    setGameOverlay('menu');
  };
  const isRoomMenuOpen = isGamePreview && gameOverlay === 'menu';

  let content: ReactNode;

  if (step === '1' || step === '7') {
    content = (
      <HomeScreen
        defaultHelpOpen={step === '7'}
        initialRoomCode="KPL"
        defaultNickname="Sofía"
        isJoining={false}
        error={null}
        errorMessage={null}
        onCreateRoom={async () => {
          setStep('2');
          return true;
        }}
        onJoinRoom={async () => {
          setStep('2');
          return true;
        }}
        onClearError={() => {}}
        sound={sound}
      />
    );
  } else if (step === '2') {
    const lobbyPlayers = initialTeamsFlag ? PREVIEW_TEAM_PLAYERS : PREVIEW_PLAYERS;
    content = (
      <LobbyScreen
        code="KPLM"
        players={lobbyPlayers}
        currentPlayerId="p-sofia"
        hostId={isGuest ? 'p-martina' : 'p-sofia'}
        isHost={!isGuest}
        canStartGame={!isGuest}
        turnDuration={turnDuration}
        totalRounds={totalRounds}
        wordCategory={wordCategory}
        gameMode={gameMode}
        onChangeTurnDuration={async (d) => setTurnDuration(d)}
        onChangeTotalRounds={async (r) => setTotalRounds(r)}
        onChangeWordCategory={async (c) => setWordCategory(c)}
        onChangeGameMode={async (m) => {
          if (m === 'teams' && !canUseTeamMode(lobbyPlayers.length)) return;
          setGameMode(m);
        }}
        onStartGame={async () => setStep(gameMode === 'teams' ? '10' : '3')}
        onLeaveRoom={async () => setStep('1')}
        sound={sound}
      />
    );
  } else if (step === '10') {
    content = (
      <TeamIntroScreen
        totalRounds={totalRounds}
        blueMembers={previewTeamBlueIntro}
        pinkMembers={previewTeamPinkIntro}
        currentPlayerId="p-sofia"
        initialSeconds={TEAM_INTRO_SECONDS}
        onContinuePreview={() => setStep('4')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '3') {
    content = (
      <SecretWordScreen
        round={previewRound}
        totalRounds={totalRounds}
        initialSeconds={CHOOSE_WORD_SECONDS}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
        initialWord="jirafa"
        wordCategory={wordCategory}
        usedWords={PREVIEW_USED_WORDS}
        onSubmitWord={() => setStep('4')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '4') {
    content = (
      <DrawerCanvasScreen
        secretWord="JIRAFA"
        round={previewRound}
        totalRounds={totalRounds}
        totalSeconds={75}
        initialSeconds={47}
        recentAttempts={['caballo', 'llama', 'dinosaurio']}
        chat={isTeamPreview ? PREVIEW_TEAM_GUESSES : undefined}
        previewIllustration={true}
        locked={announcement !== null}
        announcement={announcement}
        teamId={isTeamPreview ? previewTeamId : undefined}
        rivalTeamId={previewRivalTeamId}
        rivalLiveStrokes={isTeamPreview ? PREVIEW_RIVAL_STROKES : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={() => setRivalPipCollapsed((prev) => !prev)}
        onViewAsGuesser={(_dataUrl, drawnStrokes) => {
          setPreviewStrokes(drawnStrokes.length > 0 ? drawnStrokes : undefined);
          setStep('5');
        }}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '5') {
    content = (
      <GuesserScreen
        drawerName={isTeamPreview ? 'Diego' : 'Martina'}
        drawerColorIndex={isTeamPreview ? 2 : 1}
        round={previewRound}
        totalRounds={totalRounds}
        secretWord="jirafa"
        totalSeconds={75}
        initialSeconds={32}
        liveStrokes={previewStrokes}
        initialGuesses={isTeamPreview ? PREVIEW_TEAM_GUESSES : PREVIEW_GUESSES}
        previewIllustration={true}
        revealedPositions={[2]}
        locked={announcement !== null}
        winnerName={announcement?.kind === 'guessed' ? announcement.winnerName : null}
        announcement={announcement}
        previewKeyboardOpen={keyboardOpen}
        teamId={isTeamPreview ? previewTeamId : undefined}
        rivalTeamId={previewRivalTeamId}
        rivalLiveStrokes={isTeamPreview ? PREVIEW_RIVAL_STROKES : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={() => setRivalPipCollapsed((prev) => !prev)}
        onFinishGame={() => setStep('6')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '8') {
    content = (
      <RejoiningScreen
        round={previewRound}
        totalRounds={totalRounds}
        mode="rejoin"
        failed={rejoinFailed}
        onRetry={() => setRejoinFailed(false)}
        onLeaveRoom={() => setStep('1')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '9') {
    content = (
      <TurnSummaryScreen
        round={previewRound}
        totalRounds={totalRounds}
        drawerName="Martina"
        reason={summaryReason}
        winnerName={summaryReason === 'word_guessed' ? 'Sofía' : null}
        secretWord="JIRAFA"
        earnedPoints={
          isTeamPreview
            ? []
            : summaryReason === 'word_guessed'
              ? PREVIEW_SUMMARY_EARNED
              : []
        }
        standings={isTeamPreview ? previewTeamStandings : PREVIEW_SUMMARY_STANDINGS}
        currentPlayerId="p-sofia"
        nextDrawerName="Diego"
        nextDrawerColorIndex={2}
        isFinalTurn={false}
        teamScores={isTeamPreview ? previewTeamSummaryScores : undefined}
        winnerTeamId={
          isTeamPreview && summaryReason === 'word_guessed' ? previewTeamId : undefined
        }
        winnerTeamPoints={isTeamPreview && summaryReason === 'word_guessed' ? 175 : undefined}
        teams={isTeamPreview ? previewTeamsMap : undefined}
        nextTeamDrawers={isTeamPreview ? previewNextTeamDrawers : undefined}
        currentTeamId={isTeamPreview ? previewTeamId : undefined}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else {
    const resultsStandings = tieMode ? PREVIEW_TIE_STANDINGS[tieMode] : PREVIEW_STANDINGS;
    content = (
      <ResultsScreen
        totalRounds={totalRounds}
        standings={resultsStandings}
        teamResults={isTeamPreview ? previewTeamResults : undefined}
        currentPlayerId="p-sofia"
        fastestGuesserLabel={tieMode === 'cero' ? 'Sin aciertos' : 'Sofía · 4 s'}
        fastestDrawingLabel={
          tieMode === 'cero' ? 'Sin dibujos adivinados' : 'Martina · jirafa · 8 s'
        }
        playAgainMode="restart"
        onPlayAgain={() => setStep('2')}
        onLeaveRoom={() => setStep('1')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  }

  return (
    <>
      {content}
      {isGamePreview && (
        <>
          <RoomMenuSheet
            open={gameOverlay === 'menu'}
            code="KPLM"
            onClose={() => setGameOverlay('none')}
            onOpenHelp={() => setGameOverlay('help')}
            onLeaveRoom={() => {
              setGameOverlay('none');
              setStep('1');
            }}
          />
          <HowToPlaySheet
            open={gameOverlay === 'help'}
            onClose={() => setGameOverlay('none')}
          />
        </>
      )}
      <ConnectionBanner visible={connectionLost} />
      <ExitConfirmDialog
        status={exitDialogStatus}
        context={exitContext}
        onStay={() => setExitDialogStatus('closed')}
        onConfirmExit={() => setExitDialogStatus('cannot-close')}
      />
    </>
  );
}

export default function App() {
  const [previewScreen] = useState<string | null>(() => getPreviewScreenFromUrl());
  const [initialRoomCode] = useState<string>(() => getInitialRoomCodeFromUrl());
  const sound = useSound();
  const room = useRoom();
  const { rejoinRoom } = room;

  // Keep the screen on while in a room (lobby and game)
  useWakeLock(room.isConnected && !previewScreen);

  // Reload with `?room=CODE` of the saved session: go back on our own, once
  const autoRejoinStartedRef = useRef(false);
  useEffect(() => {
    if (previewScreen || autoRejoinStartedRef.current) return;
    autoRejoinStartedRef.current = true;
    if (initialRoomCode && loadSession()?.code === initialRoomCode) {
      void rejoinRoom();
    }
  }, [previewScreen, initialRoomCode, rejoinRoom]);

  const expectedUrlRef = useRef<string>(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );
  const getExpectedUrl = useCallback(() => expectedUrlRef.current, []);

  // Global Back-button confirmation guard (disabled in ?preview=... mode, SPEC 15)
  const exitGuard = useExitGuard({
    enabled: !previewScreen,
    getExpectedUrl,
  });

  useEffect(() => {
    if (previewScreen) return;
    if (room.isConnected && room.code) {
      expectedUrlRef.current = updateRoomQueryParam(room.code);
    }
  }, [previewScreen, room.isConnected, room.code]);

  if (
    previewScreen &&
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(previewScreen)
  ) {
    return <PreviewRouter screen={previewScreen} sound={sound} />;
  }

  const handleLeaveRoom = async () => {
    await room.leaveRoom();
    expectedUrlRef.current = updateRoomQueryParam(null);
  };

  const exitContext: ExitDialogContext =
    !room.isConnected || !room.code
      ? 'home'
      : room.status === 'playing'
        ? 'game'
        : 'lobby';

  let content: ReactNode;

  if (!room.isConnected || !room.code) {
    content = (
      <HomeScreen
        initialRoomCode={initialRoomCode}
        isJoining={room.isJoining}
        isRejoining={room.isAutoRejoining}
        error={room.error}
        errorMessage={room.error ? ERROR_MESSAGES[room.error] : null}
        onCreateRoom={room.createRoom}
        onJoinRoom={room.joinRoom}
        onClearError={room.clearError}
        sound={sound}
      />
    );
  } else if (room.status === 'playing') {
    content = (
      <GameFlow
        key={room.gameStartConfig?.startedAt ?? 'active-game'}
        roomCode={room.code}
        players={room.players}
        currentPlayerId={room.currentPlayerId}
        isHost={room.isHost}
        turnDuration={room.turnDuration}
        gameStartConfig={room.gameStartConfig}
        isRejoining={room.isRejoining}
        rejoinMode={room.rejoinMode}
        onRejoinHandled={room.clearRejoining}
        onRetryRejoin={room.retryConnection}
        sendGameEvent={room.sendGameEvent}
        subscribeGameEvents={room.subscribeGameEvents}
        onRestartGame={room.startGame}
        onReturnToLobby={room.returnToLobby}
        onLeaveRoom={handleLeaveRoom}
        sound={sound}
      />
    );
  } else {
    content = (
      <LobbyScreen
        code={room.code}
        players={room.players}
        currentPlayerId={room.currentPlayerId}
        hostId={room.hostId}
        isHost={room.isHost}
        canStartGame={room.canStartGame}
        turnDuration={room.turnDuration}
        totalRounds={room.totalRounds}
        wordCategory={room.wordCategory}
        gameMode={room.gameMode}
        onChangeTurnDuration={room.setTurnDuration}
        onChangeTotalRounds={room.setTotalRounds}
        onChangeWordCategory={room.setWordCategory}
        onChangeGameMode={room.setGameMode}
        onStartGame={room.startGame}
        onLeaveRoom={handleLeaveRoom}
        sound={sound}
      />
    );
  }

  return (
    <>
      {content}
      <ConnectionBanner visible={room.isConnected && room.isConnectionLost} />
      <ExitConfirmDialog
        status={exitGuard.status}
        context={exitContext}
        onStay={exitGuard.stay}
        onConfirmExit={exitGuard.confirmExit}
      />
    </>
  );
}
