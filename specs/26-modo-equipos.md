# SPEC 26 — Modo de juego por equipos

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 02, SPEC 03, SPEC 04, SPEC 05, SPEC 07, SPEC 08, SPEC 11, SPEC 14, SPEC 16, SPEC 17, SPEC 18, SPEC 20, SPEC 22
> **Fecha:** 2026-12-26
> **Objetivo:** Añadir un modo de juego por equipos en paralelo con selector habilitado solo con cantidad par de jugadores (mínimo 4), reparto aleatorio en dos equipos, turnos simultáneos con palabra automática, chat separado por equipo, borde del color del equipo en la pizarra y rotación de ambos dibujantes al terminar cada turno.

## Por qué existe esta spec

Actualmente Pintalo solo permite partidas individuales donde un único dibujante dibuja para toda la sala. En grupos pares de 4 a 12 personas, jugar en dos equipos que dibujan en paralelo compitiendo por adivinar primero la misma palabra añade tensión, dinamismo y cooperación sin alterar el modo individual existente.

Al apoyarse Pintalo en canales efímeros de Supabase Realtime Broadcast sin base de datos, esta spec define de forma explícita cómo se sincroniza el modo en el lobby, cómo se particionan por equipo los trazos y el chat en la red, cómo arbitra el anfitrión el primer acierto y la rotación simultánea de dibujantes, y cómo se integran reconexiones, revanchas y pantallas de resumen y podio.

## Alcance

**Dentro:**

- **Constantes y utilidades puras de equipos (`src/lib/constants.ts`, `src/lib/teams.ts`):**
  - Añadir en `src/lib/constants.ts`: `MIN_TEAM_PLAYERS = 4`, `DEFAULT_GAME_MODE = 'classic' as const` y `TEAM_INTRO_SECONDS = 4`.
  - Crear `src/lib/teams.ts` con tipos y funciones puras deterministas:
    - Definición de los dos equipos fijos: `blue` (**Equipo Azul**, pintura `sky` / `sky-soft`) y `pink` (**Equipo Rosa**, pintura `pink` / `pink-soft`).
    - Validación `isGameMode`, `normalizeGameMode`, `isTeamId` y `canUseTeamMode(playerCount)` (`playerCount >= MIN_TEAM_PLAYERS && playerCount % 2 === 0`).
    - Reparto aleatorio equilibrado `assignRandomTeams(playerIds)` (mezcla Fisher-Yates y divide exactamente mitad a `blue` y mitad a `pink`).
    - Creación de marcador inicial `createInitialTeamScores()` (`{ blue: 0, pink: 0 }`) y utilidades de consulta (`getTeamMembers`, `getOpposingTeam`).
    - Planificador de turnos por equipos `selectNextTeamTurn`: selecciona en paralelo un dibujante para `blue` y otro para `pink` respetando los dibujos configurados en «Dibujos por jugador» (`totalRounds`), evitando repetir dibujante consecutivo en cada equipo siempre que haya otra persona elegible; devuelve `null` cuando algún equipo queda con menos de 2 jugadores conectados o cuando todos los jugadores conectados de ambos equipos completaron sus `totalRounds` dibujos (si por una desconexión un equipo tiene menos jugadores activos que el otro, ese equipo cicla entre sus integrantes con menos dibujos hasta que el equipo más grande complete sus `totalRounds` dibujos).
    - `applyTeamTurnDrawCounts(drawCounts, teamDrawers, reason, drawsPerPlayer)`: incrementa en `+1` el contador de **ambos** dibujantes cuando `reason` es `'word_guessed'` o `'time_up'`, y no consume dibujo de ninguno cuando `reason === 'drawer_left'`.
- **Selección automática de palabra sin repetir (`src/lib/wordSuggestions.ts`):**
  - Añadir `drawTeamWord(excludeWords?: readonly string[]): string` que elige una palabra del diccionario evitando las claves ya jugadas en la partida actual (normalizadas con `normalizeWord` de `src/lib/text.ts`), reciclando la baraja únicamente si se agotara el catálogo completo.
