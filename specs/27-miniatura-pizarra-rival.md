# SPEC 27 — Miniatura en vivo de la pizarra rival

> **Estado:** Implementado
> **Depende de:** SPEC 05, SPEC 07, SPEC 12, SPEC 13, SPEC 16, SPEC 17, SPEC 20, SPEC 26
> **Fecha:** 2026-12-26
> **Objetivo:** Mostrar en la esquina inferior derecha de la pizarra una miniatura plegable en vivo del lienzo del equipo contrario durante las partidas por equipos, reutilizando el renderizado y la sincronización de trazos existentes sin bloquear el dibujo ni el teclado móvil.

## Por qué existe esta spec

En el modo por equipos definido en SPEC 26, ambos equipos dibujan en paralelo la misma palabra y compiten por adivinarla primero, pero cada cliente solo renderiza los trazos de su propio equipo. Añadir una vista pequeña en vivo de la pizarra rival convierte esa carrera paralela en algo visible para todos —tanto dibujantes como adivinadores—, aumentando la tensión competitiva sin revelar el chat rival.

En pantallas móviles pequeñas (`360–390 px`), cualquier superposición sobre el lienzo puede estorbar al trazar en esa esquina o chocar con el teclado móvil (SPEC 13), la pizarra a ancho completo (SPEC 16) y la tarjeta de fin de turno (SPEC 12). Esta spec concreta la ubicación, el plegado con un toque, el comportamiento no intrusivo al dibujar o escribir y la sincronización independiente de trazos rivales apoyándose en los eventos `draw:*`, `turn:sync` y `turn:sync_request` ya etiquetados con `teamId` en SPEC 26.

## Alcance

**Dentro:**

- **Componente reutilizable de miniatura rival (`src/components/RivalBoardPip.tsx`):**
  - Renderiza en vivo un arreglo `strokes: DrawStroke[]` del equipo contrario usando `createCanvasLayerCache` y `renderCanvasFrame` de `src/lib/canvas.ts` (SPEC 20), con `ResizeObserver` y composición acotada a `requestAnimationFrame` (idéntico al suavizado cuadrático de la pizarra principal).
  - **Estado desplegado:** tarjeta compacta tipo pegatina con el marco del color del equipo contrario (`TEAM_META[teamId].bgClass` de `src/lib/teams.ts`: `bg-sky` para Azul, `bg-pink` para Rosa), contorno `border-2 border-ink`, sombra dura pequeña (`shadow-[2px_3px_0_var(--color-ink)]`), cabecera micro con la etiqueta corta del equipo (`Azul` / `Rosa`) e icono de plegar, y lienzo interior blanco `bg-paper` en proporción `1,06:1` con contorno `border border-ink`.
  - **Estado vacío inicial:** mientras `strokes.length === 0`, muestra el lienzo blanco con micro-texto discreto `Esperando…` (`text-muted`, `pointer-events-none`) centrado hasta recibir el primer trazo rival.
  - **Estado plegado:** un toque sobre la miniatura la minimiza a una píldora compacta del color del equipo rival (`border-2 border-ink`, sombra dura pequeña, icono de ojo + `Azul` / `Rosa`) anclada en la misma esquina inferior derecha; tocar la píldora la vuelve a desplegar al instante con el dibujo rival actualizado. Mientras está plegada, el `<canvas>` no se monta para evitar trabajo de renderizado innecesario.
  - **Protección táctil y de foco:** todo el control es un único `<button type="button">` con `aria-expanded` y `aria-label` descriptivo; usa `onPointerDown={(e) => e.stopPropagation()}` para no iniciar trazos en `DrawerCanvasScreen` y `onMouseDown={(e) => e.preventDefault()}` para no robar el foco al campo de respuesta ni cerrar el teclado móvil en `GuesserScreen`.
  - **Modo translúcido al dibujar (`dimmed`):** cuando el dibujante mantiene un trazo activo sobre su propio lienzo, la miniatura baja su opacidad (`opacity-35`) y aplica `pointer-events-none` para no cortar ni ocultar el trazo si el dedo cruza la esquina inferior derecha.
  - **Modo compacto (`compact`):** reduce anchura, padding y tipografía cuando el teclado móvil está abierto en `GuesserScreen` (SPEC 13), limitando también su altura en función del contenedor (`cqh`) para conservar la proporción `1,06:1` sin recortarse en pizarras bajas.
  - **Bloqueo en `reveal` (`locked`):** deshabilita el botón de plegar/desplegar mientras el turno está congelado.
