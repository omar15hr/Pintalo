# SPEC 24 — Efectos de sonido sintetizados y botón de silencio

> **Estado:** Implementado
> **Depende de:** SPEC 05, SPEC 08, SPEC 09, SPEC 12
> **Fecha:** 2026-12-26
> **Objetivo:** Añadir efectos de sonido sintetizados con Web Audio API en los momentos clave de la partida —destacando el aviso cuando te toca dibujar— y un control visible de silencio guardado en `localStorage`, sin modificar el protocolo Realtime.

## Por qué existe esta spec

Hoy la partida transcurre en completo silencio. En grupos de 6 a 12 personas, quienes esperan su turno conversan o miran el móvil de reojo y es fácil perder la pantalla de «¡Te toca dibujar!» (agotando los 30 s de `SecretWordScreen` y perdiendo el turno por `word_timeout`) o pasar por alto una pista nueva, un «¡casi!» propio o el final de un turno.

Sintetizar efectos breves directamente con Web Audio API aporta feedback inmediato de party game sin añadir dependencias ni archivos de audio que descargar, manteniendo el control total del jugador mediante un botón de silencio visible en un toque y degradando en silencio si el navegador no soporta la API o bloquea la reproducción.

## Alcance

**Dentro:**

- **Constantes de audio (`src/lib/constants.ts`):**
  - Añadir `SOUND_STORAGE_KEY = 'pintalo:sound:v1'` y `COUNTDOWN_TICK_SECONDS = 5`.
- **Motor de síntesis Web Audio sin dependencias (`src/lib/sound.ts`):**
  - Detectar disponibilidad de `AudioContext` (o `webkitAudioContext`) con `isSoundSupported()`. Si no está disponible, todas las operaciones degradan a no-op silencioso sin lanzar excepciones.
  - Leer y guardar la preferencia de silencio en `localStorage` bajo `pintalo:sound:v1` (`'muted'` | `'on'`; por defecto activado, `muted = false`), envuelto en `try/catch` para modo privado o almacenamiento bloqueado.
  - Crear y reanudar el `AudioContext` de forma perezosa mediante `unlockSound()` en respuesta a gestos reales del usuario (`pointerdown` / `keydown` / clic en el botón de sonido).
  - **Protección contra ráfagas diferidas:** si al invocar `playSound(effect)` el `AudioContext` no existe o su `state !== 'running'`, descartar el sonido en silencio sin encolar ni programar osciladores pendientes (evita que sonidos atrasados se disparen de golpe en el siguiente toque).
  - Aplicar un pequeño enfriamiento por efecto (`80 ms`) para evitar duplicaciones accidentales (p. ej. en doble montaje de desarrollo o eventos muy próximos).
  - Sintetizar con osciladores (`OscillatorNode`) y envolventes suaves (`GainNode`, ataque rápido y caída exponencial sin clics, desconectando nodos en `onended`) los efectos del catálogo:
    1. **`your_turn` (destacado — «¡Te toca dibujar!»):** arpegio ascendente nítido de 3–4 notas (`triangle` + armónico suave, ~420 ms, volumen ligeramente más prominente ~`0.24`) para destacar claramente sobre el ruido de sala.
    2. **`hint_revealed` (pista de letra, SPEC 08):** toque suave y breve de 2 notas (~130 ms, ~`0.10`), solo para quienes adivinan.
    3. **`close_guess` («¡casi!» propio, SPEC 09):** doble pulso cálido ascendente (~140 ms, ~`0.13`), solo para el autor del intento.
    4. **`countdown_tick` (últimos 5 s):** tic-tac corto tipo madera/reloj (~45 ms, ~`0.09`) al bajar a `5, 4, 3, 2, 1`.
    5. **`word_guessed_own` (acierto propio o del dibujante, SPEC 12):** fanfarria brillante ascendente de 3–4 notas (~380 ms, ~`0.18`).
    6. **`word_guessed_other` (acierto de otro jugador, SPEC 12):** campanilla positiva más suave de 2 notas (~240 ms, ~`0.13`).
    7. **`time_up` (tiempo agotado o sin elegir palabra, SPEC 07 / SPEC 12):** tono descendente suave de 2 notas en onda `triangle` (~320 ms, ~`0.14`, nunca estridente).
    8. **`game_finish` (podio final):** fanfarria breve de cierre de partida (~600 ms, ~`0.18`).
    9. **`unmute_test` (confirmación al reactivar sonido):** tono mínimo y amable (~90 ms, ~`0.12`) que suena únicamente al pasar el botón de silenciado a activado.