- **Protocolo de red y gestión de sala (`src/types/room.ts`, `src/hooks/useRoom.ts`):**
  - Añadir `GameMode = 'classic' | 'teams'`, `TeamId = 'blue' | 'pink'`, `TeamAssignments = Record<string, TeamId>`, `TeamDrawers = Record<TeamId, string>` y `TeamScores = Record<TeamId, number>`.
  - Extender de forma opcional y retrocompatible `PresencePayload`, `room:settings`, `game:start`, `GameStartConfig` y `RoomState` con `gameMode` (siempre en memoria por sala, sin `localStorage`). En `game:start` y `GameStartConfig`, incluir `teams?: TeamAssignments` e `initialWord?: string` cuando `gameMode === 'teams'`.
  - Extender de forma opcional los eventos de `GameBroadcastEvent`:
    - `teamId?: TeamId` en `turn:guess`, `turn:sync`, `turn:sync_request`, `draw:stroke_start`, `draw:stroke_points`, `draw:stroke_end`, `draw:undo` y `draw:clear` (el modo individual los omite y mantiene su comportamiento intacto).
    - `teamId?: TeamId` en `TurnWinner`, `teamScores?: TeamScores` en `turn:end`, `turn:next`, `game:finish` y `game:state`.
    - `teamDrawers?: TeamDrawers` y `secretWord?: string` en `turn:next`, más `teamDrawers?: TeamDrawers`, `usedWords?: string[]` y la fase `'team-intro'` en `game:state`.
  - En `useRoom`:
    - Exponer `setGameMode(mode: GameMode)` mediante `updateLobbySettings` (solo anfitrión y solo en `lobby`; ignora `'teams'` si `!canUseTeamMode(players.length)`).
    - Conservar `gameMode` en entradas al lobby, relevos de anfitrión (`handlePresenceSync`), revanchas y `returnToLobby`.
    - **Reversión automática en el lobby:** cuando `status === 'lobby'` y `gameMode === 'teams'`, si entra o sale un jugador y `!canUseTeamMode(players.length)`, todos los clientes revierten `gameMode` a `'classic'` localmente y el anfitrión actualiza su `PresencePayload` y emite `room:settings` con `gameMode: 'classic'`.
    - En `startGame`: cuando `gameMode === 'teams'`, validar `canUseTeamMode(uniquePlayerIds.length)`, sortear `teams = assignRandomTeams(uniquePlayerIds)`, elegir `initialWord = drawTeamWord()` y emitir `game:start` con `gameMode: 'teams'`, `teams` e `initialWord`.
    - En `handleRejoinRequest` (anfitrión): cuando la partida en curso tiene `gameStartConfig.gameMode === 'teams'`, aceptar únicamente a jugadores cuyo `playerId` ya figure en `gameStartConfig.teams` (reconexión de SPEC 05 / SPEC 17) y rechazar a jugadores nuevos con `room:rejoin_reject { reason: 'GAME_ALREADY_STARTED' }` para no desbalancear los equipos.
- **Selector de modo en el lobby (`src/components/LobbyScreen.tsx`, `src/App.tsx`):**
  - Añadir el bloque «Modo de juego» debajo de «Dibujos por jugador» con dos botones en `grid-cols-2 gap-2.5` (`Individual` y `Equipos`) siguiendo la estética de `LobbyScreen` (`rounded-[14px] border-2 border-ink`, activo en `bg-sun`, `aria-pressed={selected}`).
  - Deshabilitar el botón `Equipos` cuando `!isHost || !canUseTeamMode(players.length)`. Cuando la cantidad de jugadores es impar o menor que 4, mostrar un aviso breve bajo el selector (`Equipos necesita cantidad par de jugadores (mín. 4)`).
  - Actualizar el texto del pie del lobby para reflejar cuándo la partida se jugará en `2 equipos aleatorios`.
- **Pantalla breve de presentación de equipos (`src/components/TeamIntroScreen.tsx`):**
  - Nueva pantalla mostrada durante `TEAM_INTRO_SECONDS` (`4` s) al iniciar o revanchar una partida en modo equipos, antes de entrar al turno 0.
  - Usa `useScreenPaint('sky')`, integra `RoomMenuButton` (SPEC 19) y muestra las tarjetas de **Equipo Azul** (`bg-sky-soft` con cabecera `bg-sky`) y **Equipo Rosa** (`bg-pink-soft` con cabecera `bg-pink`), marcando `(tú)` en el jugador actual, indicando quién empieza dibujando en cada equipo y mostrando cuenta atrás `Empezamos en Xs`.
- **Borde del color del equipo e insignia en la pizarra (`src/components/DrawerCanvasScreen.tsx`, `src/components/GuesserScreen.tsx`):**
  - Mantener los fondos de página actuales (`pink` para dibujante y `grape` para adivinador).
  - Cuando se recibe información de equipo (`team?: TeamId`), envolver el lienzo blanco en un marco exterior grueso del color del equipo (`bg-sky` para Azul, `bg-pink` para Rosa) con doble contorno `border-2 border-ink` (exterior e interior) y sombra `shadow-[4px_5px_0_var(--color-ink)]`, garantizando alto contraste incluso para el Equipo Rosa sobre el fondo `pink` del dibujante y conservando intacta la geometría `1.06/1` del `containerRef` interno (SPEC 16 y SPEC 20).
  - Mostrar una insignia compacta del equipo (`Equipo Azul` en `bg-sky` / `Equipo Rosa` en `bg-pink`, `border-2 border-ink text-ink`) en la cabecera y etiquetar el área de chat como chat del equipo (`Chat del Equipo Azul` / `Chat del Equipo Rosa`) sin romper el layout móvil ni con teclado abierto (SPEC 13).