- **Integración en la pantalla de quien dibuja (`src/components/DrawerCanvasScreen.tsx`):**
  - Acepta props opcionales `rivalTeamId?: TeamId`, `rivalLiveStrokes?: DrawStroke[]`, `rivalPipCollapsed?: boolean` y `onToggleRivalPip?: () => void`.
  - Solo renderiza `RivalBoardPip` cuando `rivalTeamId` está definido (en modo individual no aparece nada).
  - Monta `RivalBoardPip` dentro del lienzo blanco (`containerRef`, añadiendo `[container-type:inline-size]` sin usar `container-type: size` para no romper `aspect-[1.06/1]`), anclado en `absolute bottom-2 right-2 z-10`, por encima del `<canvas>` y por debajo de `TurnAnnouncement` (`z-20`).
  - Pasa `dimmed={hasActiveStroke && !locked}` y `locked={locked}`. Al ser un hermano DOM del `<canvas>`, nunca aparece en `canvas.toDataURL` (`onCanvasSnapshot` / `onViewAsGuesser`).
  - Tocar la miniatura desarma la confirmación de «Limpiar lienzo» (`disarmClear()`) si estaba armada.
- **Integración en la pantalla de quien adivina (`src/components/GuesserScreen.tsx`):**
  - Acepta las mismas props opcionales `rivalTeamId`, `rivalLiveStrokes`, `rivalPipCollapsed` y `onToggleRivalPip`.
  - Monta `RivalBoardPip` dentro del marco exterior `<section>` a ancho completo de SPEC 16 (no dentro del `containerRef` interno `1,06:1`), anclado en `absolute bottom-2 right-2 z-10`, por debajo de `TurnAnnouncement` (`z-20`). Así, cuando falta altura (teclado móvil abierto o historial «Ver todos»), la miniatura aprovecha la franja blanca derecha generada por SPEC 16 en lugar de tapar el dibujo centrado.
  - Pasa `compact={keyboardUi}` y `locked={locked}`.
- **Orden de capas en revelación (`src/components/TurnAnnouncement.tsx`):**
  - Añadir `z-20` al contenedor raíz de `TurnAnnouncement` para garantizar en ambas pantallas que el velo translúcido y la tarjeta de resultado cubran la miniatura congelada durante `reveal`.
