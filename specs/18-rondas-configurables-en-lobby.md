# SPEC 18 — Rondas configurables en el lobby

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 03, SPEC 11, SPEC 14
> **Fecha:** 2026-12-26
> **Objetivo:** Permitir al anfitrión elegir en el lobby si cada jugador dibuja 1, 2 o 3 veces antes de empezar, sincronizando el ajuste con toda la sala y respetándolo en la partida, la revancha, la entrada en curso y los textos de interfaz.

## Por qué existe esta spec

Hoy cada partida fija siempre 3 dibujos por jugador (`DRAWS_PER_PLAYER = 3`). Con 3–5 personas eso da entre 9 y 15 turnos y funciona bien, pero en grupos de 8–12 jugadores llega a 24–36 turnos y casi una hora de partida.

La lógica de turnos y de entrada a mitad de partida (`src/lib/rounds.ts` y `GameFlow.tsx`) ya recibe `totalRounds` desde `gameStartConfig`. Solo falta exponer y sincronizar este ajuste en `useRoom` y `LobbyScreen`, conservarlo en relevos de anfitrión y revanchas, y adaptar los textos que aún asumen 3 rondas fijas.

## Alcance

**Dentro:**

- **Opciones y valor por defecto:**
  - El anfitrión puede elegir `1`, `2` o `3` dibujos por jugador en `LobbyScreen`.
  - Toda sala nueva arranca en `3` (valor por defecto actual), sin guardar preferencias en `localStorage`.
- **Control en `LobbyScreen`:**
  - Bloque hermano justo debajo de «Tiempo por turno», titulado «Dibujos por jugador», con una fila de 3 botones (`1 vez`, `2 veces`, `3 veces`) con el mismo estilo visual (selección en `bg-sun`, borde `border-ink`).
  - Solo el anfitrión puede cambiar la selección; los invitados ven los botones en solo lectura (`disabled`) sincronizados en vivo.
  - El pie del lobby refleja el ajuste elegido con concordancia en singular/plural:
    - faltando jugadores: `Se necesitan al menos 3 jugadores (faltan X) · cada jugador dibuja 1 vez` / `X veces`;
    - listos para empezar: `Cada jugador dibuja 1 vez · 1 ronda` / `X veces · X rondas`.
- **Sincronización y ciclo de vida en `useRoom`:**
  - `PresencePayload` incluye `totalRounds` para que quien entre al lobby después de un cambio vea inmediatamente el valor seleccionado.
  - `room:settings` sincroniza ambos ajustes del lobby (`turnDuration` y `totalRounds`) en vivo a todos los conectados.
  - Al relevarse el anfitrión (en lobby o durante la partida) o al volver al lobby desde el podio, el valor configurado en esa sala se conserva y queda publicado en la presencia del anfitrión actual.
  - `startGame` envía `totalRounds` configurado tanto al iniciar desde el lobby como en la revancha directa desde el podio (SPEC 11).
  - Quien entra o vuelve a una partida en curso (SPEC 05 / SPEC 14) adopta `totalRounds` desde `gameStartConfig` también en `RoomState`, de modo que si luego pasa a ser anfitrión mantiene el ajuste en la revancha o al volver al lobby.
- **Partida, entrada en curso y concordancia en pantallas:**
  - `GameFlow` y `computeLateJoinDrawCount` (SPEC 14) operan sobre el `totalRounds` configurado (1, 2 o 3).
  - Corregir singular/plural cuando `totalRounds === 1`:
    - `ResultsScreen`: `Fin de la partida · 1 ronda` frente a `{totalRounds} rondas`.
    - `WaitingForWordScreen`: `{drawsCompleted}/1 dibujo` frente a `{drawsCompleted}/{totalRounds} dibujos`.
- **Ayuda «Cómo se juega» (`HowToPlaySheet`, SPEC 03):**
  - Actualizar «Si creas la sala (anfitrión)» para indicar que en el lobby eliges la duración del turno y cuántas veces dibuja cada jugador, y ajustar el pie de foto de `empezar.webp` a `Elige los ajustes y empieza` (sin regenerar la imagen).
  - Actualizar «Cómo es un turno» con redacción cualitativa que no asuma 3 rondas fijas.