- **Hook de estado y desbloqueo (`src/hooks/useSound.ts`):**
  - Exponer `SoundControls` (`supported`, `muted`, `toggleMuted`, `play`).
  - Registrar listeners globales (`pointerdown` y `keydown`, en captura y pasivos) mientras el `AudioContext` no esté en `'running'` para desbloquear audio en el primer gesto del usuario y retirarlos en cuanto quede activo.
  - Guardar el valor actualizado de `muted` en una ref para que `play` tenga referencia estable y los listeners de `GameFlow` no necesiten resuscribirse al silenciar o reactivar.
  - Al llamar a `toggleMuted()`:
    - de activo a silenciado (`false → true`): guarda `'muted'` y no emite sonido;
    - de silenciado a activo (`true → false`): guarda `'on'`, llama a `unlockSound()` de forma síncrona dentro del clic y reproduce `'unmute_test'` (tras asegurar el `AudioContext` activo).
  - Regla de visibilidad (`document.visibilityState === 'hidden'`): si la pestaña está oculta, `play` ignora todos los efectos excepto `'your_turn'`, que sí intenta sonar si el navegador lo permite.
- **Botón visible de silencio (`src/components/SoundToggleButton.tsx`):**
  - Si `!sound?.supported`, renderizar `null` (no mostrar un control inoperante cuando falta Web Audio).
  - Botón circular accesible con `type="button"`, `aria-label="Silenciar sonidos"`, `aria-pressed={muted}`, `title={muted ? 'Activar sonidos' : 'Silenciar sonidos'}` y foco visible coherente con `?` de `HomeScreen`.
  - Estética según `design/system.md` (sin colores hex fijos ni `tomato`):
    - activado (`muted === false`): `border-2 border-ink bg-paper text-ink hover:bg-sun` e icono SVG de altavoz con ondas;
    - silenciado (`muted === true`): `border-2 border-ink bg-disabled text-disabled-ink hover:bg-paper` e icono SVG de altavoz tachado.
  - Dos variantes de presentación: `'header'` (estándar para cabeceras y esquinas) y `'hud'` (añade `shadow-[3px_4px_0_var(--color-ink)]` para integrarse en la fila de píldoras de `GuesserScreen`).
- **Integración del botón en todas las pantallas:**
  - `HomeScreen`: a la izquierda del botón `?` dentro de un grupo superior derecho (`absolute top-4 right-4 flex items-center gap-2`).
  - `LobbyScreen`: en el hueco derecho de `<header>` (manteniendo el espaciador `h-11 w-11` si `!supported` para que `Sala de espera` siga centrado).
  - `SecretWordScreen`, `WaitingForWordScreen`, `TurnSummaryScreen`: a la derecha de la píldora del temporizador en `<header>`, con `min-w-0 truncate` en el texto de ronda.
  - `DrawerCanvasScreen`: a la derecha de `CountdownRing` en `<header>`.
  - `GuesserScreen`: con `variant="hud"` a la derecha de la píldora `Ronda X/Y` en `<header>`, ajustando el espaciado para caber en `360–390 px` y acompañar `offsetTop` cuando el teclado móvil está abierto (SPEC 13) sin restar altura al lienzo.
  - `RejoiningScreen` y `ResultsScreen`: en la esquina superior derecha (`absolute top-4 right-4` dentro de `<main className="relative ...">`, añadiendo `px-11` al `<header>` de `ResultsScreen`).