- **Sincronización y recuperación de trazos rivales (`src/components/GameFlow.tsx`):**
  - Sin cambios en el protocolo de red de SPEC 26: reutiliza los eventos `draw:stroke_start`, `draw:stroke_points`, `draw:undo`, `draw:clear`, `turn:sync` y `turn:sync_request` etiquetados con `teamId`.
  - Mantiene `rivalLiveStrokes`, `rivalLiveStrokeIdsRef` y `lastRivalSyncRequestRef` (con throttle independiente de `SYNC_REQUEST_THROTTLE_MS` = `2000` ms) y el estado `rivalPipCollapsed` en memoria durante toda la partida actual (se reinicia a `false` automáticamente al remontar `GameFlow` en una partida nueva o revancha por `gameStartConfig.startedAt`).
  - En modo equipos (`isTeamMode && myTeam`), calcula `opposingTeam = getOpposingTeam(myTeam)` y enruta a `rivalLiveStrokes` los eventos `draw:*` y `turn:sync` cuyo `teamId === opposingTeam` durante `phase === 'drawing'` y `event.turnIndex === current.turnIndex` —tanto si el jugador local es adivinador como si es el dibujante de su propio equipo.
  - Un `turn:sync` del equipo contrario **nunca** modifica `phase`, `turnIndex`, `round`, `drawerId`, `teamDrawers`, `secretWord`, `drawingSecondsLeft` ni `liveStrokes` propios; solo actualiza `rivalLiveStrokes` (cuando llega un snapshot `strokes` dirigido al jugador o broadcast) o dispara `requestRivalSync(event.turnIndex)` si `event.strokeCount !== rivalLiveStrokeIdsRef.current.length`.
  - Si llega un `draw:stroke_points` del equipo rival para un `strokeId` desconocido, solicita `requestRivalSync(event.turnIndex)`.
  - Al responder `turn:sync_request`, el dibujante activo de `myTeam` atiende cualquier solicitud con `event.teamId === myTeam` (sin restringir por equipo del solicitante), devolviendo `turn:sync` dirigido (`targetId: event.requesterId`, `teamId: myTeam`, `strokes`).
  - **Vuelta a primer plano y reconexión (SPEC 05 / SPEC 17):**
    - En `visibilitychange` (`visible`) y `online`, en modo equipos tanto los adivinadores como el dibujante activo solicitan `requestRivalSync(current.turnIndex, true)` si `phase === 'drawing'`.
    - Al adoptar `game:state` en `phase === 'drawing'` durante una reconexión, tanto el adivinador como el dibujante que retoma su lienzo llaman a `requestRivalSync(event.turnIndex, true)` para poblar la miniatura rival de inmediato.
  - En `reveal`, ignora eventos `draw:*` y `turn:sync` rivales para mantener congelada la miniatura igual que la pizarra principal; limpia `rivalLiveStrokes` y `rivalLiveStrokeIdsRef` al empezar cada turno (`team-intro` → `drawing`, `turn:next`), al terminar la partida (`game:finish`) y al cambiar de turno por `game:state`.
- **Vista previa (`src/App.tsx`), ayuda (`src/components/HowToPlaySheet.tsx`) y documentación (`CLAUDE.md`):**
  - En `PreviewRouter` (`src/App.tsx`), definir `PREVIEW_RIVAL_STROKES: DrawStroke[]` (un dibujo de ejemplo sencillo en coordenadas normalizadas `[0, 1]`, distinto a la jirafa principal) y estado `rivalPipCollapsed` compartido entre pantallas de vista previa; pasarlo automáticamente a `DrawerCanvasScreen` (`?preview=4&equipos=1`) y `GuesserScreen` (`?preview=5&equipos=1`) con `rivalTeamId={getOpposingTeam(previewTeam)}`, compatible con `&equipo=azul|rosa`, `&teclado=1` y `&anuncio=acierto|tiempo`.
  - En `HowToPlaySheet.tsx`, añadir una mención breve dentro de la sección «Modo por equipos» explicando que en la esquina de la pizarra se puede ver en vivo el dibujo del equipo rival y ocultarlo con un toque (sin tocar las capturas `.webp`).
  - Actualizar `CLAUDE.md` documentando `RivalBoardPip`, la sincronización paralela de trazos rivales y la vista previa.

**Fuera de alcance (para futuras specs):**

- Configuración de equipos en `LobbyScreen`, asignación aleatoria, `TeamIntroScreen`, lógica de turnos, chat separado por equipo y borde principal del color del equipo (cubiertos en SPEC 26).
- Ampliar la pizarra rival a pantalla completa o en un modal al tocarla.
- Arrastrar o mover la miniatura a otras esquinas de la pizarra.
- Mostrar el nombre del dibujante contrario, avisos de acierto/«¡casi!» o mensajes del chat rival dentro de la miniatura.
- Mostrar la miniatura en modo individual (`gameMode === 'classic'`).
- Persistir la preferencia plegada/desplegada en `localStorage` entre partidas.
- Cambios en el protocolo de eventos de `src/types/room.ts` o en las funciones de renderizado de `src/lib/canvas.ts`.
- Regenerar capturas `.webp` en `src/assets/help/`.

## Modelo de datos

