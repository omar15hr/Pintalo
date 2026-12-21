import { SESSION_STORAGE_KEY } from './constants';

export interface StoredSession {
  code: string;
  playerId: string;
  nickname: string;
}

/** Session of the room this tab is in. `sessionStorage`: survives a reload, one per tab. */
export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as StoredSession).code === 'string' &&
      typeof (parsed as StoredSession).playerId === 'string' &&
      typeof (parsed as StoredSession).nickname === 'string'
    ) {
      const { code, playerId, nickname } = parsed as StoredSession;
      return { code, playerId, nickname };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors in private browsing mode
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private browsing mode
  }
}

const TABS_CHANNEL = 'pintalo:tabs:v1';

type TabMessage =
  | { type: 'probe'; probeId: string; playerId: string }
  | { type: 'owned'; probeId: string };

/**
 * Answers other tabs asking whether this tab is using `getPlayerId()`.
 * Only answers while `isActive()` (connected to a room). Returns a cleanup function.
 */
export function answerTabProbes(getPlayerId: () => string, isActive: () => boolean): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(TABS_CHANNEL);
  channel.onmessage = (event: MessageEvent<TabMessage>) => {
    const message = event.data;
    if (message?.type !== 'probe') return;
    if (message.playerId === getPlayerId() && isActive()) {
      channel.postMessage({ type: 'owned', probeId: message.probeId } satisfies TabMessage);
    }
  };
  return () => channel.close();
}

/**
 * Whether another open tab of this browser is in a room with `playerId`
 * ("Duplicate tab" copies `sessionStorage`). A reloaded tab gets no answer: its old page is gone.
 */
export function isPlayerIdUsedByAnotherTab(playerId: string, timeoutMs: number): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    const channel = new BroadcastChannel(TABS_CHANNEL);
    const probeId = `${Date.now()}-${Math.random()}`;
    const finish = (used: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(used);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    channel.onmessage = (event: MessageEvent<TabMessage>) => {
      if (event.data?.type === 'owned' && event.data.probeId === probeId) finish(true);
    };
    channel.postMessage({ type: 'probe', probeId, playerId } satisfies TabMessage);
  });
}