- **Disparo de sonidos desde `GameFlow` y `SecretWordScreen`:**
  - **`your_turn`:** al entrar en `phase === 'choosing'` siendo `isDrawer` (incluye el turno `0` al empezar partida, cualquier `turn:next` y entrar desde `rejoining` si el turno actual es `choosing` y te toca dibujar), deduplicado por `turnIndex`.
  - **`hint_revealed`:** durante `phase === 'drawing'` cuando `!isDrawer` y `revealedPositions.length` aumenta respecto al recuento anterior del mismo `turnIndex` (se inicializa al recuento actual al entrar en `drawing` para evitar disparos retroactivos tras `turn:sync` en reconexión).
  - **`close_guess`:** en `turn:guess` cuando `!event.isCorrect`, `event.playerId === currentPlayerId` e `isCloseGuess(event.text, current.secretWord)` es `true`.
  - **`countdown_tick`:**
    - en `GameFlow` durante `phase === 'drawing'` (para dibujante y adivinadores) al bajar `drawingSecondsLeft` a `5, 4, 3, 2, 1`, deduplicado por `(turnIndex, secondsLeft)` para evitar dobles tics si `turn:sync` ajusta el reloj;
    - en `SecretWordScreen` (solo dibujante eligiendo palabra) al bajar `secondsLeft` a `5, 4, 3, 2, 1`.
  - **`word_guessed_own` / `word_guessed_other`:** en `turn:end` (tras el guard `turnEndAppliedRef`) cuando `reason === 'word_guessed'` y existe `winner`: `'word_guessed_own'` si `winner.playerId === currentPlayerId || current.drawerId === currentPlayerId`; `'word_guessed_other'` para el resto.
  - **`time_up`:** en `turn:end` (tras `turnEndAppliedRef`) cuando `reason === 'time_up'` o `reason === 'word_timeout'`. Cuando `reason === 'drawer_left'`, no suena nada.
  - **`game_finish`:** en `game:finish` cuando se entra en `results` desde una fase distinta de `'rejoining'` y `'results'`.
  - **Supresión en `rejoining` (SPEC 05 / SPEC 14 / SPEC 17):** adoptar `game:state` o `turn:sync` a mitad de turno o en una partida ya terminada (`phase: 'results'`) nunca dispara sonidos retroactivos de pista, acierto, tiempo agotado ni podio.
  - **Sin sonido al confirmar palabra:** la transición `choosing → drawing` (`turn:word_selected`) permanece en silencio.
- **Modo vista previa (`PreviewRouter` en `src/App.tsx` y `GuesserScreen.tsx`) y documentación (`CLAUDE.md`):**
  - Montar `useSound()` en `PreviewRouter` y pasar `sound` a las pantallas `?preview=1`…`8` para probar el botón de silencio y el tono de confirmación de forma interactiva.
  - En el modo autónomo de `GuesserScreen` (`!onSubmitGuess`, `?preview=5`), reproducir `'word_guessed_own'` al acertar `jirafa` y `'close_guess'` en intentos cercanos.
  - No disparar sonido automático al cargar `?preview=4` o `?preview=5` con `&anuncio=acierto|tiempo`.
  - Actualizar `CLAUDE.md` documentando `src/lib/sound.ts`, `src/hooks/useSound.ts`, `SoundToggleButton`, `pintalo:sound:v1`, los eventos sonoros y el comportamiento en vista previa.

**Fuera de alcance (para futuras specs):**

- Música de fondo continua o ambiente en el lobby/partida.
- Vibración háptica (`navigator.vibrate`).
- Control deslizante de volumen, selección de temas sonoros o sonidos personalizables.
- Notificaciones del sistema (`Notification API`) o avisos push.
- Sonidos de interfaz genéricos (clics de botones, trazos de pincel, entrada/salida de jugadores en el lobby).
- Cambios en el protocolo Realtime (`src/types/room.ts` y `src/hooks/useRoom.ts`).
- Integración dentro de `RoomMenuSheet` (SPEC 19, aún en borrador).

## Modelo de datos

No se introducen eventos ni campos de red en `src/types/room.ts` ni cambios en `src/hooks/useRoom.ts`. Se añade una única clave de preferencia en `localStorage` y las interfaces locales del módulo de audio.