- **Motor de partida simultánea y chat separado (`src/components/GameFlow.tsx`, `src/components/TurnAnnouncement.tsx`, `src/components/ChatFeed.tsx`):**
  - En modo `'classic'`, todo el flujo actual queda intacto.
  - En modo `'teams'`:
    - Al montar `GameFlow`, entrar en fase `'team-intro'` (o `'rejoining'` si se reconecta), pasando a `'drawing'` tras `TEAM_INTRO_SECONDS` con `teamDrawers` iniciales y `secretWord = gameStartConfig.initialWord` (sin `SecretWordScreen` ni `WaitingForWordScreen`).
    - Los dos dibujantes (uno de `blue` y otro de `pink`) dibujan en paralelo la misma palabra y envían eventos `draw:*` y `turn:sync` etiquetados con su `teamId`. Cada cliente solo procesa y renderiza los trazos y `turn:sync` de su propio `teamId` (dejando el protocolo ya particionado por equipo para futuras specs).
    - **Chat separado por equipo:** cada adivinador envía `turn:guess` con su `teamId`. Los clientes solo añaden a `guesses` y `recentWrongAttempts` los intentos cuyo `teamId` coincide con su propio equipo. Se mantienen el enfriamiento antispam (SPEC 21), las pistas de letras (SPEC 08) y el aviso visual local «¡casi!», sin sumar puntos de consolación (`nearMissIds: []`).
    - **Arbitraje del anfitrión:** solo el anfitrión acepta el primer `turn:guess` con `isCorrect: true` válido de cualquiera de los dos equipos (ignorando defensivamente a ambos dibujantes activos), calcula los puntos por rapidez del equipo ganador mediante `computeGuesserPoints(drawingSecondsLeft, turnDuration)` y `computeElapsedSeconds` (SPEC 22), suma esos puntos a `teamScores[winnerTeam]`, incrementa `drawCounts` de ambos dibujantes y emite `turn:end` para toda la sala.
    - **Cierre y revelación (`reveal`):** al recibir `turn:end` (`word_guessed` o `time_up`), ambos equipos congelan pizarra, reloj e input durante `GUESS_REVEAL_MS` (SPEC 07). `TurnAnnouncement` y `ChatFeed` muestran claramente qué equipo ganó el turno (`¡Tu equipo adivinó!` / `¡Ganó Equipo Azul!` / `¡Ganó Equipo Rosa!`, el autor del acierto y la palabra secreta).
    - **Desconexión de un dibujante:** si el dibujante de cualquiera de los dos equipos desaparece de Presence durante `drawing`, el anfitrión cierra el turno con `reason: 'drawer_left'` (sin sumar puntos y sin consumir dibujo de ninguno), pasa a `turn-end` y luego rota a ambos dibujantes con `turn:next` (o termina con `game:finish` si algún equipo quedó con menos de 2 jugadores conectados).
    - **Rotación y siguiente turno:** al acabar `turn-end`, el anfitrión ejecuta `selectNextTeamTurn`. Si devuelve el siguiente par de dibujantes, sortea una nueva palabra con `drawTeamWord(usedWordsRef.current)` y emite `turn:next` con `teamDrawers`, `secretWord`, `teamScores` y `drawCounts`, entrando ambos equipos directamente en `'drawing'`. Si devuelve `null`, emite `game:finish` con `teamScores` y `drawCounts`.
    - **Reconexión (SPEC 05 / SPEC 17):** el anfitrión incluye `teamDrawers`, `teamScores`, `usedWords`, `secretWord`, `secondsLeft` y `phase` (`'team-intro' | 'drawing' | 'reveal' | 'turn-end' | 'results'`) en `game:state`. Al volver en `'drawing'`, el adivinador solicita `turn:sync_request` con su `teamId` y el dibujante activo retoma su propia `DrawerCanvasScreen` igual que en SPEC 17.
- **Resumen de turno, podio por equipos y revancha (`src/components/TurnSummaryScreen.tsx`, `src/components/ResultsScreen.tsx`):**
  - En `TurnSummaryScreen` (modo equipos): mostrar qué equipo ganó el turno (o si se agotó el tiempo / salió un dibujante), una tarjeta comparativa con el marcador acumulado de **Equipo Azul** vs **Equipo Rosa** (destacando `+pts` ganados en ese turno) y el avance de los **próximos dos dibujantes** (uno por equipo).
  - En `ResultsScreen` (modo equipos): mostrar el titular del equipo ganador (`¡Ganó Equipo Azul!`, `¡Ganó Equipo Rosa!`, `¡Empate entre Equipo Azul y Equipo Rosa!` o `¡Nadie sumó puntos!`), dos tarjetas destacadas de equipo con su color, puntuación total y lista de integrantes, las menciones «Adivinó más rápido» y «Dibujo más rápido», y los botones de cierre:
    - Para el anfitrión: «Jugar otra vez» cuando `canUseTeamMode(players.length)` sigue siendo `true` (re-sortea los equipos aleatoriamente en `startGame`), o «Volver al lobby» si quedaron impares o menos de 4 jugadores (SPEC 11).
    - Para invitados: mensaje de espera al anfitrión.
- **Ayuda, vista previa y documentación (`src/components/HowToPlaySheet.tsx`, `src/App.tsx`, `CLAUDE.md`):**
  - En `HowToPlaySheet`, añadir una sección breve «Modo por equipos» explicando el requisito de cantidad par (mínimo 4), equipos aleatorios, dibujo simultáneo con chat por equipo y rotación de ambos dibujantes al primer acierto (sin modificar los archivos `.webp`).
  - En `PreviewRouter` (`src/App.tsx`):
    - Hacer interactivo el selector «Modo de juego» en `?preview=2`: con los 5 jugadores de ejemplo actuales (impar) se valida el estado deshabilitado de `Equipos`; con `&equipos=1` (que usa una lista par de 4 jugadores en `?preview=2`) se habilita `Equipos` preseleccionado y al pulsar «Empezar partida» navega por `TeamIntroScreen` → `DrawerCanvasScreen` → `GuesserScreen` → `ResultsScreen` en modo equipos.
    - Soportar `&equipos=1` (y `&equipo=azul|rosa`, por defecto `azul`) en `?preview=2`, `?preview=4`, `?preview=5` y `?preview=6`, y añadir `?preview=9` para previsualizar directamente `TeamIntroScreen` (y `&resumen=1` o flujo directo si hace falta verificar `TurnSummaryScreen`, o incluirlo en la navegación entre `?preview=5` y `?preview=6`).
  - Actualizar `CLAUDE.md` documentando el modo por equipos, `src/lib/teams.ts`, `TeamIntroScreen`, los campos de red y los flags de vista previa.

**Fuera de alcance (para futuras specs):**