- **Modo vista previa (`PreviewRouter` en `src/App.tsx`):**
  - Hacer interactivo el selector de rondas en `?preview=2` (como «Tiempo por turno») y propagar el valor elegido al navegar desde `?preview=2` hacia las pantallas siguientes.
  - Añadir la bandera `&invitado=1` en `?preview=2` para previsualizar el lobby como invitado (selectores en solo lectura y mensaje de espera al anfitrión).
- Actualizar `CLAUDE.md` con el ajuste de rondas y la bandera `&invitado=1`.

**Fuera de alcance (para futuras specs):**

- Cambiar el número de rondas o la duración del turno desde el podio (`ResultsScreen`).
- Configurar otras reglas nuevas en el lobby (categorías de palabras, pistas, puntuación).
- Menú de sala en partida y mejoras de reconexión.
- Persistir la preferencia de rondas en `localStorage` o ajustarla automáticamente según la cantidad de jugadores.
- Regenerar la captura `src/assets/help/empezar.webp`.
- Permitir más de 3 rondas (por ejemplo 4 o 5) o valores libres.

## Modelo de datos

```ts
// src/lib/constants.ts
export const TOTAL_ROUNDS_OPTIONS = [1, 2, 3] as const;
/** Valor por defecto de veces que dibuja cada jugador al crear una sala. */
export const DRAWS_PER_PLAYER = 3;
export const DEFAULT_TOTAL_ROUNDS = DRAWS_PER_PLAYER;
```

```ts
// src/types/room.ts
export type TotalRounds = 1 | 2 | 3;

export interface PresencePayload {
  id: string;
  nickname: string;
  joinedAt: number;
  roomStatus: RoomStatus;
  turnDuration?: TurnDuration;
  totalRounds?: TotalRounds;
}

// En RoomBroadcastEvent (ampliación retrocompatible de `room:settings`):
| {
    type: 'room:settings';
    turnDuration: TurnDuration;
    totalRounds?: TotalRounds;
    updatedBy: string;
  }

// En RoomState:
export interface RoomState {
  // ...campos existentes
  turnDuration: TurnDuration;
  totalRounds: TotalRounds;
}
```

```ts
// src/lib/rounds.ts
export function isTotalRounds(raw: unknown): raw is TotalRounds;
export function normalizeTotalRounds(raw?: unknown): TotalRounds;
```

```ts
// src/hooks/useRoom.ts (en UseRoomReturn)
export interface UseRoomReturn extends RoomState {
  // ...propiedades y métodos existentes
  setTotalRounds: (rounds: TotalRounds) => Promise<void>;
}
```

```ts
// src/components/LobbyScreen.tsx
interface LobbyScreenProps {
  // ...props existentes
  totalRounds: TotalRounds;
  onChangeTotalRounds: (rounds: TotalRounds) => Promise<void>;
}
```

Convenciones:

- No se añaden eventos nuevos a `RoomBroadcastEvent` ni a `GameBroadcastEvent`. Se reutilizan `room:settings`, `game:start` (que ya incluye `totalRounds`) y `room:rejoin_accept` (que ya incluye `gameStartConfig.totalRounds`).
- `room:settings` siempre envía `turnDuration` y `totalRounds` vigentes para mantener compatibilidad con clientes anteriores que lean `turnDuration` y evitar pisar un ajuste al cambiar el otro.
- Los cambios de ajustes del lobby solo se aceptan mientras `status === 'lobby'` y el emisor es el anfitrión actual.
- En relevo de anfitrión (`handlePresenceSync`) y al volver al lobby (`returnToLobby`), el anfitrión sincroniza `turnDuration` y `totalRounds` en su `PresencePayload` para que futuros ingresos reciban la configuración vigente.
- Los nombres `TotalRounds`, `TOTAL_ROUNDS_OPTIONS`, `isTotalRounds`, `normalizeTotalRounds`, `setTotalRounds`, `onChangeTotalRounds`, `&invitado=1` y las etiquetas de botón `1 vez` / `2 veces` / `3 veces` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes, tipos y validación de rondas.**
   - En `src/lib/constants.ts`, añadir `TOTAL_ROUNDS_OPTIONS = [1, 2, 3] as const`.
   - En `src/types/room.ts`, añadir `TotalRounds = 1 | 2 | 3`, agregar `totalRounds?: TotalRounds` a `PresencePayload` y a `room:settings`, y añadir `totalRounds: TotalRounds` a `RoomState`. Actualizar el comentario de `DrawCounts` para reflejar el máximo configurable.
   - En `src/lib/rounds.ts`, añadir `isTotalRounds` y `normalizeTotalRounds` (respaldo `DEFAULT_TOTAL_ROUNDS`) y actualizar comentarios que asumían 3 fijos.
   - Verificación: `pnpm build` pasa (inicializando `totalRounds: DEFAULT_TOTAL_ROUNDS` en `initialRoomState` de `src/hooks/useRoom.ts`).