```ts
// src/lib/constants.ts (constantes añadidas)
export const SOUND_STORAGE_KEY = 'pintalo:sound:v1';
/** Últimos segundos con tic-tac sonoro en dibujo y elección de palabra (SPEC 24). */
export const COUNTDOWN_TICK_SECONDS = 5;
```

```ts
// src/lib/sound.ts (nuevo módulo puro Web Audio)
export type SoundEffect =
  | 'your_turn'
  | 'hint_revealed'
  | 'close_guess'
  | 'countdown_tick'
  | 'word_guessed_own'
  | 'word_guessed_other'
  | 'time_up'
  | 'game_finish'
  | 'unmute_test';

export function isSoundSupported(): boolean;
export function loadSoundMuted(): boolean;
export function saveSoundMuted(muted: boolean): void;
export function isSoundUnlocked(): boolean;
/** Crea/reanuda el AudioContext dentro de un gesto de usuario. Devuelve true si queda activo. */
export function unlockSound(): Promise<boolean>;
/** Reproduce un efecto sintetizado si el AudioContext está en estado 'running'; no-op si no. */
export function playSound(effect: SoundEffect): void;
```

```ts
// src/hooks/useSound.ts (nuevo hook)
export interface SoundControls {
  supported: boolean;
  muted: boolean;
  toggleMuted: () => void;
  play: (effect: SoundEffect) => void;
}

export function useSound(): SoundControls;
```

```ts
// src/components/SoundToggleButton.tsx (nuevo componente)
interface SoundToggleButtonProps {
  sound?: SoundControls;
  /** 'hud' añade la sombra de píldora para la cabecera de GuesserScreen. */
  variant?: 'header' | 'hud';
  /** 'md' (h-10 w-10, por defecto) o 'lg' (h-11 w-11, cabecera de LobbyScreen). */
  size?: 'md' | 'lg';
  className?: string;
}
```

```ts
// Prop opcional añadida a HomeScreen, LobbyScreen, GameFlow y las 7 pantallas de fase:
sound?: SoundControls;
```

Convenciones:

- Persistencia en `localStorage`: clave `pintalo:sound:v1` con valores `'on'` o `'muted'`. Cualquier valor ausente o desconocido se interpreta como `'on'` (`muted = false`).
- `AudioContext` es un singleton perezoso a nivel de módulo en `src/lib/sound.ts` (con respaldo `webkitAudioContext` para Safari antiguos). Nunca se instancia antes de un gesto del usuario o de `unlockSound()`.
- `play` en `useSound` comprueba en orden: `supported`, `!mutedRef.current`, y que la pestaña esté visible (`document.visibilityState === 'visible'` o `effect === 'your_turn'`).
- Al reactivar desde silenciado (`toggleMuted` de `true` a `false`), `unlockSound()` se ejecuta en el mismo clic y, en cuanto la promesa resuelve con `true` (o inmediatamente si ya estaba `'running'`), reproduce `'unmute_test'` verificando que el usuario no haya vuelto a silenciar antes de sonar.
- Los nombres `SOUND_STORAGE_KEY`, `COUNTDOWN_TICK_SECONDS`, `src/lib/sound.ts`, `SoundEffect`, `isSoundSupported`, `loadSoundMuted`, `saveSoundMuted`, `isSoundUnlocked`, `unlockSound`, `playSound`, `src/hooks/useSound.ts`, `SoundControls`, `useSound` y `SoundToggleButton` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y motor de síntesis Web Audio (`src/lib/constants.ts` y `src/lib/sound.ts`).**
   - Añadir `SOUND_STORAGE_KEY = 'pintalo:sound:v1'` y `COUNTDOWN_TICK_SECONDS = 5` en `src/lib/constants.ts`.
   - Crear `src/lib/sound.ts` con detección `AudioContext` / `webkitAudioContext`, lectura/escritura segura en `localStorage`, singleton perezoso con `unlockSound()` / `isSoundUnlocked()`, protección contra ráfagas cuando `ctx.state !== 'running'`, enfriamiento de `80 ms` por efecto y las 9 recetas de síntesis (`your_turn`, `hint_revealed`, `close_guess`, `countdown_tick`, `word_guessed_own`, `word_guessed_other`, `time_up`, `game_finish`, `unmute_test`), desconectando todos los nodos al finalizar.
   - Verificación: `pnpm build` pasa.