Esta funcionalidad **no introduce nuevos tipos ni eventos de red** en `src/types/room.ts` ni nuevas constantes globales en `src/lib/constants.ts`: reutiliza `TeamId` y `getOpposingTeam` / `TEAM_META` de SPEC 26 (`src/lib/teams.ts`), `DrawStroke` y los campos `teamId?: TeamId` ya presentes en `draw:*`, `turn:sync` y `turn:sync_request`, y las utilidades de `src/lib/canvas.ts` (SPEC 20).

```ts
// src/components/RivalBoardPip.tsx (nuevo componente)
export interface RivalBoardPipProps {
  /** Equipo contrario que se muestra en la miniatura (`blue` o `pink`). */
  teamId: TeamId;
  /** Trazos en vivo del equipo contrario en coordenadas normalizadas [0, 1]. */
  strokes: DrawStroke[];
  /** True cuando el usuario minimizó la miniatura a su píldora compacta. */
  collapsed: boolean;
  /** Alterna entre vista desplegada y píldora compacta. */
  onToggleCollapsed: () => void;
  /** Modo compacto para GuesserScreen con el teclado móvil abierto (SPEC 13). */
  compact?: boolean;
  /** Modo translúcido no bloqueante mientras el dibujante mantiene un trazo activo. */
  dimmed?: boolean;
  /** Fase `reveal`: congela la miniatura y deshabilita el botón de plegado. */
  locked?: boolean;
}
```

```ts
// Props opcionales añadidas a DrawerCanvasScreenProps y GuesserScreenProps
interface RivalBoardProps {
  rivalTeamId?: TeamId;
  rivalLiveStrokes?: DrawStroke[];
  rivalPipCollapsed?: boolean;
  onToggleRivalPip?: () => void;
}
```

```ts
// Estado y refs nuevos en src/components/GameFlow.tsx (solo activos en modo equipos)
const [rivalLiveStrokes, setRivalLiveStrokes] = useState<DrawStroke[]>([]);
const [rivalPipCollapsed, setRivalPipCollapsed] = useState<boolean>(false);
const rivalLiveStrokeIdsRef = useRef<string[]>([]);
const lastRivalSyncRequestRef = useRef<number>(0);
```

Convenciones:

- La anchura desplegada de `RivalBoardPip` es relativa al contenedor de la pizarra: `w-[clamp(86px,27cqw,112px)]` en modo normal y `w-[clamp(64px,min(21cqw,calc((100cqh-34px)*1.06)),88px)]` en modo compacto (`compact === true`, dentro del `<section>` con `[container-type:size]` de `GuesserScreen`), preservando siempre la proporción `1,06:1` en el lienzo interno sin recortarse en altura.
- `RivalBoardPip` vive en `z-10` dentro del marco de la pizarra y `TurnAnnouncement` en `z-20`, ambos por debajo de `RoomMenuSheet` (`z-50`), `ConnectionBanner` (`z-55`) y `ExitConfirmDialog` (`z-60`).
- El estado `rivalPipCollapsed` vive únicamente en memoria dentro de `GameFlow` (sin `localStorage`), persiste entre turnos de la misma partida y vuelve a `false` en cada nueva partida o revancha.
- Los nombres `RivalBoardPip`, `RivalBoardPipProps`, `rivalTeamId`, `rivalLiveStrokes`, `rivalPipCollapsed`, `onToggleRivalPip` y `PREVIEW_RIVAL_STROKES` son propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Crear `src/components/RivalBoardPip.tsx` y fijar `z-20` en `src/components/TurnAnnouncement.tsx`.**
   - Implementar `RivalBoardPip` reutilizando `createCanvasLayerCache` y `renderCanvasFrame` de `src/lib/canvas.ts` (caché offscreen para `strokes.slice(0, -1)` + último trazo superpuesto en `requestAnimationFrame` y `ResizeObserver` sobre el contenedor `1,06:1` interno).
   - Estilizar estado desplegado (marco `TEAM_META[teamId].bgClass`, `border-2 border-ink`, micro-etiqueta `Azul` / `Rosa`, lienzo `bg-paper` con texto `Esperando…` cuando `strokes.length === 0`) y estado plegado (píldora compacta del color rival con icono de ojo + `Azul` / `Rosa`), soportando `compact`, `dimmed` (`opacity-35 pointer-events-none`) y `locked`, con `onPointerDown={(e) => e.stopPropagation()}` y `onMouseDown={(e) => e.preventDefault()}`.
   - Añadir `z-20` al contenedor raíz de `src/components/TurnAnnouncement.tsx`.
   - Verificación: `pnpm build` pasa sin errores.
