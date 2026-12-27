export type RoomStatus = 'lobby' | 'playing';
export type GameMode = 'classic' | 'teams';
export type TeamId = 'blue' | 'pink';
export type TeamAssignments = Record<string, TeamId>;
export type TeamDrawers = Record<TeamId, string>;
export type TeamScores = Record<TeamId, number>;
export type TurnDuration = 60 | 75 | 90;
export type TotalRounds = 1 | 2 | 3;
export type WordCategory =
  | 'variado'
  | 'divertidas'
  | 'animales'
  | 'comida'
  | 'objetos'
  | 'personajes';

export interface Player {
  id: string;
  nickname: string;
  joinedAt: number;
}

export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus;
  turnDuration?: TurnDuration;
  totalRounds?: TotalRounds;
  wordCategory?: WordCategory;
  gameMode?: GameMode;
}

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  color: string;
  sizeRatio: number;
  points: NormalizedPoint[];
}

export type TurnEndReason =
  | 'word_guessed'
  | 'time_up'
  | 'word_timeout'
  | 'drawer_left';

/** Marcador completo: playerId → puntos. Incluye a jugadores que ya salieron. */
export type ScoreBoard = Record<string, number>;

/** Turnos de dibujo completados por cada jugador (0..totalRounds). */
export type DrawCounts = Record<string, number>;

export interface TurnWinner {
  playerId: string;
  playerName: string;
  /** Puntos del acertante, calculados por el anfitrión con su reloj del turno. */
  points: number;
  /** Puntos del dibujante, calculados por el anfitrión según la rapidez del acierto. */
  drawerPoints: number;
  /** Segundos transcurridos desde el inicio del dibujo según el reloj del anfitrión. */
  elapsedSeconds: number;
  /** Presente solo en `gameMode === 'teams'`. */
  teamId?: TeamId;
}

export interface GameStartConfig {
  turnOrder: string[];
  totalRounds: number;
  startedAt: number;
  wordCategory?: WordCategory;
  gameMode?: GameMode;
  /** Asignación autoritativa playerId -> equipo en modo equipos. */
  teams?: TeamAssignments;
  /** Palabra automática del turno 0 en modo equipos. */
  initialWord?: string;
}

/** Origen de la sincronización al entrar a una partida en curso. */
export type RejoinMode = 'rejoin' | 'join';

export type RoomBroadcastEvent =
  | {
      type: 'game:start';
      startedBy: string;
      startedAt: number;
      turnDuration?: TurnDuration;
      turnOrder?: string[];
      totalRounds?: number;
      wordCategory?: WordCategory;
      gameMode?: GameMode;
      teams?: TeamAssignments;
      initialWord?: string;
    }
  | { type: 'game:return_to_lobby'; triggeredBy: string }
  | {
      type: 'room:settings';
      turnDuration: TurnDuration;
      totalRounds?: TotalRounds;
      wordCategory?: WordCategory;
      gameMode?: GameMode;
      updatedBy: string;
    }
  /** A player asks the host to enter a game in progress (rejoining or late join). */
  | { type: 'room:rejoin_request'; playerId: string }
  | {
      type: 'room:rejoin_accept';
      targetId: string;
      turnDuration: TurnDuration;
      gameStartConfig: GameStartConfig;
    }
  | {
      type: 'room:rejoin_reject';
      targetId: string;
      reason?: 'ROOM_FULL' | 'GAME_ALREADY_STARTED';
    };

/** Phases of a game as the host reports them in `game:state`. */
export type GameStatePhase =
  | 'team-intro'
  | 'choosing'
  | 'drawing'
  | 'reveal'
  | 'turn-end'
  | 'results';