2. **Hook `src/hooks/useSound.ts` y componente `src/components/SoundToggleButton.tsx`.**
   - Crear `src/hooks/useSound.ts` gestionando el estado `muted` (inicializado con `loadSoundMuted()`), la ref sincronizada `mutedRef`, el registro/limpieza de listeners globales de desbloqueo (`pointerdown` y `keydown`), la regla de pestaña oculta (`document.visibilityState === 'hidden'` solo permite `'your_turn'`) y el tono `'unmute_test'` al reactivar desde silenciado.
   - Crear `src/components/SoundToggleButton.tsx` con variantes `'header'` / `'hud'`, tamaños `'md'` / `'lg'`, iconos SVG de altavoz activo/silenciado, `aria-label="Silenciar sonidos"`, `aria-pressed={muted}`, tokens del sistema de diseño (`bg-paper` vs `bg-disabled text-disabled-ink`) y render `null` cuando `!sound?.supported`.
   - Verificación: `pnpm build` pasa.
3. **Integración del botón de silencio en `HomeScreen`, `LobbyScreen` y las 7 pantallas de `GameFlow`.**
   - Añadir la prop opcional `sound?: SoundControls` e insertar `<SoundToggleButton />` en:
     - `HomeScreen.tsx` (junto al botón `?` en `absolute top-4 right-4 flex items-center gap-2`);
     - `LobbyScreen.tsx` (a la derecha de `<header>` con `size="lg"`, manteniendo el espaciador `h-11 w-11` si `!sound?.supported`);
     - `SecretWordScreen.tsx`, `WaitingForWordScreen.tsx`, `TurnSummaryScreen.tsx` (a la derecha de la píldora de tiempo en `<header>`, con `min-w-0 truncate` en la etiqueta de ronda);
     - `DrawerCanvasScreen.tsx` (a la derecha de `CountdownRing` en `<header>`);
     - `GuesserScreen.tsx` (`variant="hud"` a la derecha de la píldora `Ronda X/Y` en `<header>`, ajustando `gap` y padding de la píldora de ronda para no desbordar en `360–390 px` ni con teclado abierto);
     - `RejoiningScreen.tsx` y `ResultsScreen.tsx` (`absolute top-4 right-4` dentro de `<main className="relative ...">`, con `px-11` en `<header>` de `ResultsScreen`).
   - Verificación: `pnpm build` pasa.
4. **Disparo de efectos de sonido en `GameFlow.tsx` y `SecretWordScreen.tsx`.**
   - En `GameFlow.tsx`, aceptar `sound?: SoundControls`, reenviarlo a las 7 pantallas de fase y disparar los sonidos con deduplicación y supresión de `rejoining`:
     - `'your_turn'` mediante `useEffect` al estar en `phase === 'choosing'` y `isDrawer`, deduplicado con `lastYourTurnSoundRef` por `turnIndex`;
     - `'hint_revealed'` cuando `phase === 'drawing'`, `!isDrawer` y `revealedPositions.length` aumenta dentro del mismo `turnIndex` (reiniciando la base al entrar en `drawing` o cambiar de `turnIndex` para no sonar retroactivamente al reconectar);
     - `'close_guess'` en `turn:guess` cuando `!event.isCorrect`, `isOwn` y `isClose`;
     - `'countdown_tick'` mediante `useEffect` cuando `phase === 'drawing'` y `drawingSecondsLeft` decrece dentro de `1..COUNTDOWN_TICK_SECONDS`, deduplicado por `(turnIndex, secondsLeft)`;
     - `'word_guessed_own'` / `'word_guessed_other'` en `turn:end` (`word_guessed`) y `'time_up'` en `turn:end` (`time_up` o `word_timeout`), dejando `drawer_left` en silencio;
     - `'game_finish'` en `game:finish` solo si `current.phase !== 'rejoining' && current.phase !== 'results'`.
   - En `SecretWordScreen.tsx`, disparar `sound?.play('countdown_tick')` cuando el reloj de elección de palabra baja a `5, 4, 3, 2, 1`.
   - Verificación: `pnpm build` pasa.
