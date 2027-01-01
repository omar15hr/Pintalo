import type { SoundControls } from '../../hooks/useSound';
import type {
  GameBroadcastEvent,
  GameStartConfig,
  Player,
  RejoinMode,
  TeamDrawers,
  TeamId,
} from '../../types/room';

/** `rejoining`: local wait after coming back to the game, until the host's state arrives. */
export type GamePhase =
  | 'rejoining'
  | 'team-intro'
  | 'choosing'
  | 'drawing'
  | 'reveal'
  | 'turn-end'
  | 'results';

export type GameOverlay = 'none' | 'menu' | 'help';

export interface PlayerMeta {
  nickname: string;
  colorIndex: number;
}

export interface FastestGuessRecord {
  playerName: string;
  seconds: number;
}

export interface FastestDrawingRecord {
  drawerName: string;
  word: string;
  seconds: number;
}

export interface PendingWinningGuess {
  turnIndex: number;
  playerId: string;
  playerName: string;
  teamId?: TeamId;
}

export interface GameStateSnapshot {
  phase: GamePhase;
  turnIndex: number;
  round: number;
  drawerId: string;
  teamDrawers: TeamDrawers | null;
  secretWord: string;
  drawingSecondsLeft: number;
  teamIntroSecondsLeft: number;
}

export interface GameFlowProps {
  roomCode: string;
  players: Player[];
  currentPlayerId: string;
  isHost: boolean;
  gameStartConfig: GameStartConfig | null;
  /** Entering or coming back to this game: ask the host for `game:state`. */
  isRejoining: boolean;
  /** Monotonic counter bumped on in-place socket reconnects for silent background `game:state` resync. */
  resyncNonce?: number;
  rejoinMode: RejoinMode;
  onRejoinHandled: () => void;
  onRetryRejoin?: () => void | Promise<void>;
  sendGameEvent: (event: GameBroadcastEvent) => void;
  subscribeGameEvents: (listener: (event: GameBroadcastEvent) => void) => () => void;
  /** Starts a new game right from the podium (SPEC 11). */
  onRestartGame: () => Promise<void>;
  onReturnToLobby: () => Promise<void>;
  onLeaveRoom: () => Promise<void>;
  sound?: SoundControls;
}

/** How often the drawer broadcasts a `turn:sync` heartbeat while drawing. */
export const SYNC_INTERVAL_MS = 2500;
/** Minimum delay between two `turn:sync_request` sent by the same client. */
export const SYNC_REQUEST_THROTTLE_MS = 2000;
