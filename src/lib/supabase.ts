import { RealtimeClient } from '@supabase/realtime-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

/**
 * Converts a Supabase project HTTP(S) URL into its Realtime WebSocket endpoint
 * (`ws(s)://<host>/realtime/v1`), matching `@supabase/supabase-js`.
 */
export function buildRealtimeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const base = new URL(trimmed.endsWith('/') ? trimmed : `${trimmed}/`);
    const realtime = new URL('realtime/v1', base);
    realtime.protocol = realtime.protocol.replace(/^http/i, 'ws');
    return realtime.href;
  } catch {
    return null;
  }
}

const realtimeUrl = supabaseUrl ? buildRealtimeUrl(supabaseUrl) : null;

export const isSupabaseConfigured = Boolean(realtimeUrl && supabaseAnonKey);

export const supabase: RealtimeClient | null = isSupabaseConfigured
  ? new RealtimeClient(realtimeUrl!, {
      params: {
        apikey: supabaseAnonKey!,
        eventsPerSecond: 30,
      },
      accessToken: async () => supabaseAnonKey!,
    })
  : null;