5. **Conexión en `src/App.tsx`, modo vista previa (`?preview=1`…`8`) y documentación (`CLAUDE.md`).**
   - En `src/App.tsx`, inicializar `const sound = useSound()` tanto en `App` como en `PreviewRouter`, y pasar `sound` a `HomeScreen`, `LobbyScreen`, `GameFlow` y todas las pantallas de vista previa (`1`…`8`).
   - En `GuesserScreen.tsx` (modo autónomo sin `onSubmitGuess` de `?preview=5`), llamar a `sound?.play('word_guessed_own')` al acertar y `sound?.play('close_guess')` en intentos cercanos; comprobar que `&anuncio=acierto|tiempo` no reproduce sonido al cargar.
   - Actualizar `CLAUDE.md` con `src/lib/sound.ts`, `src/hooks/useSound.ts`, `SoundToggleButton`, la clave `pintalo:sound:v1`, los momentos sonoros y el comportamiento en `?preview=`.
   - Verificación: `pnpm build` pasa; probar en navegador móvil (`360 px` y `390 px`) `?preview=1`…`8`, `?preview=5&teclado=1`, `?preview=4&anuncio=acierto` y una partida real con 3 pestañas.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] `src/types/room.ts` y `src/hooks/useRoom.ts` no presentan cambios y no se ha añadido ninguna dependencia en `package.json`.
- [ ] En una sesión limpia sin clave previa en `localStorage`, el sonido empieza activado (`aria-pressed="false"`, botón con `bg-paper` e icono con ondas).
- [ ] Al pulsar el botón de silencio, cambia a estado silenciado (`aria-pressed="true"`, `bg-disabled`, icono tachado), no reproduce ningún sonido y guarda `pintalo:sound:v1 = "muted"` en `localStorage`; al recargar la página se conserva silenciado.
- [ ] Al pulsar de nuevo el botón para reactivar el sonido, cambia a activado, guarda `pintalo:sound:v1 = "on"` y reproduce de inmediato el breve tono de confirmación (`unmute_test`).
- [ ] En navegadores donde `AudioContext` y `webkitAudioContext` no existen (simulado sobrescribiendo ambos a `undefined` antes de cargar), el botón de silencio no se renderiza, `LobbyScreen` mantiene su cabecera centrada y la partida completa funciona sin errores en consola.
- [ ] Si `localStorage` lanza `SecurityError` (modo privado estricto), la app funciona sin errores en consola y conserva el estado de silencio en memoria durante la sesión actual.
- [ ] Al iniciar la partida o pasar al siguiente turno, el jugador al que le toca dibujar escucha el aviso destacado (`your_turn`) una sola vez al aparecer `SecretWordScreen`; los demás jugadores en `WaitingForWordScreen` no escuchan `your_turn`.
- [ ] Al quedar `5, 4, 3, 2, 1` segundos en `SecretWordScreen` (solo dibujante) y en `drawing` (dibujante y adivinadores), suena un tic-tac breve por segundo sin duplicarse si llega un `turn:sync` de corrección.
- [ ] Al revelarse una pista de letra en `GuesserScreen` (SPEC 08), suena `hint_revealed` solo para quienes adivinan (no para el dibujante); al reconectar a mitad de un turno con pistas ya reveladas, esas pistas previas no disparan sonido.
- [ ] Al enviar un intento cercano propio (`¡casi!`, SPEC 09), suena `close_guess` solo en la pestaña de su autor.
- [ ] Al adivinarse la palabra (`word_guessed`, SPEC 12), el acertante y el dibujante escuchan la fanfarria más brillante (`word_guessed_own`) y el resto de la sala escucha la campanilla suave (`word_guessed_other`).
- [ ] Al cerrarse un turno por `time_up` o `word_timeout`, suena `time_up`; al cerrarse por `drawer_left`, no suena ningún efecto; al confirmarse la palabra (`choosing → drawing`), no suena ningún efecto extra.
- [ ] Al finalizar la partida (`game:finish`), suena `game_finish` una sola vez al llegar a `ResultsScreen`; reconectar directamente a una partida ya en `results` no dispara `game_finish`.
- [ ] Con la pestaña en segundo plano (`document.hidden === true`), los efectos secundarios (`hint_revealed`, `close_guess`, `countdown_tick`, `word_guessed_*`, `time_up`, `game_finish`) no se reproducen, mientras que `your_turn` sí intenta reproducirse.
- [ ] Si un jugador recarga directamente en medio de una partida sin haber tocado la pantalla aún (política de autoplay), no aparecen errores en consola y al tocar la pantalla por primera vez no se dispara ninguna ráfaga de sonidos antiguos acumulados.
- [ ] En viewports móviles de `360 px` y `390 px` (incluyendo `?preview=5&teclado=1`), el botón de silencio es visible en todas las pantallas (`?preview=1`…`8`) sin solapar relojes, nombres, títulos ni el botón `?`, y en `?preview=5` escribir un intento cercano o `jirafa` dispara sus sonidos locales tras desbloquear audio, mientras que `?preview=4&anuncio=acierto` y `?preview=5&anuncio=tiempo` cargan en silencio.
- [ ] `CLAUDE.md` documenta el sistema de audio sintetizado, la clave de `localStorage` y los eventos sonoros.