2. **Sincronización de `totalRounds` en `src/hooks/useRoom.ts`.**
   - Parsear `totalRounds` en `extractPresenceEntries` usando `isTotalRounds`.
   - En `createRoom`, incluir `totalRounds: DEFAULT_TOTAL_ROUNDS` en `PresencePayload` y en el estado inicial.
   - En `joinRoom` (lobby), leer `totalRounds: initialEntries[0]?.totalRounds ?? DEFAULT_TOTAL_ROUNDS`. En `joinRoom` (`playing`) y `rejoinRoom` (`playing`), inicializar `totalRounds: normalizeTotalRounds(response.gameStartConfig.totalRounds)`.
   - Unificar la actualización de ajustes en un helper interno `updateLobbySettings` usado por `setTurnDuration` y `setTotalRounds`: comprobar anfitrión y `statusRef.current === 'lobby'`, actualizar `myPresenceRef.current` y `stateRef.current` de forma síncrona antes del `await`, llamar a `setState`, `channel.track` y emitir `room:settings` con ambos campos (`turnDuration` y `totalRounds`).
   - En `handleBroadcast`: en `room:settings`, ignorar si `statusRef.current !== 'lobby'` y actualizar `turnDuration` más `totalRounds` (si viene informado); en `game:start`, sincronizar `state.totalRounds` junto a `gameStartConfig.totalRounds`.
   - En `handlePresenceSync`, si el cliente hereda el rol de anfitrión, sincronizar `roomStatus`, `turnDuration` y `totalRounds` en su `PresencePayload` cuando difieran.
   - En `startGame`, enviar `totalRounds: stateRef.current.totalRounds` y conservar ambos ajustes en `PresencePayload`. En `returnToLobby`, conservar ambos ajustes en `PresencePayload`.
   - Exponer `setTotalRounds` en el retorno de `useRoom`.
   - Verificación: `pnpm build` pasa.
3. **Selector en `src/components/LobbyScreen.tsx` y conexión en `src/App.tsx`.**
   - Añadir props `totalRounds` y `onChangeTotalRounds` a `LobbyScreen`.
   - Renderizar el bloque «Dibujos por jugador» debajo de «Tiempo por turno» con `TOTAL_ROUNDS_OPTIONS` en `grid-cols-3 gap-2.5` (`1 vez`, `2 veces`, `3 veces`), `bg-sun` en la opción activa y `disabled={!isHost}` para invitados.
   - Reemplazar las referencias a `DRAWS_PER_PLAYER` en el pie de `LobbyScreen` por `totalRounds`, cuidando singular/plural (`1 vez` / `{n} veces`, `1 ronda` / `{n} rondas`).
   - En `src/App.tsx`, pasar `totalRounds={room.totalRounds}` y `onChangeTotalRounds={room.setTotalRounds}` a `LobbyScreen`.
   - Verificación: `pnpm build` pasa; con 2 pestañas reales en lobby, cambiar entre 1, 2 y 3 desde el anfitrión se refleja al instante en el invitado y en una 3.ª pestaña que entra después.