2. **Integrar `RivalBoardPip` en `src/components/DrawerCanvasScreen.tsx`.**
   - Añadir props opcionales `rivalTeamId`, `rivalLiveStrokes`, `rivalPipCollapsed` y `onToggleRivalPip`.
   - Añadir `[container-type:inline-size]` al `containerRef` interior del lienzo (preservando `aspect-[1.06/1]`).
   - Renderizar `<RivalBoardPip>` en `absolute bottom-2 right-2 z-10` cuando `rivalTeamId` está presente, pasando `dimmed={hasActiveStroke && !locked}`, `locked={locked}` y un wrapper de `onToggleRivalPip` que también llame a `disarmClear()`.
   - Verificación: `pnpm build` pasa; en modo individual (sin `rivalTeamId`) no se renderiza ningún nodo adicional.
3. **Integrar `RivalBoardPip` en `src/components/GuesserScreen.tsx`.**
   - Añadir props opcionales `rivalTeamId`, `rivalLiveStrokes`, `rivalPipCollapsed` y `onToggleRivalPip`.
   - Renderizar `<RivalBoardPip>` dentro del `<section>` exterior a ancho completo (SPEC 16), en `absolute bottom-2 right-2 z-10` antes de `TurnAnnouncement`, pasando `compact={keyboardUi}` y `locked={locked}`.
   - Verificación: `pnpm build` pasa; en modo individual no cambia nada.
4. **Conectar la sincronización en vivo y recuperación de trazos rivales en `src/components/GameFlow.tsx`.**
   - Añadir `rivalLiveStrokes`, `rivalPipCollapsed`, `rivalLiveStrokeIdsRef`, `lastRivalSyncRequestRef` y `requestRivalSync(forTurnIndex, force)` enviando `turn:sync_request` con `teamId: opposingTeam`.
   - Verificar que el handler de `turn:sync_request` del dibujante responda a cualquier jugador que solicite `event.teamId === myTeam`.
   - Enrutar `draw:stroke_start`, `draw:stroke_points`, `draw:undo`, `draw:clear` y `turn:sync` con `event.teamId === opposingTeam` hacia `rivalLiveStrokes` (solo en `phase === 'drawing'` y mismo `turnIndex`, deduplicando `strokeId` en `draw:stroke_start`, disparando `requestRivalSync` ante `strokeId` faltante o discrepancia en `strokeCount`, y sin tocar nunca reloj, fase ni `liveStrokes` propios).
   - Limpiar `rivalLiveStrokes` y `rivalLiveStrokeIdsRef` al iniciar cada turno, en `turn:next`, `game:finish` y cambios de turno en `game:state`.
   - Disparar `requestRivalSync(turnIndex, true)` al volver a primer plano (`visibilitychange` / `online`) en modo equipos para ambos roles (dibujante y adivinador), y al adoptar `game:state` en `phase === 'drawing'` durante una reconexión.
   - Pasar `rivalTeamId`, `rivalLiveStrokes`, `rivalPipCollapsed` y `onToggleRivalPip` a `DrawerCanvasScreen` y `GuesserScreen` cuando `isTeamMode && opposingTeam`.
   - Verificación: `pnpm build` pasa; en una partida real de 4 pestañas en modo equipos, comprobar que ambos dibujantes y ambos adivinadores ven en vivo los trazos, deshacer y limpiar del equipo contrario, que plegar la miniatura se mantiene al pasar al siguiente turno y que recargar una pestaña recupera ambos lienzos.