- Pantalla pequeña en una esquina con la vista en vivo de la pizarra del equipo contrario (se definirá en una spec posterior).
- Elección manual de equipos o botón de re-sorteo previo dentro de `LobbyScreen`.
- Más de 2 equipos (3 o más equipos) o nombres/colores de equipo personalizables.
- Elección manual de palabra por cada dibujante en `SecretWordScreen` durante partidas por equipos.
- Entrada de nuevos jugadores a mitad de una partida por equipos ya iniciada (se mantiene bloqueada para preservar el equilibrio).
- Puntos de consolación «¡casi!» (SPEC 09) o puntuación individual acumulada aparte en el podio por equipos.
- Persistencia del modo elegido en `localStorage` o cambios en las reglas del modo individual actual.
- Regeneración de capturas `.webp` en `src/assets/help/`.

## Modelo de datos

```ts
// src/lib/constants.ts (constantes añadidas)
export const MIN_TEAM_PLAYERS = 4;
export const DEFAULT_GAME_MODE = 'classic' as const;
/** Duración de la pantalla de presentación de equipos antes del turno 0. */
export const TEAM_INTRO_SECONDS = 4;
```

```ts
// src/types/room.ts (nuevos tipos y extensiones retrocompatibles)
export type GameMode = 'classic' | 'teams';
export type TeamId = 'blue' | 'pink';
export type TeamAssignments = Record<string, TeamId>;
export type TeamDrawers = Record<TeamId, string>;
export type TeamScores = Record<TeamId, number>;

export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus;
  turnDuration?: TurnDuration;
  totalRounds?: TotalRounds;
  gameMode?: GameMode;
}

export interface TurnWinner {
  playerId: string;
  playerName: string;
  points: number;
  drawerPoints: number;
  elapsedSeconds: number;
  /** Presente solo en `gameMode === 'teams'`. */
  teamId?: TeamId;
}

export interface GameStartConfig {
  turnOrder: string[];
  totalRounds: number;
  startedAt: number;
  gameMode?: GameMode;
  /** Asignación autoritativa playerId -> equipo en modo equipos. */
  teams?: TeamAssignments;
  /** Palabra automática del turno 0 en modo equipos. */
  initialWord?: string;
}

export type GameStatePhase =
  | 'team-intro'
  | 'choosing'
  | 'drawing'
  | 'reveal'
  | 'turn-end'
  | 'results';

// Ampliaciones en RoomBroadcastEvent:
// - `game:start`: + `gameMode?: GameMode; teams?: TeamAssignments; initialWord?: string;`
// - `room:settings`: + `gameMode?: GameMode;`

// Ampliaciones en GameBroadcastEvent:
// - `turn:guess`: + `teamId?: TeamId;`
// - `turn:end`: + `teamScores?: TeamScores;`
// - `turn:next`: + `teamDrawers?: TeamDrawers; secretWord?: string; teamScores?: TeamScores;`
// - `game:finish`: + `teamScores?: TeamScores;`
// - `turn:sync`: + `teamId?: TeamId;`
// - `turn:sync_request`: + `teamId?: TeamId;`
// - `game:state`: + `teamDrawers?: TeamDrawers; teamScores?: TeamScores; usedWords?: string[];`
// - `draw:stroke_start | draw:stroke_points | draw:stroke_end | draw:undo | draw:clear`: + `teamId?: TeamId;`

export interface RoomState {
  // ...campos existentes
  gameMode: GameMode;
}
```

```ts
// src/lib/teams.ts (nuevo módulo puro)
export interface TeamVisualMeta {
  id: TeamId;
  name: string;
  shortName: string;
  bgClass: string;
  softBgClass: string;
}

export const TEAM_IDS: readonly TeamId[] = ['blue', 'pink'];

export const TEAM_META: Record<TeamId, TeamVisualMeta> = {
  blue: {
    id: 'blue',
    name: 'Equipo Azul',
    shortName: 'Azul',
    bgClass: 'bg-sky',
    softBgClass: 'bg-sky-soft',
  },
  pink: {
    id: 'pink',
    name: 'Equipo Rosa',
    shortName: 'Rosa',
    bgClass: 'bg-pink',
    softBgClass: 'bg-pink-soft',
  },
};

export interface NextTeamTurnSelection {
  teamDrawers: TeamDrawers;
  round: number;
}

export function isGameMode(raw: unknown): raw is GameMode;
export function normalizeGameMode(raw?: unknown): GameMode;
export function isTeamId(raw: unknown): raw is TeamId;
export function canUseTeamMode(playerCount: number): boolean;
export function getOpposingTeam(teamId: TeamId): TeamId;
export function assignRandomTeams(playerIds: readonly string[]): TeamAssignments;
export function createInitialTeamScores(): TeamScores;
export function getTeamMemberIds(
  teams: TeamAssignments,
  orderedPlayerIds: readonly string[],
  teamId: TeamId,
): string[];
export function applyTeamTurnDrawCounts(
  drawCounts: DrawCounts,
  teamDrawers: TeamDrawers,
  reason: TurnEndReason,
  drawsPerPlayer?: number,
): DrawCounts;
export function selectNextTeamTurn(params: {
  teams: TeamAssignments;
  turnOrder: readonly string[];
  activePlayerIds: readonly string[];
  drawCounts: DrawCounts;
  lastTeamDrawers: TeamDrawers | null;
  currentRound: number;
  seed: number;
  drawsPerPlayer?: number;
}): NextTeamTurnSelection | null;
```

Convenciones:

- Todos los campos nuevos en `RoomBroadcastEvent` y `GameBroadcastEvent` son opcionales para no romper ni complicar el modo individual (`gameMode === 'classic'`).
- `room:settings` siempre envía los tres ajustes vigentes del lobby (`turnDuration`, `totalRounds`, `gameMode`) para evitar sobrescrituras al cambiar dos ajustes seguidos.
- En modo equipos, `drawerId` en eventos heredados (`turn:next`, `game:state`) se rellena con `teamDrawers.blue` como respaldo estructural, pero la lógica de equipos siempre consulta `teamDrawers[myTeam]` y `teamDrawers`.
- En modo equipos, `teamScores` es la fuente autoritativa de puntos (reemplazado completo en `turn:end`, `turn:next`, `game:finish` y `game:state`, siguiendo el principio de SPEC 04).
- Los identificadores `GameMode`, `TeamId`, `TeamAssignments`, `TeamDrawers`, `TeamScores`, `MIN_TEAM_PLAYERS`, `TEAM_INTRO_SECONDS`, `TEAM_META`, `canUseTeamMode`, `assignRandomTeams`, `selectNextTeamTurn`, `drawTeamWord` y `TeamIntroScreen` son propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes, tipos de red y diccionario sin repetir (`src/lib/constants.ts`, `src/types/room.ts`, `src/lib/wordSuggestions.ts`).**
   - Añadir `MIN_TEAM_PLAYERS`, `DEFAULT_GAME_MODE` y `TEAM_INTRO_SECONDS` en `src/lib/constants.ts`.
   - Añadir los tipos de equipos y campos opcionales en `src/types/room.ts`, incluyendo `gameMode: GameMode` en `RoomState`.
   - Añadir `drawTeamWord(excludeWords?: readonly string[]): string` en `src/lib/wordSuggestions.ts` usando `normalizeWord` de `src/lib/text.ts`.
   - Inicializar `gameMode: DEFAULT_GAME_MODE` en `initialRoomState` de `src/hooks/useRoom.ts`.
   - Verificación: `pnpm build` pasa sin errores.
2. **Módulo puro de equipos y planificación simultánea (`src/lib/teams.ts`).**
   - Implementar `TEAM_IDS`, `TEAM_META`, `isGameMode`, `normalizeGameMode`, `isTeamId`, `canUseTeamMode`, `getOpposingTeam`, `assignRandomTeams`, `createInitialTeamScores`, `getTeamMemberIds`, `applyTeamTurnDrawCounts` y `selectNextTeamTurn` (reutilizando `normalizeDrawsPerPlayer`, `getPlayerDrawCount` y `doesTurnConsumeDraw` de `src/lib/rounds.ts`).
   - Verificación: `pnpm build` pasa; comprobar manualmente que con 4, 6 y 8 jugadores ambos equipos reciben igual tamaño, nadie dibuja dos veces seguidas y cada jugador completa exactamente `totalRounds` dibujos.
3. **Sincronización de `gameMode`, reversión automática y arranque/reconexión en `src/hooks/useRoom.ts`.**
   - Parsear `gameMode` en `extractPresenceEntries` y leerlo al unirse en lobby (`joinRoom`) y al reconectarse (`rejoinRoom` / `joinRoom` en `playing`).
   - Ampliar `updateLobbySettings` y añadir `setGameMode` (solo anfitrión, en lobby, validando `canUseTeamMode(players.length)` cuando `mode === 'teams'`).
   - En `handlePresenceSync`, si `statusRef.current === 'lobby'` y `stateRef.current.gameMode === 'teams'` pero `!canUseTeamMode(players.length)`, revertir `gameMode` a `'classic'` en el estado y (si somos anfitrión) re-publicar `PresencePayload` y emitir `room:settings`.
   - En `handlePresenceSync` (relevo de anfitrión) y `returnToLobby`, conservar `gameMode` (revirtiendo a `'classic'` al volver al lobby si `!canUseTeamMode(players.length)`).
   - En `startGame`: validar `canUseTeamMode` cuando `gameMode === 'teams'`, generar `teams = assignRandomTeams(uniquePlayerIds)` e `initialWord = drawTeamWord()`, y emitirlos en `game:start` (guardándolos en `gameStartConfig`). Actualizar `canStartGame` para considerar el modo activo.
   - En `handleRejoinRequest`: si `gameStartConfig.gameMode === 'teams'` y `!gameStartConfig.teams?.[playerId]`, emitir `room:rejoin_reject` con `reason: 'GAME_ALREADY_STARTED'`.
   - Verificación: `pnpm build` pasa.
4. **Selector de modo en `src/components/LobbyScreen.tsx` y conexión en `src/App.tsx`.**
   - Añadir props `gameMode` y `onChangeGameMode` a `LobbyScreen`.
   - Renderizar el bloque «Modo de juego» (`Individual` / `Equipos` en `grid-cols-2 gap-2.5`), deshabilitando `Equipos` cuando `!isHost || !canUseTeamMode(players.length)`, mostrando el aviso breve cuando es impar o `< 4`, y actualizando el texto resumen del pie.
   - Conectar `gameMode={room.gameMode}` y `onChangeGameMode={room.setGameMode}` en `src/App.tsx`.
   - Verificación: `pnpm build` pasa; con 3 y 4 pestañas en lobby real, comprobar que `Equipos` está deshabilitado con 3, se habilita con 4, se sincroniza a invitados y vuelve automáticamente a `Individual` si sale un jugador.
