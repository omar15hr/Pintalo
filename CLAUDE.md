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

`?preview=1`…`?preview=7` renders each screen with mock data via `PreviewRouter` in `src/App.tsx` (Home, Lobby, Secret word, Drawer canvas, Guesser, Results, Help sheet — Home with the "Cómo se juega" sheet open), no Supabase needed. Reference mockups for these screens live in `references/` (gitignored).

## Architecture

**No database.** Rooms are ephemeral and exist only as a Supabase Realtime channel `room:${CODE}` (4 uppercase letters, alphabet excludes `I`/`O`). There are no tables, migrations or auth. Everything is Presence + Broadcast.

### Layers

- `src/hooks/useRoom.ts` — owns the single `RealtimeChannel`. Handles create/join (subscribe, wait for presence sync, validate not-found/full/already-started), leave, host election, lobby settings and game start. Exposes `sendGameEvent` / `subscribeGameEvents` as a thin pub/sub so game components never touch the channel directly.
- `src/App.tsx` — top-level router by room state: `HomeScreen` → `LobbyScreen` → `GameFlow` (when `status === 'playing'`). `GameFlow` is keyed by `gameStartConfig.startedAt` so each new game remounts with fresh state. Syncs `?room=CODE` into the URL for shareable links.
- `src/components/GameFlow.tsx` — the game state machine (`choosing` → `drawing` → [`reveal`] → `turn-end` → … → `results`), scoring, turn schedule, stroke sync. Renders the per-phase screens (`SecretWordScreen`, `WaitingForWordScreen`, `DrawerCanvasScreen`, `GuesserScreen`, `TurnSummaryScreen`, `ResultsScreen`), which are mostly presentational. `reveal` only follows a `word_guessed` or `time_up` turn end (SPEC 07); `word_timeout` and `drawer_left` go straight from `choosing`/`drawing` to `turn-end`. In `reveal` the drawing screens stay mounted (same `key`) with `locked` set.
- `src/types/room.ts` — the wire protocol. `RoomBroadcastEvent` (sent on broadcast event `room_event`: lobby/start/return-to-lobby/settings) and `GameBroadcastEvent` (sent on `game_event`: turn and `draw:*` events). Adding an event means extending these unions.
- `src/lib/rounds.ts` — round and turn scheduling (`DRAWS_PER_PLAYER = 3`). Tracks per-player completed draw counts (`DrawCounts`), balances turns so every active player draws 3 times before the game finishes, avoids consecutive draws by the same player, varies round order deterministically, and preserves a player's remaining draws if they briefly disconnect and rejoin (`drawer_left` does not consume a draw; `word_guessed`, `time_up`, and `word_timeout` do).
- `src/lib/text.ts` — guess matching: case/accent/punctuation/space-insensitive equality, plus Levenshtein "close guess" detection.
- `src/lib/constants.ts` — player limits, timings (`CHOOSE_WORD_SECONDS`, `TURN_SUMMARY_SECONDS`, `GUESS_REVEAL_MS`), palette, brush sizes, localStorage key (`pintalo:nickname:v1`).
- `src/index.css` + `src/hooks/useScreenPaint.ts` — color system (details in `design/system.md`). Each screen calls `useScreenPaint` to flood the page with the paint of its moment: `sky` room, `pink` you draw, `grape` you guess, `mint` guessed, `sun` time is up. White is only for paper (cards, canvas); `sun` is what you tap or have selected; `tomato` only errors and the last seconds; `tangerine` is "¡casi!". Text on a paint is always `ink`, not `muted`. Use the tokens, not hex values.

### Game rule: first correct guess wins the turn