4. **Concordancia singular/plural en pantallas de partida.**
   - En `src/components/ResultsScreen.tsx`, mostrar `Fin de la partida · 1 ronda` cuando `totalRounds === 1` y `Fin de la partida · {totalRounds} rondas` en el resto.
   - En `src/components/WaitingForWordScreen.tsx`, mostrar `{row.drawsCompleted}/{totalRounds} dibujo` cuando `totalRounds === 1` y `dibujos` en el resto.
   - Verificación: `pnpm build` pasa; con `totalRounds = 1` no aparecen textos como `1 rondas`, `1 veces` ni `0/1 dibujos`.
5. **Ayuda «Cómo se juega», vista previa y documentación.**
   - En `src/components/HowToPlaySheet.tsx`:
     - cambiar `'En el lobby eliges la duración del turno.'` por `'En el lobby eliges la duración del turno y cuántas veces dibuja cada jugador.'`;
     - cambiar el pie de foto de `empezarImg` de `'Elige el tiempo y empieza'` a `'Elige los ajustes y empieza'` (sin tocar `empezar.webp`);
     - cambiar `'Cada jugador dibuja 3 veces (una por ronda). Cuando todos terminan sus 3 turnos, se acaba la partida.'` por `'Cada jugador dibuja una vez por ronda, tantas rondas como eligió el anfitrión. Cuando todos terminan sus turnos, se acaba la partida.'`.
   - En `PreviewRouter` (`src/App.tsx`): añadir estado `totalRounds` interactivo en `?preview=2`, leer `&invitado=1` para renderizar `LobbyScreen` como invitado (`isHost={false}`, `hostId="p-martina"`), y propagar `totalRounds` (con `round` acotado a `Math.min(2, totalRounds)`) a las pantallas 3–6 al avanzar desde la vista previa.
   - Actualizar `CLAUDE.md` con los ajustes configurables del lobby y `&invitado=1`.
   - Verificación: `pnpm build` pasa; comprobar visualmente `?preview=2`, `?preview=2&invitado=1`, `?preview=6` y `?preview=7`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Al crear una sala nueva, «Dibujos por jugador» aparece preseleccionado en `3 veces` y el pie dice `... cada jugador dibuja 3 veces` (o `Cada jugador dibuja 3 veces · 3 rondas` con 3+ jugadores).
- [ ] En el lobby, el anfitrión puede alternar entre `1 vez`, `2 veces` y `3 veces`; los invitados ven el botón activo en `bg-sun` y el texto del pie actualizarse en vivo sin poder modificarlo.
- [ ] Un jugador que entra al lobby después de que el anfitrión cambió a `1 vez` o `2 veces` ve ese valor seleccionado al entrar (no `3 veces`).
- [ ] Si el anfitrión cambia el ajuste en el lobby y luego sale, el nuevo anfitrión conserva el ajuste elegido y cualquier jugador que se una después también recibe ese valor.
- [ ] Con `1 vez` seleccionado y 3 jugadores, la partida termina tras 3 turnos (1 dibujo por jugador), mostrando `Ronda 1 de 1`, `0/1 dibujo` / `1/1 dibujo` en espera y `Fin de la partida · 1 ronda` en el podio.
- [ ] Con `2 veces` seleccionado y 3 jugadores, la partida termina tras 6 turnos (2 dibujos por jugador) y el podio muestra `Fin de la partida · 2 rondas`.
- [ ] Al pulsar «Jugar otra vez» desde el podio (SPEC 11), la revancha comienza con el mismo número de rondas configurado en la partida anterior, incluso si cambió el anfitrión durante la partida.
- [ ] Al pulsar «Volver al lobby» desde el podio, el lobby conserva seleccionado el número de rondas configurado.
- [ ] En una partida de `2` rondas, un jugador que entra a mitad de partida (SPEC 14) cuando los conectados llevan `[1, 1, 0]` dibujos arranca en `1/2 dibujos` y dibuja exactamente `1` vez; si llevan `[2, 2, 1]`, arranca en `2/2 dibujos`, adivina el último turno y juega las `2` rondas en la revancha.
- [ ] En una partida de `1` ronda, un jugador que entra a mitad de partida cuando los conectados llevan `[0, 0, 1]` arranca en `0/1 dibujo` y dibuja `1` vez; si llevan `[1, 1, 0]`, arranca en `1/1 dibujo` y no añade un turno extra.
- [ ] En `HowToPlaySheet` (`?preview=7`), ninguna frase asume 3 rondas fijas y «Si creas la sala (anfitrión)» menciona que se eligen duración del turno y cuántas veces dibuja cada jugador.
- [ ] `?preview=2` permite cambiar entre `1 vez`, `2 veces` y `3 veces` actualizando el pie en vivo, y `?preview=2&invitado=1` muestra el lobby en modo invitado sin errores en consola.
- [ ] Crear una sala nueva en otra pestaña o tras salir no guarda ni lee ninguna clave nueva en `localStorage`.