export type GameBroadcastEvent =
  | { type: 'turn:word_selected'; turnIndex: number; drawerId: string; word: string }
  /** Sent by the drawer when its choose-word timer expires; only the host ends the turn. */
  | { type: 'turn:word_timeout'; turnIndex: number; drawerId: string }
  | {
      type: 'turn:guess';
      turnIndex: number;
      guessId: string;
      playerId: string;
      playerName: string;
      text: string;
      isCorrect: boolean;
      teamId?: TeamId;
    }
  | {
      type: 'turn:end';
      turnIndex: number;
      reason: TurnEndReason;
      secretWord: string | null;
      /** Present only when `reason === 'word_guessed'`. */
      winner?: TurnWinner;
      /** Host's full scoreboard after applying this turn. */
      scores: ScoreBoard;
      /** Host's authoritative draw counts after applying this turn. */
      drawCounts: DrawCounts;
      /** Who came close without winning; only with `word_guessed` or `time_up`. */
      nearMissIds?: string[];
      /** Host's authoritative team scores in `gameMode === 'teams'`. */
      teamScores?: TeamScores;
    }
  | {
      type: 'turn:next';
      turnIndex: number;
      round: number;
      drawerId: string;
      scores: ScoreBoard;
      drawCounts: DrawCounts;
      teamDrawers?: TeamDrawers;
      secretWord?: string;
      teamScores?: TeamScores;
    }
  | {
      type: 'game:finish';
      turnIndex: number;
      scores: ScoreBoard;
      drawCounts: DrawCounts;
      teamScores?: TeamScores;
    }
  | {
      /**
       * Periodic heartbeat sent by the drawer during the drawing phase so that
       * players who missed events (background tab, phone screen locked, socket
       * reconnect...) can catch up. `strokes` is only included when answering
       * a `turn:sync_request` (full canvas snapshot).
       */
      type: 'turn:sync';
      turnIndex: number;
      round: number;
      senderId: string;
      drawerId: string;
      word: string;
      secondsLeft: number;
      strokeCount: number;
      targetId?: string;
      strokes?: DrawStroke[];
      teamId?: TeamId;
    }
  | { type: 'turn:sync_request'; turnIndex: number; requesterId: string; teamId?: TeamId }
  /** Sent by a player coming back to the game; only the host answers. */
  | { type: 'game:state_request'; requesterId: string }
  | {
      /** Host's answer to `game:state_request`, targeted at the returning player. */
      type: 'game:state';
      targetId: string;
      turnIndex: number;
      round: number;
      drawerId: string;
      phase: GameStatePhase;
      secretWord: string;
      /** Segundos restantes del reloj de dibujo en el anfitrión (presente en `drawing` o `team-intro`). */
      secondsLeft?: number;
      scores: ScoreBoard;
      drawCounts: DrawCounts;
      fastestGuess: { playerName: string; seconds: number } | null;
      fastestDrawing: { drawerName: string; word: string; seconds: number } | null;
      /** Claves normalizadas (`toWordKey`) de palabras ya jugadas en esta partida. */
      usedWords?: string[];
      teamDrawers?: TeamDrawers;
      teamScores?: TeamScores;
    }
  | {
      type: 'draw:stroke_start';
      turnIndex: number;
      senderId: string;
      strokeId: string;
      color: string;
      sizeRatio: number;
      point: NormalizedPoint;
      teamId?: TeamId;
    }
  | {
      type: 'draw:stroke_points';
      turnIndex: number;
      senderId: string;
      strokeId: string;
      points: NormalizedPoint[];
      teamId?: TeamId;
    }
  | {
      type: 'draw:stroke_end';
      turnIndex: number;
      senderId: string;
      strokeId: string;
      teamId?: TeamId;
    }
  | { type: 'draw:undo'; turnIndex: number; senderId: string; teamId?: TeamId }
  | { type: 'draw:clear'; turnIndex: number; senderId: string; teamId?: TeamId };

export type RoomErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'MISSING_ENV'
  | 'CONNECTION_ERROR'
  | 'REJOIN_FAILED';

export interface RoomState {
  code: string | null;
  status: RoomStatus;
  turnDuration: TurnDuration;
  totalRounds: TotalRounds;
  wordCategory: WordCategory;
  gameMode: GameMode;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isConnected: boolean;
  isJoining: boolean;
  error: RoomErrorCode | null;
  gameStartConfig: GameStartConfig | null;
  /** True after coming back to or joining a game in progress: GameFlow asks the host for `game:state`. */
  isRejoining: boolean;
  /** Solo true mientras corre la reconexión automática al recargar (`rejoinRoom`). */
  isAutoRejoining: boolean;
  /** Distingue "Volviendo a la partida…" ('rejoin') de "Entrando a la partida…" ('join'). */
  rejoinMode: RejoinMode;
  /** True mientras estamos conectados a una sala pero sin red o con el canal caído/reconectando. */
  isConnectionLost: boolean;
}