Only one player can guess the word per turn (SPEC 02). The first correct guess **the host receives** ends the turn for everyone; later correct guesses are dropped silently. The winner earns speed points (`max(80, round(100 + secondsLeft/turnDuration × 120))`, computed by the guesser's client) and the drawer earns a flat `+50`. There is no "everyone guessed" mechanic: don't reintroduce per-turn lists of guessers (the old `all_guessed` / `guessedPlayerIds` were removed on purpose).

Near-miss prize (SPEC 09): a player who sent at least one close attempt (`isCloseGuess`) and didn't win gets `NEAR_MISS_POINTS` (10), at most once per turn, only when the turn ends by `word_guessed` or `time_up`. Every client tracks `nearMissIdsRef` from the incorrect `turn:guess` events, but only the host applies the prize: it sends `nearMissIds` (without winner and drawer) in `turn:end`, already included in `scores`. It's a list of close attempts, not of correct guessers, and it doesn't bring back "everyone guessed". Others never see that someone else's attempt was close.

Turn flow after a correct guess: `turn:end { reason: 'word_guessed', winner }` → every client applies the points and enters `reveal` (clock frozen, guess input and canvas/tools locked, chat shows `{nombre} adivinó: PALABRA` or `¡Adivinaste! PALABRA`) → after `GUESS_REVEAL_MS` each client moves to `turn-end` on a local timer → the host sends `turn:next` / `game:finish` after `TURN_SUMMARY_SECONDS`. `ResultsScreen` shows "Adivinó más rápido" and "Dibujo más rápido", both from the winner's `elapsedSeconds`.

Turn flow when time runs out (SPEC 07): `turn:end { reason: 'time_up' }` → every client enters the same `reveal` (clock set to 0 and frozen, input locked with the placeholder `¡Se acabó el tiempo!`, canvas/tools locked, chat shows a yellow `timeout` item `Se acabó el tiempo · era PALABRA`, id `timeout-${turnIndex}`) → `turn-end` after `GUESS_REVEAL_MS`, as above.

### Key distributed-state rules

- **Host is derived, not stored**: the present player with the smallest `joinedAt` (tie → smallest `id`). If the host leaves, the next oldest takes over automatically. Only the host mutates room status (via its Presence payload, so late joiners see `roomStatus: 'playing'` and are rejected) and broadcasts lobby events.
- **Host is the game clock authority and the guess arbiter**: in `GameFlow` the host alone emits `turn:end` (`word_guessed`, `time_up`, `word_timeout`, `drawer_left`), `turn:next` and `game:finish`. When a drawer's choose-word clock expires, it sends `turn:word_timeout` and the host emits `turn:end`. `turnEndedSentRef` / `turnAdvancedSentRef` guard against duplicate emission; `turnEndedSentRef` is also what makes the first correct guess the only winner. If the host leaves, the next host takes over these duties.
- **Every client computes state from broadcasts**: the channel uses `broadcast: { self: true }`, so the sender also receives its own events and handles them through the same listener path — don't apply local state optimistically in addition to sending. The only local transition is `reveal` → `turn-end`, a relative wait each client runs on its own timer.
- **The host's scoreboard is authoritative (SPEC 04)**: guessers compute their own correctness and points and broadcast `turn:guess` (a correct guess travels with `text: ''`, so the word is never leaked before the turn ends). Incorrect guesses are shown in everyone's chat, deduplicated by `guessId`. Correct guesses are consumed only by the host, which turns the first one into `turn:end` with `winner`; non-hosts ignore them. When emitting `turn:end` the host computes the full scoreboard with `applyTurnPoints` (its `scoresRef` + winner's points + drawer bonus + near-miss prizes) and sends it as `scores`; `turn:next` and `game:finish` also carry the host's full `scores`. Clients **replace** their scoreboard with `event.scores` on all three events — never add deltas, never update scores from `turn:guess`. A client that misses a `turn:end` is corrected by the next `turn:next` / `game:finish`. `turnEarnedPoints`, `fastestGuess`, `fastestDrawing` and the chat notice are still derived from `winner` and are not reconciled.
- **Turn order & 3 draws per player**: the host shuffles `turnOrder` and sends `game:start` (`turnOrder`, `totalRounds: DRAWS_PER_PLAYER`). Rather than stepping blindly through a static array, `GameFlow` tracks authoritative `drawCounts` (synced in `turn:end`, `turn:next`, `game:finish`, and `game:state`, like `scores`) and uses `selectNextTurn` (`src/lib/rounds.ts`) so every active player draws 3 times (varying order per round and avoiding consecutive draws). `drawer_left` does not consume a draw, so rejoining players still get all 3 draws; the game finishes (`game:finish`) once all active players reach 3 draws (or fewer than 2 active players remain).
- **Drawing sync**: strokes are streamed as `draw:stroke_start` / `stroke_points` / `stroke_end` / `undo` / `clear` with coordinates normalized to 0–1 and brush size as a ratio. The drawer keeps an authoritative stroke list and sends a `turn:sync` heartbeat every 2.5s; clients that detect a gap (missed events, backgrounded tab, reconnect) send a throttled `turn:sync_request` and receive a full stroke snapshot targeted at them.
- All event handlers read current state via `stateRef` to avoid re-subscribing, and ignore events whose `turnIndex`/phase don't match. `turn:guess` is only accepted in `drawing`; `turn:sync` and `draw:*` events for a turn that is already in `reveal`/`turn-end`/`results` are ignored (and must not trigger a sync request).
- **Coming back to a game (SPEC 05)**: on create/join, `useRoom` saves `{ code, playerId, nickname }` in `sessionStorage` (`pintalo:session:v1`, via `src/lib/session.ts`; per tab, survives a reload) and reuses that `playerId` on load; "Salir de la sala" clears it. On load, if `?room=CODE` matches the saved session, `App` calls `rejoinRoom()` once (HomeScreen shows "Volviendo a la partida…"). `rejoinRoom` subscribes **without** `track`; if its own id is already in Presence it asks the other tabs over `BroadcastChannel` (`pintalo:tabs:v1`) whether one of them is using that id: a live answer means a duplicated tab (new id, session cleared, plain `joinRoom`), silence means it is just this tab's own presence from before the reload; if the room is in `lobby` it is a plain `joinRoom`; if it is `playing` it sends `room:rejoin_request` and waits `REJOIN_TIMEOUT_MS` for the host. The host answers `room:rejoin_accept` (`gameStartConfig`, `turnDuration`) only if the id is in the current `turnOrder`, otherwise `room:rejoin_reject` (→ `GAME_ALREADY_STARTED`); in the lobby it does not answer. No answer → `REJOIN_FAILED` and the session is cleared. On accept the client tracks with a **new** `joinedAt` (so it never takes the host role back) and `roomStatus: 'playing'` (reset to `lobby` on `game:return_to_lobby`), and sets `isRejoining`. `GameFlow` then enters the local `rejoining` phase (`RejoiningScreen`), sends `game:state_request` (every 2 s, max 3 tries) and adopts the host's targeted `game:state`: `choosing` → waiting screen, `drawing` → forced `turn:sync_request`, `reveal`/`turn-end` → stays in `rejoining` until `turn:next`, `results` → podium. Missed turns stay skipped; later turns of the returning player are kept.
- **Leaving the page**: on `pagehide`, `useRoom` untracks so the old presence leaves at once (otherwise the server takes ~2 s to notice the dead socket, which delays the next host).
- **Socket drops without a reload**: supabase-js (2.120) rejoins the channel by itself and calls the `subscribe` callback with `SUBSCRIBED` again, but does **not** re-send `track`, so the server has forgotten our presence. `useRoom` re-tracks on that second `SUBSCRIBED` (new `joinedAt`, `isRejoining` when playing). On `visibilitychange`/`online` it also re-tracks if its id is missing from a joined channel, and calls `rejoinRoom` if the channel is `closed`.
- Use `createId()` from `src/lib/id.ts`, not `crypto.randomUUID()` directly — the latter is unavailable over plain HTTP when testing on phones via LAN IP.

## Spec-driven workflow

Features are designed as specs in `specs/NN-slug.md` (written in Spanish, with a `**Estado:**` status line) using the `/spec` skill, then implemented with `/spec-impl` (copies in `.claude/skills/` and `.agents/skills/`; keep them in sync), which only proceeds on approved specs, creates a `spec-NN-slug` branch, and per `specs/.spec-config.yml` does not auto-commit steps. New specs should match the language and structure of existing ones.