5. **Conectar vista previa (`src/App.tsx`), ayuda (`src/components/HowToPlaySheet.tsx`) y documentación (`CLAUDE.md`).**
   - En `PreviewRouter` (`src/App.tsx`), añadir `PREVIEW_RIVAL_STROKES: DrawStroke[]` y estado `rivalPipCollapsed` para mostrar la miniatura rival interactiva automáticamente en `?preview=4&equipos=1` y `?preview=5&equipos=1` (respetando `&equipo=azul|rosa`, `&teclado=1` y `&anuncio=acierto|tiempo`).
   - En `src/components/HowToPlaySheet.tsx`, añadir una mención breve dentro de «Modo por equipos» sobre la miniatura en vivo del equipo contrario plegable con un toque (sin modificar `.webp`).
   - Documentar `RivalBoardPip` y la sincronización de trazos rivales en `CLAUDE.md`.
   - Verificación: `pnpm build` pasa; revisar visualmente en `360 px` y `390 px` todas las combinaciones de vista previa (`?preview=4&equipos=1`, `?preview=5&equipos=1`, `&equipo=rosa`, `&teclado=1`, `&anuncio=acierto`, `&anuncio=tiempo`) sin errores de consola.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En modo individual (`gameMode === 'classic'`), ni `DrawerCanvasScreen` ni `GuesserScreen` muestran la miniatura rival ni emiten solicitudes `turn:sync_request` adicionales.
- [ ] En una partida por equipos (`gameMode === 'teams'`), tanto los dos dibujantes (`DrawerCanvasScreen`) como los adivinadores (`GuesserScreen`) ven la miniatura del equipo contrario en la esquina inferior derecha de la pizarra.
- [ ] Un jugador del Equipo Azul ve la miniatura con marco rosa (`bg-pink`, etiqueta `Rosa`) mostrando los trazos del dibujante rosa, y un jugador del Equipo Rosa ve la miniatura con marco azul (`bg-sky`, etiqueta `Azul`) mostrando los trazos del dibujante azul.
- [ ] Antes de que el dibujante rival haga su primer trazo del turno, la miniatura muestra fondo blanco con el texto centrado `Esperando…`; al llegar el primer trazo, desaparece el texto y se dibujan en vivo trazos, «Deshacer» y «Limpiar lienzo» con el mismo suavizado cuadrático de SPEC 20.
- [ ] Tocar la miniatura la minimiza a una píldora compacta del color rival (`Azul` / `Rosa`) en la esquina inferior derecha; tocar la píldora la vuelve a desplegar mostrando inmediatamente el estado actual del dibujo rival.
- [ ] Si un jugador minimiza (o despliega) la miniatura en un turno, esa preferencia se conserva en los siguientes turnos de la misma partida y vuelve a mostrarse desplegada al empezar una nueva partida o revancha.
- [ ] En `DrawerCanvasScreen`, tocar la miniatura para plegarla o desplegarla no crea ningún trazo accidental en el lienzo propio y desarma «Limpiar lienzo» si estaba armado.
- [ ] En `DrawerCanvasScreen`, mientras el dibujante mantiene un trazo activo sobre su pizarra, la miniatura baja su opacidad (`opacity-35`) y pasa a `pointer-events-none` para que el trazo pueda atravesar la esquina inferior derecha sin interrumpirse ni quedar tapado; además, las capturas `toDataURL` del lienzo nunca incluyen la miniatura.
- [ ] En `GuesserScreen` con el teclado móvil abierto (SPEC 13, o `?preview=5&equipos=1&teclado=1` en `375×380 px`), la miniatura sigue visible en formato compacto en la esquina inferior derecha del marco ancho (SPEC 16) sin recortarse verticalmente, y tocarla para plegarla o desplegarla no cierra el teclado ni quita el foco del campo de respuesta.
- [ ] Al entrar en `reveal` (`word_guessed` o `time_up`), la miniatura congela sus trazos, deshabilita el plegado y queda visualmente por debajo del velo y la tarjeta de `TurnAnnouncement` (`z-20`).
- [ ] Al terminar un turno y pasar al siguiente (`turn:next`), el lienzo de la miniatura rival se limpia a cero y vuelve al estado `Esperando…`.
- [ ] Si un jugador (dibujante o adivinador) pierde un paquete de trazo rival, vuelve de segundo plano (`visibilitychange` / `online`) o recarga y se reconecta a mitad de turno (SPEC 05 / SPEC 17), recibe un snapshot `turn:sync` del dibujante contrario y la miniatura se actualiza completa sin alterar el reloj, la fase ni la pizarra del propio equipo.
- [ ] `HowToPlaySheet` menciona brevemente la miniatura rival dentro de «Modo por equipos» sin modificar ningún `.webp`.
- [ ] Las vistas previas `?preview=4&equipos=1` y `?preview=5&equipos=1` (incluyendo `&equipo=rosa`, `&teclado=1`, `&anuncio=acierto` y `&anuncio=tiempo`) muestran la miniatura rival con trazos de ejemplo y plegado interactivo sin errores de consola en `360 px` y `390 px`.

