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

export type RoomBroadcastEvent =
  | { type: 'game:start'; startedBy: string; startedAt: number; turnDuration?: TurnDuration }
  | { type: 'game:return_to_lobby'; triggeredBy: string }
  | { type: 'room:settings'; turnDuration: TurnDuration; updatedBy: string };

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
}
