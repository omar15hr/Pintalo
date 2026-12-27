import { useEffect, type MutableRefObject } from 'react';
import type { RealtimeChannel } from '@supabase/realtime-js';
import { answerTabProbes } from '../../lib/session';
import type { PresencePayload, RoomState } from '../../types/room';
import { extractPresenceEntries } from './roomChannel';

interface UseRoomLifecycleParams {
  playerIdRef: MutableRefObject<string>;
  channelRef: MutableRefObject<RealtimeChannel | null>;
  myPresenceRef: MutableRefObject<PresencePayload | null>;
  stateRef: MutableRefObject<RoomState>;
  isOfflineRef: MutableRefObject<boolean>;
  rejoinRoomRef: MutableRefObject<() => Promise<boolean>>;
  retrackSelf: (channel: RealtimeChannel) => void;
  syncConnectionLost: () => void;
  cleanupChannel: () => Promise<void>;
}

/**
 * Manages browser lifecycle listeners for the active Realtime room:
 * duplicate-tab probes, immediate `pagehide` untrack, foreground/network
 * presence recovery, and unmount cleanup.
 */
export function useRoomLifecycle({
  playerIdRef,
  channelRef,
  myPresenceRef,
  stateRef,
  isOfflineRef,
  rejoinRoomRef,
  retrackSelf,
  syncConnectionLost,
  cleanupChannel,
}: UseRoomLifecycleParams): void {
  // Tell a duplicated tab that this id is taken
  useEffect(
    () =>
      answerTabProbes(
        () => playerIdRef.current,
        () => channelRef.current !== null,
      ),
    [playerIdRef, channelRef],
  );

  // Leaving or reloading the page: leave Presence now instead of when the server
  // notices the dead socket (~2 s), so the next host and a reload don't wait for it.
  useEffect(() => {
    const onPageHide = () => {
      void channelRef.current?.untrack();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, [channelRef]);

  // Back to the foreground or network changes: track connection loss and ensure presence.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      const channel = channelRef.current;
      if (!channel) {
        if (stateRef.current.isConnected && !isOfflineRef.current) {
          void rejoinRoomRef.current();
        }
        return;
      }
      if (!myPresenceRef.current) return;
      if (channel.state === 'closed') {
        if (!isOfflineRef.current) {
          void rejoinRoomRef.current();
        }
        return;
      }
      // While supabase-js is rejoining on its own, the SUBSCRIBED callback re-tracks us
      if (channel.state !== 'joined') return;
      const present = extractPresenceEntries(channel).some(
        (entry) => entry.id === playerIdRef.current,
      );
      if (!present) retrackSelf(channel);
    };
    const onOffline = () => {
      isOfflineRef.current = true;
      syncConnectionLost();
    };
    const onOnline = () => {
      isOfflineRef.current = false;
      syncConnectionLost();
      check();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [
    playerIdRef,
    channelRef,
    myPresenceRef,
    stateRef,
    isOfflineRef,
    rejoinRoomRef,
    retrackSelf,
    syncConnectionLost,
  ]);

  useEffect(() => {
    return () => {
      void cleanupChannel();
    };
  }, [cleanupChannel]);
}
