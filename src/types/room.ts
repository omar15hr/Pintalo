export type RoomStatus = 'lobby' | 'playing';
export type TurnDuration = 60 | 75 | 90;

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

export interface TurnWinner {
  playerId: string;
  playerName: string;
  /** Computed by the guesser's own client, from its remaining time. */
  points: number;
  /** Seconds elapsed since the drawing phase started. */
  elapsedSeconds: number;
}

export interface GameStartConfig {
  turnOrder: string[];
  totalRounds: number;
  startedAt: number;
}

export type RoomBroadcastEvent =
  | {
      type: 'game:start';
      startedBy: string;
      startedAt: number;
      turnDuration?: TurnDuration;
      turnOrder?: string[];
      totalRounds?: number;
    }
  | { type: 'game:return_to_lobby'; triggeredBy: string }
  | { type: 'room:settings'; turnDuration: TurnDuration; updatedBy: string };

export type GameBroadcastEvent =
  | { type: 'turn:word_selected'; turnIndex: number; drawerId: string; word: string }
  | {
      type: 'turn:guess';
      turnIndex: number;
      guessId: string;
      playerId: string;
      playerName: string;
      text: string;
      isCorrect: boolean;
      points: number;
      elapsedSeconds: number;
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
    }
  | { type: 'turn:next'; turnIndex: number; round: number; drawerId: string; scores: ScoreBoard }
  | { type: 'game:finish'; turnIndex: number; scores: ScoreBoard }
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
    }
  | { type: 'turn:sync_request'; turnIndex: number; requesterId: string }
  | {
      type: 'draw:stroke_start';
      turnIndex: number;
      senderId: string;
      strokeId: string;
      color: string;
      sizeRatio: number;
      point: NormalizedPoint;
    }
  | {
      type: 'draw:stroke_points';
      turnIndex: number;
      senderId: string;
      strokeId: string;
      points: NormalizedPoint[];
    }
  | { type: 'draw:stroke_end'; turnIndex: number; senderId: string; strokeId: string }
  | { type: 'draw:undo'; turnIndex: number; senderId: string }
  | { type: 'draw:clear'; turnIndex: number; senderId: string };

export type RoomErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'MISSING_ENV'
  | 'CONNECTION_ERROR';

export interface RoomState {
  code: string | null;
  status: RoomStatus;
  turnDuration: TurnDuration;
  players: Player[];
  currentPlayerId: string;
  hostId: string | null;
  isConnected: boolean;
  isJoining: boolean;
  error: RoomErrorCode | null;
  gameStartConfig: GameStartConfig | null;
}