## Decisiones

- **Sí:** ofrecer `1`, `2` o `3` dibujos por jugador con `3` por defecto. Elegido por el usuario: replica la fila de 3 botones de «Tiempo por turno», mantiene el comportamiento actual por defecto y resuelve partidas largas de 8–12 jugadores con 1 o 2 rondas.
- **No:** incluir `4` rondas o cambiar el valor por defecto a `2`. Descartado por el usuario.
- **Sí:** bloque hermano «Dibujos por jugador» debajo de «Tiempo por turno» con botones `1 vez` / `2 veces` / `3 veces` y pie actual adaptado en singular/plural. Elegido por el usuario: coherencia visual y mínima fricción en el lobby.
- **No:** diseño en dos columnas compactas ni contador estimado de turnos totales en el pie. Descartado por el usuario.
- **Sí:** mantener el ajuste solo en memoria por sala (sin `localStorage`), conservándolo en revanchas, vuelta al lobby y relevo de anfitrión. Elegido por el usuario: mismo modelo que «Tiempo por turno».
- **No:** persistir la última selección en `localStorage` ni ajustarla automáticamente según el número de jugadores. Descartado por el usuario.
- **Sí:** reutilizar `room:settings` enviando siempre `turnDuration` y `totalRounds` juntos, y publicar ambos en el `PresencePayload` del anfitrión (incluyendo relevos). Evita nuevos tipos de evento, mantiene retrocompatibilidad y corrige el caso de relevo de anfitrión en el lobby.
- **Sí:** actualizar solo textos cualitativos y el pie de foto en `HowToPlaySheet` sin regenerar `empezar.webp`. Elegido por el usuario: sigue SPEC 03 y evita generar activos binarios en esta spec.
- **No:** regenerar `src/assets/help/empezar.webp`. Descartado por el usuario.
- **Sí:** hacer el selector interactivo en `?preview=2` y añadir `&invitado=1`. Elegido por el usuario: permite revisar ambos roles y los textos en singular/plural sin configurar Supabase.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El anfitrión toca duración y rondas muy rápido y la segunda llamada lee un estado anterior de React | Actualizar `stateRef.current` y `myPresenceRef.current` síncronamente dentro de `updateLobbySettings` antes de `await channel.track(...)`. |
| Un cliente con versión anterior aún desplegada recibe `room:settings` o envía `room:settings` sin `totalRounds` | `room:settings` conserva `turnDuration` obligatorio y `totalRounds` opcional; al recibir sin `totalRounds` se mantiene el valor actual. |
| Un invitado hereda el rol de anfitrión en el lobby y entra alguien nuevo antes de actualizar su presencia | `handlePresenceSync` re-publica de inmediato `turnDuration` y `totalRounds` en el `PresencePayload` del nuevo anfitrión; además `game:start` siempre envía ambos valores como fuente definitiva al iniciar. |
| Un jugador que entró a mitad de partida (SPEC 14) hereda el rol de anfitrión en el podio y lanza la revancha | `joinRoom` y `rejoinRoom` copian `response.gameStartConfig.totalRounds` a `RoomState.totalRounds`, por lo que `startGame` conserva las rondas configuradas. |

## Qué **no** entra en esta spec

- Cambiar el número de rondas o la duración del turno desde el podio (`ResultsScreen`).
- Configurar otras reglas nuevas en el lobby (categorías de palabras, pistas, puntuación).
- Menú de sala en partida y mejoras de reconexión.
- Persistir la preferencia de rondas en `localStorage` o ajustarla automáticamente según los jugadores conectados.
- Regenerar la captura `src/assets/help/empezar.webp`.
- Permitir más de 3 rondas o números arbitrarios.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
