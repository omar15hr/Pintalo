# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Pintalo is a mobile-first, real-time multiplayer drawing-and-guessing party game (3–12 players) built with React 19, TypeScript, Vite 6, Tailwind CSS v4 (via `@tailwindcss/vite`, no config file) and Supabase Realtime. All UI text is in Spanish. Deployed on Vercel as a static SPA (`vercel.json` rewrites everything to `index.html`).

## Commands

Package manager is **pnpm**.

```powershell
pnpm install
pnpm dev        # vite --host (exposed on the LAN for phone testing)
pnpm build      # tsc -b && vite build — this is the only type check
pnpm preview
```

There is no test runner and no linter configured. Use `pnpm build` to verify type correctness.

Supabase credentials go in `.env.local` (copy `.env.example`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Without them `supabase` is `null` and the app surfaces a `MISSING_ENV` error.

### UI preview mode

`?preview=1`…`?preview=6` renders each screen with mock data via `PreviewRouter` in `src/App.tsx` (Home, Lobby, Secret word, Drawer canvas, Guesser, Results), no Supabase needed. Reference mockups for these screens live in `references/` (gitignored).

## Architecture

**No database.** Rooms are ephemeral and exist only as a Supabase Realtime channel `room:${CODE}` (4 uppercase letters, alphabet excludes `I`/`O`). There are no tables, migrations or auth. Everything is Presence + Broadcast.

### Layers

- `src/hooks/useRoom.ts` — owns the single `RealtimeChannel`. Handles create/join (subscribe, wait for presence sync, validate not-found/full/already-started), leave, host election, lobby settings and game start. Exposes `sendGameEvent` / `subscribeGameEvents` as a thin pub/sub so game components never touch the channel directly.
- `src/App.tsx` — top-level router by room state: `HomeScreen` → `LobbyScreen` → `GameFlow` (when `status === 'playing'`). `GameFlow` is keyed by `gameStartConfig.startedAt` so each new game remounts with fresh state. Syncs `?room=CODE` into the URL for shareable links.
- `src/components/GameFlow.tsx` — the game state machine (`choosing` → `drawing` → `turn-end` → … → `results`), scoring, turn schedule, stroke sync. Renders the per-phase screens (`SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `ResultsScreen`), which are mostly presentational.
- `src/types/room.ts` — the wire protocol. `RoomBroadcastEvent` (sent on broadcast event `room_event`: lobby/start/return-to-lobby/settings) and `GameBroadcastEvent` (sent on `game_event`: turn and `draw:*` events). Adding an event means extending these unions.
- `src/lib/text.ts` — guess matching: case/accent/punctuation/space-insensitive equality, plus Levenshtein "close guess" detection.
- `src/lib/constants.ts` — player limits, timings, palette, brush sizes, localStorage key (`pintalo:nickname:v1`).

### Key distributed-state rules

- **Host is derived, not stored**: the present player with the smallest `joinedAt` (tie → smallest `id`). If the host leaves, the next oldest takes over automatically. Only the host mutates room status (via its Presence payload, so late joiners see `roomStatus: 'playing'` and are rejected) and broadcasts lobby events.
- **Host is the game clock authority**: in `GameFlow` the host alone emits `turn:end` (time up, all guessed, word timeout, drawer left), `turn:next` and `game:finish`. `turnEndedSentRef` / `turnAdvancedSentRef` guard against duplicate emission.
- **Every client computes state from broadcasts**: the channel uses `broadcast: { self: true }`, so the sender also receives its own events and handles them through the same listener path — don't apply local state optimistically in addition to sending. Guessers compute their own correctness and points and broadcast `turn:guess`; all clients apply score updates, deduplicated by `guessId`.
- **Turn order** is shuffled by the host and sent in `game:start` (`turnOrder`, `totalRounds`); turns whose drawer has left are skipped.
- **Drawing sync**: strokes are streamed as `draw:stroke_start` / `stroke_points` / `stroke_end` / `undo` / `clear` with coordinates normalized to 0–1 and brush size as a ratio. The drawer keeps an authoritative stroke list and sends a `turn:sync` heartbeat every 2.5s; clients that detect a gap (missed events, backgrounded tab, reconnect) send a throttled `turn:sync_request` and receive a full stroke snapshot targeted at them.
- All event handlers read current state via `stateRef` to avoid re-subscribing, and ignore events whose `turnIndex`/phase don't match.
- Use `createId()` from `src/lib/id.ts`, not `crypto.randomUUID()` directly — the latter is unavailable over plain HTTP when testing on phones via LAN IP.

## Spec-driven workflow

Features are designed as specs in `specs/NN-slug.md` (written in Spanish, with a `**Estado:**` status line) using the `/spec` skill, then implemented with `/spec-impl` (in `.agents/skills/`), which only proceeds on approved specs, creates a `spec-NN-slug` branch, and per `specs/.spec-config.yml` does not auto-commit steps. New specs should match the language and structure of existing ones.