5. **Pantalla de presentación de equipos (`src/components/TeamIntroScreen.tsx`).**
   - Crear `TeamIntroScreen` mostrando Equipo Azul y Equipo Rosa con sus colores (`bg-sky`/`bg-sky-soft` y `bg-pink`/`bg-pink-soft`), los integrantes con `(tú)`, quién empieza dibujando en cada equipo, cuenta atrás de `TEAM_INTRO_SECONDS` y `RoomMenuButton`.
   - Verificación: `pnpm build` pasa.
6. **Marco del color del equipo e insignia en `DrawerCanvasScreen.tsx`, `GuesserScreen.tsx`, `TurnAnnouncement.tsx` y `ChatFeed.tsx`.**
   - Añadir prop opcional `teamId?: TeamId` a `DrawerCanvasScreen` y `GuesserScreen` para renderizar el marco grueso del color del equipo con doble contorno `border-2 border-ink` alrededor del lienzo (preservando `containerRef` en proporción `1.06/1` y la altura en `GuesserScreen` con teclado móvil abierto), la insignia compacta del equipo y la cabecera de chat del equipo.
   - Extender `Announcement` en `TurnAnnouncement.tsx` y `GuessItem` en `ChatFeed.tsx` de forma opcional para mostrar el equipo ganador en `reveal` (p. ej. `¡Tu equipo adivinó!` / `¡Ganó Equipo Rosa!` y variante visual para cuando acierta el equipo contrario).
   - Verificación: `pnpm build` pasa.
7. **Resumen de turno y podio por equipos (`src/components/TurnSummaryScreen.tsx`, `src/components/ResultsScreen.tsx`).**
   - En `TurnSummaryScreen`, añadir soporte opcional para props de equipos (`teamScores`, `winnerTeamId`, `winnerTeamPoints`, `teams`, `nextTeamDrawers`, `currentTeamId`) renderizando el titular del equipo ganador, el marcador comparado Azul vs Rosa con el delta del turno y los próximos dos dibujantes.
   - En `ResultsScreen`, añadir soporte opcional para modo equipos (`teamResults` con puntajes e integrantes de Equipo Azul y Equipo Rosa) mostrando el titular ganador o de empate, las dos tarjetas de equipo con sus integrantes, los récords de rapidez y el botón de revancha o vuelta al lobby.
   - Verificación: `pnpm build` pasa.
8. **Flujo simultáneo por equipos en `src/components/GameFlow.tsx`.**
   - Añadir la fase `'team-intro'` y el estado de equipos (`teamDrawers`, `teamScores`, `usedWordsRef`, derivados `isTeamMode`, `myTeam`, `activeDrawerId` para `myTeam`).
   - En modo equipos: arrancar en `'team-intro'` y pasar a `'drawing'` tras `TEAM_INTRO_SECONDS` con `initialWord`; emitir y filtrar `draw:*`, `turn:sync` y `turn:sync_request` por `myTeam`.
   - Filtrar la visualización del chat (`guesses` y `recentWrongAttempts`) por `myTeam`; en el anfitrión, arbitrar el primer `turn:guess` con `isCorrect: true` de cualquiera de los dos equipos (bloqueando a ambos dibujantes), calcular puntos por rapidez con `computeGuesserPoints` y `computeElapsedSeconds`, actualizar `teamScores` y `drawCounts` (de ambos dibujantes) y emitir `turn:end`.
   - Manejar `time_up` (consume dibujo de ambos, 0 puntos), `drawer_left` (si sale cualquiera de los dos dibujantes, cierra sin puntos ni consumo y rota a ambos) y avance con `selectNextTeamTurn` + `drawTeamWord` en `turn:next` o `game:finish`.
   - Integrar `game:state` para reconexión en cualquier fase (`'team-intro'`, `'drawing'`, `'reveal'`, `'turn-end'`, `'results'`), y calcular `playAgainMode` en `ResultsScreen` con `canUseTeamMode(players.length)`.
   - Verificación: `pnpm build` pasa; probar una partida real completa de 4 pestañas verificando aislamiento de trazos, aislamiento de chat, acierto ganador, rotación simultánea de dibujantes, recarga de una pestaña, rechazo de una 5.ª pestaña nueva y revancha con re-sorteo.
9. **Ayuda (`HowToPlaySheet.tsx`), modo vista previa (`PreviewRouter` en `src/App.tsx`) y documentación (`CLAUDE.md`).**
   - Añadir la sección «Modo por equipos» en `src/components/HowToPlaySheet.tsx` sin tocar los `.webp`.
   - Actualizar `PreviewRouter` en `src/App.tsx` con el selector de modo en `?preview=2`, el flag `&equipos=1` (y `&equipo=azul|rosa`) para `?preview=2`, `?preview=4`, `?preview=5`, `?preview=6` y `?preview=9` (`TeamIntroScreen`), usando 4 jugadores pares en `?preview=2&equipos=1` y 5 jugadores impares por defecto en `?preview=2`.
   - Documentar el modo por equipos en `CLAUDE.md`.
   - Verificación: `pnpm build` pasa; revisar visualmente en ancho móvil (`360 px` y `390 px`) todas las vistas previas con `&equipos=1`, `&equipo=rosa`, `&teclado=1` y `&anuncio=acierto`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En `LobbyScreen`, con 3 jugadores (o cualquier cantidad impar, o menos de 4), el botón `Equipos` aparece deshabilitado y muestra el aviso de requisito par (mínimo 4).
