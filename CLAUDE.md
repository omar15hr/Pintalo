# CLAUDE.md

Guidance for AI coding agents working in this repository. Keep this file focused on **architecture, folder map, commands, and non-negotiable invariants**—do not paste per-spec implementation prose here (details live in `specs/` and the code).

## Project

**Pintalo** is a mobile-first, real-time multiplayer drawing-and-guessing party game (2–12 players) built with React 19, TypeScript, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Vitest, and Supabase Realtime. All UI copy is in Spanish. Deployed on Vercel as a static SPA (`vercel.json` rewrites all routes to `index.html`).

**No database or auth.** Rooms are ephemeral Supabase Realtime channels (`room:${CODE}`, 4 uppercase letters excluding `I`/`O`) using only Presence + Broadcast.

## Commands

Package manager is **pnpm**.

```powershell
pnpm install
pnpm dev         # vite --host (LAN-accessible for phone testing)
pnpm test        # vitest run — unit tests for pure domain & helper logic
pnpm test:watch  # vitest watch mode
pnpm build       # tsc -b && vite build — full type check + production bundle
pnpm preview
```

Supabase credentials go in `.env.local` (see `.env.example`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Without them `supabase` is `null` and the app shows a `MISSING_ENV` error.

## Project structure

```text
src/
├── App.tsx                       # Root router: Home → Lobby → GameFlow + global overlays (lazy-loads PreviewRouter)
├── index.css                     # Tailwind v4 @theme paint tokens & sticker utilities (see design/system.md)
├── types/room.ts                 # Wire protocol: PresencePayload, RoomBroadcastEvent, GameBroadcastEvent, RoomState
├── screens/                      # Full-page screens grouped by app stage
│   ├── home/HomeScreen.tsx
│   ├── lobby/LobbyScreen.tsx
│   └── game/                     # Rejoining, TeamIntro, SecretWord, WaitingForWord, DrawerCanvas, Guesser, TurnSummary, Results
├── components/                   # Reusable UI components grouped by role
│   ├── ui/                       # CountdownRing, TimeBar, RoomMenuButton, SoundToggleButton
│   ├── overlays/                 # ConnectionBanner, ExitConfirmDialog, HowToPlaySheet, RoomMenuSheet
│   └── game/                     # ChatFeed (owns GuessItem), RivalBoardPip, TurnAnnouncement
├── features/                     # Composed stateful flows
│   ├── game/                     # GameFlow + useGameEventListener, useGameTimers, useGameRejoin, useGameSoundEffects, gameFlowHelpers
│   └── preview/                  # PreviewRouter + previewData + previewParams (?preview=1..10)
├── hooks/                        # Global hooks + modular Realtime room layer
│   ├── room/                     # useRoom, roomChannel (Presence parsing + subscribe), useRoomLifecycle
│   └── useExitGuard.ts, useKeyboardOpen.ts, useScreenPaint.ts, useSound.ts, useWakeLock.ts
└── lib/                          # Pure domain logic & browser adapters (unit-tested in __tests__/)
    ├── constants.ts, canvas.ts, hints.ts, id.ts, music.ts, roomCode.ts, rounds.ts,
    ├── scoring.ts, session.ts, share.ts, sound.ts, standings.ts, supabase.ts,
    └── teams.ts, text.ts, timeColor.ts, wordSuggestions.ts
```

Place new files into the matching folder above. Extract pure rules into `src/lib/` (or feature helpers) with Vitest tests rather than growing screen components or orchestrators.

## UI preview mode (no Supabase needed)

Open `?preview=1`…`?preview=10` to inspect any screen locally via `src/features/preview/PreviewRouter.tsx`:
- `1` Home · `2` Lobby · `3` Secret word · `4` Drawer canvas · `5` Guesser · `6` Results · `7` Home + Help sheet · `8` Rejoining · `9` Turn summary · `10` Team intro.
- Useful flags: `&equipos=1`, `&equipo=azul|rosa`, `&invitado=1`, `&anuncio=acierto|rival|tiempo`, `&teclado=1`, `&empate=primero|triple|segundo|tercero|cero`, `&motivo=acierto|tiempo`, `&menu=1`, `&salir=1`, `&red=1`, `&estado=error`.

## Non-negotiable architectural invariants

### Realtime & distributed state
- **Host is derived, never stored:** present player with lowest `joinedAt` (tie → lowest `id`). On disconnect, the next oldest player inherits host duties automatically.
- **Host is clock authority & guess arbiter:** only the host emits `turn:end`, `turn:next`, `game:finish`, and answers `room:rejoin_request` / `game:state_request`. Duplicate emission is prevented via `turnEndedSentRef` / `turnAdvancedSentRef`.
- **`broadcast: { self: true }`:** senders receive their own broadcast events through the same listener path. Never apply optimistic local game state on top of broadcasting.
- **Authoritative scoreboard & draw counts:** clients always **replace** `scores`, `drawCounts`, and `teamScores` from `turn:end`, `turn:next`, `game:finish`, and `game:state`—never add deltas locally or mutate scores from `turn:guess`.
- **Refs inside listeners:** game and room listeners read fresh state from refs (`stateRef`, `scoresRef`, `drawCountsRef`, etc.) to avoid re-subscribing mid-game, and ignore out-of-phase or stale `turnIndex` events.

### Core game rules
- **First correct guess wins the turn (SPEC 02):** only one player wins per turn; later correct guesses are dropped. Never reintroduce an "everyone guessed" mechanic. Correct `turn:guess` events travel with `text: ''` so the word is never leaked before `turn:end`.
- **Scoring & hints:** turn duration is fixed at `DEFAULT_TURN_DURATION` (`90 s`) and suggestions/team words always use `DEFAULT_WORD_CATEGORY` (`'variado'`, 280 unique words, no repeats within a match). Host computes speed scores (`100–220` guesser, `80–180` drawer) via `src/lib/scoring.ts`. Classic mode awards `10 pts` near-miss consolation (`nearMissIds`, never visible to others); team mode has no near-miss points.
- **Lobby settings:** only `totalRounds` (`1 | 2 | 3`) and `gameMode` (`'classic' | 'teams'`) exist in room memory (no `localStorage`). `'teams'` requires player count ≥ 4 (odd counts allowed, splitting into teams differing by at most 1) and auto-reverts to `'classic'` in the lobby if counts drop below 4.
- **Team mode & rival PiP (SPEC 26/27):** parallel 2-team turns (`blue` / `pink`) share the same automatic secret word (`TeamIntroScreen` → `drawing`). `draw:*`, `turn:sync`, `turn:sync_request`, and `turn:guess` carry `teamId`. Own strokes/chat stay team-isolated; opposing team strokes feed `rivalLiveStrokes` (`RivalBoardPip`) without ever altering phase, clock, word, or own strokes.
- **Turn progression & disconnects:** `drawer_left` does not consume a draw; `word_guessed`, `time_up`, and `word_timeout` do. `word_guessed` and `time_up` freeze the canvas in `reveal` (`GUESS_REVEAL_MS`) before `turn-end`.

### Reconnection, audio & browser constraints
- **Session & socket drops (SPEC 05/14/17):** active room session lives in `sessionStorage` (`pintalo:session:v1`) with `BroadcastChannel` duplicate-tab probing. `leaveRoom()` clears session **and rotates `playerId`**. On `pagehide`, untrack immediately. On supabase-js automatic reconnect (second `SUBSCRIBED`), re-track Presence with a **new `joinedAt`** so returning players never steal host. Team mode rejects new mid-game joiners with `GAME_ALREADY_STARTED`.
- **Web Audio (SPEC 24/28):** zero external audio assets or libraries. `src/lib/sound.ts` + `src/lib/music.ts` share one singleton `AudioContext` unlocked strictly on user gestures, controlled by a single master mute (`pintalo:sound:v1`), pausing in background and ducking music on the 5 main alerts.
- **Design system:** read `design/system.md` before UI changes. Use paint tokens (`useScreenPaint`), keep white paper strictly for cards/canvas, and use `ink` (never `muted`) on colored paint backgrounds. Respect mobile `360 px` / `390 px` viewports and open-keyboard layout (`?preview=5&teclado=1`).
- **LAN HTTP safety:** always use `createId()` from `src/lib/id.ts`, never `crypto.randomUUID()` directly (unavailable over plain HTTP on LAN IPs).

## Spec-driven workflow

- Skills live in `.agents/skills/`: `spec-idea` (structure raw ideas) → `spec` (write `specs/NN-slug.md` in Spanish) → `spec-impl` (implement approved specs on `spec-NN-slug`).
- Workflow settings live in `specs/.spec-config.yml` (`AutoCreateBranch`, `AutoCommitSteps`, `PauseMode`).
- Every spec implementation must pass `pnpm test` and `pnpm build`, add/update Vitest tests for pure logic changes, verify affected `?preview=` views for UI changes, and only mark `- [x]` on genuinely verified acceptance criteria.