## Decisiones

- **Sí:** ubicar la miniatura en la esquina inferior derecha dentro del marco de la pizarra, visible tanto en `DrawerCanvasScreen` como en `GuesserScreen`. Elegido por el usuario: despeja la parte superior del dibujo, queda separada de la fila de herramientas por la paleta de colores en `DrawerCanvasScreen` y, en `GuesserScreen`, aprovecha la franja blanca derecha de SPEC 16 cuando falta altura.
- **No:** ubicarla en la esquina superior derecha (tapa la parte alta de muchos dibujos), ocultarla para el dibujante o fijarla fuera de la pizarra sobre el viewport. Descartado por el usuario.
- **Sí:** plegable con un toque a una píldora compacta y translúcida (`pointer-events-none`) mientras el dibujante mantiene un trazo activo. Elegido por el usuario: resuelve sin complejidad el conflicto táctil de dibujar en la esquina inferior derecha.
- **No:** solo lectura pasiva sin opción de ocultarla, overlay ampliable a pantalla grande o arrastre entre esquinas. Descartado por el usuario.
- **Sí:** mantenerla visible en formato más compacto con el teclado móvil abierto en `GuesserScreen` y congelada debajo de `TurnAnnouncement` durante `reveal`. Elegido por el usuario: conserva la visibilidad competitiva incluso al escribir, sin quitar protagonismo al anuncio final del turno.
- **No:** ocultarla automáticamente al abrir el teclado o durante `reveal`. Descartado por el usuario.
- **Sí:** marco compacto del color del equipo rival (`sky` / `pink`) con contorno `ink`, etiqueta corta (`Azul` / `Rosa`) y micro-texto `Esperando…` antes del primer trazo. Elegido por el usuario: identifica al instante qué pizarra se está viendo usando el sistema visual de SPEC 26 y `design/system.md`.
- **No:** omitir la etiqueta de equipo, mostrar el nombre del dibujante contrario o dejar el lienzo completamente en blanco sin indicación inicial. Descartado por el usuario.
- **Sí:** recuperación completa reutilizando `turn:sync` y `turn:sync_request` con el `teamId` rival y throttle propio, sin alterar reloj ni fase local. Elegido por el usuario: garantiza la misma fiabilidad que SPEC 20 ante paquetes perdidos, cambios de pestaña y reconexiones sin añadir eventos nuevos al protocolo.
- **No:** limitarse a trazos incrementales `draw:*` sin recuperación por snapshot. Descartado por el usuario.
- **Sí:** conservar el estado plegado/desplegado en memoria durante toda la partida actual (`GameFlow`) y reiniciarlo al comenzar nueva partida o revancha. Elegido por el usuario: evita que la miniatura vuelva a abrirse en cada turno si el jugador la ocultó, sin añadir claves en `localStorage`.
- **No:** reiniciar el estado en cada turno o guardarlo en `localStorage`. Descartado por el usuario.
- **Sí:** usar `[container-type:inline-size]` (no `size`) en `containerRef` de `DrawerCanvasScreen` para soportar `cqw` sin colapsar la altura intrínseca de `aspect-[1.06/1]`, mientras `GuesserScreen` aprovecha su `[container-type:size]` existente para acotar también la altura en modo compacto.
- **Sí:** mostrarla automáticamente en `?preview=4&equipos=1` y `?preview=5&equipos=1` con trazos reales `DrawStroke[]` de ejemplo y añadir mención breve en `HowToPlaySheet`. Elegido por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| SPEC 26 sigue en estado `Borrador` y aporta `src/lib/teams.ts`, los campos `teamId` del protocolo y la estructura de modo equipos en `GameFlow` / `PreviewRouter` | Implementar y verificar SPEC 26 antes de ejecutar `/spec-impl` sobre esta spec; no duplicar tipos ni utilidades de equipos aquí. |
| Usar `container-type: size` en `containerRef` de `DrawerCanvasScreen` colapsaría la altura de `aspect-[1.06/1]` a `0 px` | Aplicar `[container-type:inline-size]` en `DrawerCanvasScreen` (solo eje horizontal `cqw`) y reservar las expresiones con `cqh` únicamente para el modo `compact` dentro de `GuesserScreen` (`[container-type:size]`). |
| Tocar la miniatura para plegarla mientras se escribe en `GuesserScreen` podría quitar el foco a `#guess-input` y cerrar el teclado móvil | Usar `onMouseDown={(e) => e.preventDefault()}` en el botón de `RivalBoardPip` (mismo patrón ya usado en «Enviar» de `GuesserScreen`). |
| Un `turn:sync` del equipo contrario podría sobrescribir el reloj, la fase o la pizarra del propio equipo si comparte ruta con el sync propio | Bifurcar explícitamente por `event.teamId === opposingTeam` antes de cualquier lógica de adopción de fase/reloj y retornar tras actualizar solo `rivalLiveStrokes` o disparar `requestRivalSync`. |
| Desfase de unos milisegundos al terminar `team-intro` hace que el primer `draw:stroke_start` rival llegue justo antes de entrar en `drawing` | Al llegar `draw:stroke_points` con `strokeId` desconocido o el primer heartbeat `turn:sync` (≤ 2,5 s) con `strokeCount` distinto, `requestRivalSync` solicita automáticamente el snapshot completo al dibujante rival. |
| Pizarra rival en `bg-pink` sobre `DrawerCanvasScreen` (fondo de página `pink`) o junto a borde `bg-sky` | La miniatura vive sobre el papel blanco (`bg-paper`) del lienzo con `border-2 border-ink` y sombra dura `ink`, por lo que ambos colores (`bg-sky` y `bg-pink`) mantienen alto contraste en todos los casos. |
| En una sala de 12 jugadores (6 por equipo), múltiples reconexiones simultáneas podrían generar ráfagas de `turn:sync_request` hacia ambos dibujantes | Cada cliente mantiene un throttle independiente (`SYNC_REQUEST_THROTTLE_MS = 2000` ms) para solicitudes rivales y el dibujante responde de forma puntual con `targetId` únicamente cuando se solicita. |

## Qué **no** entra en esta spec

- Configuración de equipos en `LobbyScreen`, reparto aleatorio, `TeamIntroScreen`, arbitraje de turnos, chat separado por equipo y borde principal de la pizarra (SPEC 26).
- Ampliación de la pizarra rival a tamaño completo o en un modal.
- Arrastre o cambio manual de esquina de la miniatura.
- Nombre del dibujante contrario o actividad del chat rival dentro de la miniatura.
- Uso de la miniatura en partidas individuales (`Individual`).
- Persistencia del estado plegado/desplegado en `localStorage`.
- Nuevos eventos o campos en `src/types/room.ts` o cambios en el suavizado de `src/lib/canvas.ts`.
- Regeneración de capturas `.webp` en `src/assets/help/`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