- [ ] En `LobbyScreen`, con 4, 6, 8, 10 o 12 jugadores, el anfitrión puede activar `Equipos`, la selección se sincroniza en vivo a los invitados (en solo lectura) y se conserva si cambia el anfitrión.
- [ ] Si `Equipos` está seleccionado en el lobby y entra o sale un jugador dejando una cantidad impar o menor que 4, el modo vuelve automáticamente a `Individual` en todos los clientes.
- [ ] Al iniciar una partida en modo equipos, los jugadores se reparten aleatoriamente en dos equipos iguales (**Equipo Azul** y **Equipo Rosa**), mostrándose primero `TeamIntroScreen` durante 4 segundos antes de pasar directamente al lienzo (sin `SecretWordScreen` ni `WaitingForWordScreen`).
- [ ] En cada turno por equipos, ambos dibujantes reciben exactamente la misma palabra secreta automática (sin repetir palabras ya jugadas en esa partida) y empiezan a dibujar a la vez.
- [ ] En `DrawerCanvasScreen` y `GuesserScreen`, el marco de la pizarra muestra un borde grueso del color del equipo (`sky` para Azul, `pink` para Rosa) claramente distinguible con contorno `ink` incluso sobre el fondo `pink` del dibujante, acompañado de la insignia del equipo y la cabecera de chat del equipo.
- [ ] Los trazos de cada dibujante se ven únicamente en las pantallas de su propio equipo (el equipo contrario no recibe ni dibuja trazos ajenos en su pizarra).
- [ ] El chat está separado por equipo: un intento enviado por un integrante del Equipo Azul aparece solo en el chat del Equipo Azul y nunca en el del Equipo Rosa (y viceversa).
- [ ] Se mantienen las pistas de letras progresivas (SPEC 08), el enfriamiento antispam (SPEC 21) y el aviso visual local «¡casi!» sin sumar puntos extra de consolación.
- [ ] Cuando un jugador adivina primero la palabra, el anfitrión cierra el turno para ambos equipos en `reveal`, suma los puntos por rapidez al equipo ganador y congela ambas pizarras mostrando qué equipo acertó y cuál era la palabra.
- [ ] Tras un turno ganado o por tiempo agotado (`time_up`), `TurnSummaryScreen` muestra el marcador acumulado de Equipo Azul vs Equipo Rosa y ambos equipos cambian de dibujante para el siguiente turno.
- [ ] Si se desconecta cualquiera de los dos dibujantes durante el dibujo, el turno cierra en `drawer_left` sin sumar puntos ni consumir dibujo y ambos equipos rotan dibujante en el siguiente turno; si algún equipo queda con menos de 2 jugadores conectados, la partida termina y pasa a `ResultsScreen`.
- [ ] Un jugador perteneciente a uno de los equipos que recarga o pierde la conexión (SPEC 05 / SPEC 17) se reconecta a su mismo equipo y rol; un jugador nuevo que intenta entrar con el código a una partida por equipos en curso es rechazado con `GAME_ALREADY_STARTED`.
- [ ] La partida termina cuando todos los jugadores conectados completan los dibujos configurados en «Dibujos por jugador», y `ResultsScreen` muestra el equipo ganador (o empate), los puntajes e integrantes de ambos equipos y las menciones de rapidez.
- [ ] Desde `ResultsScreen`, si siguen conectados una cantidad par ≥ 4 de jugadores, el anfitrión ve «Jugar otra vez» y la revancha re-sortea aleatoriamente los equipos; si quedaron impares o `< 4`, el botón pasa a «Volver al lobby».
- [ ] El modo individual (`Individual`) mantiene exactamente el mismo comportamiento, flujo, chat, puntuación y entrada a mitad de partida previos sin regresiones.
- [ ] `HowToPlaySheet` incluye la sección «Modo por equipos» sin modificar capturas `.webp`, y las vistas previas `?preview=2`, `?preview=2&equipos=1`, `?preview=4&equipos=1`, `?preview=5&equipos=1`, `?preview=6&equipos=1` y `?preview=9` funcionan sin errores de consola en `360 px` y `390 px` (incluyendo `&equipo=rosa` y `&teclado=1`).

## Decisiones

