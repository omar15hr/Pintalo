import { describe, expect, it } from 'vitest';
import { buildRealtimeUrl } from '../supabase';

describe('buildRealtimeUrl', () => {
  it('converts https Supabase project URLs to wss realtime endpoints', () => {
    expect(buildRealtimeUrl('https://demo.supabase.co')).toBe('wss://demo.supabase.co/realtime/v1');
    expect(buildRealtimeUrl('https://demo.supabase.co/')).toBe(
      'wss://demo.supabase.co/realtime/v1',
    );
    expect(buildRealtimeUrl('  https://demo.supabase.co/custom/  ')).toBe(
      'wss://demo.supabase.co/custom/realtime/v1',
    );
  });

  it('converts local http URLs to ws realtime endpoints', () => {
    expect(buildRealtimeUrl('http://localhost:54321')).toBe('ws://localhost:54321/realtime/v1');
    expect(buildRealtimeUrl('http://127.0.0.1:54321/')).toBe('ws://127.0.0.1:54321/realtime/v1');
  });

  it('returns null for missing or invalid non-http URLs', () => {
    expect(buildRealtimeUrl('')).toBeNull();
    expect(buildRealtimeUrl('   ')).toBeNull();
    expect(buildRealtimeUrl('demo.supabase.co')).toBeNull();
    expect(buildRealtimeUrl('ftp://demo.supabase.co')).toBeNull();
    expect(buildRealtimeUrl('https://')).toBeNull();
  });
});