## Decisiones

- **Sí:** paquete completo de 7 momentos de partida (`your_turn` destacado, `hint_revealed`, `close_guess`, `countdown_tick` en los últimos 5 s de dibujo y de elección de palabra, `word_guessed_own` / `word_guessed_other`, `time_up` compartido con `word_timeout`, y `game_finish`) más `unmute_test` al reactivar. Elegido por el usuario: maximiza la sensación de party game y ayuda a no perder turnos en salas de 6–12 personas.
- **No:** paquete reducido de 3 o 5 sonidos, sonido en `drawer_left` o toque adicional en `choosing → drawing`. Descartado por el usuario: `drawer_left` es una desconexión técnica y la transición visual al lienzo ya resulta obvia.
- **Sí:** diferenciar `word_guessed_own` (acertante y dibujante) frente a `word_guessed_other` (resto de jugadores), e incluir tic-tac en los últimos 5 s también al elegir palabra (solo dibujante). Elegido por el usuario: premia mejor el protagonismo del turno y avisa al dibujante antes de perder el turno por `word_timeout`.
- **No:** sonido único de acierto para toda la sala o tic-tac únicamente en la fase de dibujo. Descartado por el usuario.
- **Sí:** integrar `SoundToggleButton` directamente en la cabecera de `HomeScreen` (junto a `?`), `LobbyScreen` y las 7 pantallas de `GameFlow`. Elegido por el usuario: siempre accesible a un toque, no tapa el lienzo ni el teclado móvil (SPEC 13) y no depende de SPEC 19 (que sigue en borrador).
- **No:** botón flotante global desde `App.tsx` o limitar el control únicamente a `GameFlow` / `LobbyScreen`. Descartado por el usuario: un botón flotante fijo colisiona con los controles de esquina y el teclado móvil.
- **Sí:** sonido activado por defecto en la primera visita, guardado en `localStorage` (`pintalo:sound:v1`), con tono breve de prueba (`unmute_test`) al pasar de silenciado a activado y silencio total al silenciar. Elegido por el usuario: hace que el feedback funcione desde la primera partida y confirma de inmediato que el audio está desbloqueado al reactivarlo.
- **No:** empezar silenciado por defecto ni omitir el tono de confirmación al reactivar. Descartado por el usuario.
- **Sí:** con la pestaña en segundo plano (`document.hidden`), permitir intentar solo `your_turn` y silenciar todos los demás efectos; además suprimir cualquier sonido retroactivo durante `rejoining`. Elegido por el usuario: evita molestar con tic-tacs de turnos ajenos mientras conserva el aviso más útil cuando te toca dibujar.
- **No:** silenciar también `your_turn` en segundo plano o reproducir todos los sonidos estando oculta la pestaña. Descartado por el usuario.
- **Sí:** ocultar `SoundToggleButton` si el navegador no expone Web Audio API y degradar todas las llamadas a no-op silencioso; cuando sí existe, diferenciar el estado silenciado con `bg-disabled text-disabled-ink border-ink` e icono tachado. Elegido por el usuario: respeta `design/system.md` y evita mostrar un control que no tendría efecto.
- **No:** mostrar un botón inoperante sin Web Audio o distinguir silenciado solo cambiando el icono sobre `bg-paper`. Descartado por el usuario.
- **Sí:** descartar en silencio cualquier `playSound` cuando `AudioContext.state !== 'running'` en vez de programar osciladores sobre un contexto suspendido. Evita ráfagas de sonidos atrasados cuando el usuario hace su primer toque tras una recarga.
- **Sí:** mantener el botón interactivo en `?preview=1`…`8` y disparar los sonidos locales de `?preview=5` al enviar intentos («¡casi!» y acierto), manteniendo en silencio la carga de `&anuncio=`. Elegido por el usuario: facilita probar la síntesis y el botón sin montar partidas reales.
- **Sí:** pasar `SoundControls` desde `App.tsx` / `PreviewRouter` mediante prop explícita en lugar de introducir un React Context nuevo, siguiendo el patrón arquitectónico actual del repositorio.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Programar osciladores con `AudioContext` en estado `'suspended'` hace que el navegador los acumule y los dispare todos juntos al primer toque | `playSound` comprueba `ctx.state === 'running'` y sale en silencio si el contexto está suspendido; solo `unlockSound` en gestos reales crea/reanuda el contexto. |
| En iOS Safari el `AudioContext` queda suspendido tras volver de segundo plano o requiere `resume()` dentro del mismo tick de un gesto | Los listeners globales de desbloqueo (`pointerdown` / `keydown`) reanudan el contexto si vuelve a `suspended`, y `toggleMuted` llama a `unlockSound()` síncronamente dentro del clic. |
| React `StrictMode` (desarrollo) o ajustes de reloj por `turn:sync` podrían duplicar `your_turn` o `countdown_tick` | `GameFlow` deduplica `your_turn` por `turnIndex` y `countdown_tick` por `(turnIndex, secondsLeft)` en refs, y `src/lib/sound.ts` añade un enfriamiento de `80 ms` por efecto. |
| En pantallas de `360 px` la cabecera de `GuesserScreen` suma un 4.º elemento (`SoundToggleButton` con `variant="hud"`) y podría desbordar | El nombre del dibujante ya usa `min-w-0 truncate`; se compactan el `gap` de `<header>` y el padding de la píldora `Ronda X/Y`, y se verifica en viewports de `360 px` y `375 px` con `?preview=5&teclado=1`. |
| Modo privado o restricciones del navegador bloquean `localStorage` | `loadSoundMuted` y `saveSoundMuted` envuelven los accesos en `try/catch` y degradan a estado en memoria durante la sesión. |
| Coexistencia futura con SPEC 19 (menú de sala en cabecera, aún en borrador) | `SoundToggleButton` se coloca en un contenedor `flex items-center gap-2` en el lado derecho de las cabeceras, de modo que al implementarse SPEC 19 ambos botones conviven lado a lado sin rehacer el layout. |

## Qué **no** entra en esta spec

- Música de fondo continua o ambiente.
- Vibración háptica (`navigator.vibrate`).
- Sonidos personalizables, temas de sonido o control deslizante de volumen.
- Avisos mediante notificaciones del sistema (`Notification API`).
- Sonidos de clics de interfaz, trazos de pincel o entradas/salidas en el lobby.
- Cambios en el protocolo Realtime (`src/types/room.ts` / `src/hooks/useRoom.ts`).
- Integración del control de silencio dentro de `RoomMenuSheet` (SPEC 19).

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