- **Sí:** selector «Modo de juego» (`Individual` / `Equipos`, solo anfitrión) en `LobbyScreen` con mínimo 4 jugadores pares y reversión automática a `Individual` si cambia a impar o `< 4`. Elegido por el usuario: coherente con los ajustes sincronizados de SPEC 18 y evita dejar el botón de inicio bloqueado por accidente.
- **No:** dos botones separados de inicio o mantener `Equipos` bloqueando «Empezar partida». Descartado por el usuario.
- **Sí:** 2 equipos fijos (**Equipo Azul** `sky` y **Equipo Rosa** `pink`) sorteados aleatoriamente al iniciar la partida y presentados en `TeamIntroScreen` (~4 s). Elegido por el usuario: usa tokens existentes de `design/system.md` y da claridad inmediata al arranque sin recargar el lobby.
- **No:** re-sorteo manual en el lobby ni colores fuera de la paleta principal. Descartado por el usuario.
- **Sí:** misma palabra elegida automáticamente del diccionario por el anfitrión para ambos equipos, arrancando a dibujar a la vez sin `SecretWordScreen`. Elegido por el usuario: garantiza duelo simultáneo justo sin tiempos muertos ni sesgo de dificultad.
- **No:** que cada dibujante escriba su propia palabra en `SecretWordScreen`. Descartado por el usuario.
- **Sí:** en `time_up` nadie suma y ambos cambian de dibujante; la duración se rige por «Dibujos por jugador» (1–3, SPEC 18). Elegido por el usuario: mantiene el ritmo ágil y reaprovecha la configuración existente del lobby.
- **No:** repetir los mismos dibujantes tras agotar tiempo o introducir un contador separado de rondas. Descartado por el usuario.
- **Sí:** marcador por equipo con puntos por rapidez calculados por el anfitrión (`computeGuesserPoints`), manteniendo pistas de letras y aviso «¡casi!» solo visual (sin puntos de consolación). Elegido por el usuario: premia la velocidad y reduce empates triviales.
- **No:** marcador simple de 1 punto por turno o sumar premios individuales «¡casi!» al marcador de equipos. Descartado por el usuario.
- **Sí:** permitir reconexión al mismo equipo (SPEC 05 / SPEC 17) y bloquear entradas de jugadores nuevos en curso (`GAME_ALREADY_STARTED`); si sale un dibujante el turno cierra en `drawer_left` y ambos rotan, y si un equipo cae por debajo de 2 conectados la partida termina. Elegido por el usuario: preserva el equilibrio entre equipos y la simplicidad del estado distribuido.
- **No:** aceptar nuevos jugadores en medio de una partida por equipos o dejar jugando solo al equipo contrario tras `drawer_left`. Descartado por el usuario.
- **Sí:** mantener fondos de pantalla por rol (`pink` / `grape`) y aplicar doble contorno `border-2 border-ink` al marco grueso del color del equipo en la pizarra más insignia en cabecera y chat. Elegido por el usuario: respeta la identidad visual de rol de `design/system.md` y evita que el marco del Equipo Rosa se funda con el fondo `pink`.
- **No:** teñir toda la pantalla con el color del equipo ni omitir la presentación inicial. Descartado por el usuario.
- **Sí:** etiquetar desde esta spec los eventos `draw:*`, `turn:sync` y `turn:sync_request` con `teamId`. Prepara el protocolo sin romper retrocompatibilidad para la futura spec de la miniatura en vivo del equipo contrario.
- **Sí:** re-sortear los equipos aleatoriamente en «Jugar otra vez» (volviendo al lobby si quedaron impares o `< 4`), actualizar `HowToPlaySheet` y soportar `&equipos=1` en vista previa. Elegido por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El marco `bg-pink` del Equipo Rosa se funde visualmente con el fondo `pink` de `DrawerCanvasScreen` | Usar doble contorno `border-2 border-ink` (exterior e interior) más sombra dura `ink` y la insignia `Equipo Rosa` en cabecera y chat para garantizar contraste inmediato. |
| En `GuesserScreen` con teclado móvil abierto (SPEC 13), el marco grueso y la insignia de equipo restan demasiada altura al lienzo | Usar relleno compacto en el marco (`p-1.5` en `GuesserScreen`, `p-2` en `DrawerCanvasScreen`) e integrar la insignia dentro de la fila de píldoras existente sin añadir nuevas filas verticales sobre el lienzo. |
| Un jugador que se reconecta hereda el rol de anfitrión y necesita continuar sorteando palabras y turnos sin repetir ni romper marcadores | Todos los clientes sincronizan `teamDrawers`, `teamScores`, `drawCounts` y `usedWords` a través de `game:start`, `turn:end`, `turn:next` y `game:state`, de modo que cualquier cliente puede asumir el arbitraje de inmediato. |
| Desconexión permanente de un jugador no dibujante deja equipos de distinto tamaño (p. ej. 3 vs 2) | `selectNextTeamTurn` continúa mientras ambos equipos tengan ≥ 2 activos, ciclando al equipo más pequeño con prioridad al integrante con menos dibujos (sin repetir consecutivo) hasta que todos los jugadores activos alcancen `totalRounds`. |
| Cambio simultáneo de `gameMode` con otro ajuste (`turnDuration`/`totalRounds`) o salida justo al pulsar «Empezar partida» | `updateLobbySettings` actualiza `stateRef` y `myPresenceRef` de forma síncrona antes de `await channel.track`, y `startGame` vuelve a comprobar `canUseTeamMode(uniquePlayerIds.length)` antes de emitir `game:start`. |
| Dos aciertos válidos (uno de cada equipo) llegan casi al mismo milisegundo al anfitrión | El guard `turnEndedSentRef` del anfitrión garantiza que únicamente el primer acierto procesado emite `turn:end` y otorga los puntos del turno; el segundo se descarta silenciosamente. |
| Colisión futura con SPEC 25 (`wordCategory` en `wordSuggestions.ts` y `game:state`, aún en borrador) | Añadir `drawTeamWord` como exportación independiente en `wordSuggestions.ts` y `usedWords?: string[]` con el mismo formato opcional en `game:state` para facilitar la integración posterior sin reescrituras. |

## Qué **no** entra en esta spec

- Pantalla pequeña en la esquina para ver en vivo la pizarra del equipo contrario (irá en la siguiente spec).
- Selección manual de equipos o re-sorteo interactivo en `LobbyScreen`.
- Partidas de más de 2 equipos o personalización de nombres y colores de equipo.
- Elección manual de palabra en `SecretWordScreen` durante el modo por equipos.
- Entrada de nuevos jugadores a mitad de una partida por equipos en curso.
- Premio de puntos «¡casi!» o clasificación individual paralela en el podio por equipos.
- Persistencia de `gameMode` en `localStorage` ni cambios en el modo individual actual.
- Regeneración de capturas `.webp` en `src/assets/help/`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
