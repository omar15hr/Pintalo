# SPEC 21 — Emparejamiento de respuestas en español, detección de «¡casi!» y anti-spam

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 09, SPEC 13
> **Fecha:** 2026-12-26
> **Objetivo:** Tolerar artículos iniciales y plurales regulares en español al evaluar respuestas, endurecer la detección de «¡casi!» en palabras cortas y aplicar un enfriamiento anti-spam de 1,2 s en el chat de intentos.

## Por qué existe esta spec

En partidas reales en español los jugadores escriben con frecuencia un artículo delante (`la chancla`, `el avestruz`) o cambian entre singular y plural (`chanclas`, `pulga`, `avestruces`) y pierden el acierto pese a haber adivinado el dibujo. Al mismo tiempo, `isCloseGuess` acepta distancia 1 en palabras de 3–4 letras y distancia 2 desde 5 letras, lo que dispara «¡casi!» (y el premio de +10 puntos de SPEC 09) con palabras completamente distintas como `sol`/`gol`, `pato`/`gato` o `bruja`/`fruta`.

Además, el chat visible en `GuesserScreen` muestra solo 4 mensajes (SPEC 13) y no tiene límite de frecuencia al enviar intentos, por lo que una sola persona puede inundarlo pulsando «Enviar» repetidamente.

## Alcance

**Dentro:**

- **Emparejamiento de respuestas en español (`src/lib/text.ts`):**
  - Mantener la normalización actual (`normalizeWord`: insensible a mayúsculas, tildes, diéresis, `ñ`, signos de puntuación y espacios repetidos) y la igualdad compacta sin espacios (`pezespada` ↔ `pez espada`).
  - **Artículos iniciales comunes:** eliminar un artículo inicial (`el`, `la`, `los`, `las`, `un`, `una`, `unos`, `unas`) de forma simétrica tanto en el intento como en la palabra secreta, **solo cuando hay 2 o más términos** tras normalizar (así una palabra de un término como `uña` → `una` nunca se vacía, mientras que `la uña` → `una`, `la chancla` ↔ `chancla` y `el perro` ↔ `perro`).
  - **Plurales regulares simples en español (bidireccional):** aceptar singular ↔ plural en palabras de 3 o más letras con las reglas regulares del español:
    - terminadas en `z` → `-ces` (`pez` ↔ `peces`, `avestruz` ↔ `avestruces`, `lápiz` ↔ `lapices`);
    - terminadas en `a`, `e`, `o` → `-s` (`chancla` ↔ `chanclas`, `pulga` ↔ `pulgas`, `coche` ↔ `coches`);
    - terminadas en `i`, `u` → `-s` y `-es` (`zombi` ↔ `zombis`/`zombies`, `esquí` ↔ `esquis`/`esquies`, `iglú` ↔ `iglus`/`iglues`);
    - terminadas en `d`, `j`, `l`, `n`, `r`, `s`, `y` → `-es` (`pared` ↔ `paredes`, `reloj` ↔ `relojes`, `pañal` ↔ `panales`, `camión` ↔ `camiones`, `mes` ↔ `meses`, `rey` ↔ `reyes`);
    - resto de consonantes (extranjerismos frecuentes) → `-s` (`robot` ↔ `robots`, `cómic` ↔ `comics`, `clip` ↔ `clips`).
  - Aplicar la comparación de plurales por término en palabras de 2 términos (`pez espada` ↔ `peces espada`, `perros calientes` ↔ `perro caliente`) y sobre la forma compacta (`el pezespada` ↔ `pez espada`), comprobando que uno sea plural regular del otro (sin cruzar dos singulares distintos como `sal` ↔ `sale` o `col` ↔ `cole`).
- **Detección afinada de «¡casi!» (`isCloseGuess` en `src/lib/text.ts`):**
  - Devolver siempre `false` si `isCorrectGuess(guess, secret)` es `true` (un acierto por artículo o plural nunca cuenta como «¡casi!» ni otorga el premio de SPEC 09).
  - Evaluar tras quitar artículo inicial en ambos lados y usando la longitud compacta de la palabra secreta ya sin artículo:
    - **3–4 letras (`<= 4`):** desactivar «¡casi!» (devuelve siempre `false`).
    - **5–6 letras:** exigir distancia de Levenshtein `1`.
    - **7 o más letras:** permitir distancia de Levenshtein `<= 2`.
  - Comparar las variantes plurales regulares del intento y la palabra secreta para que una pequeña errata acompañada de artículo o plural siga detectándose como «¡casi!» (por ejemplo `la chanclos` para `chancla`, `la pulgo` para `pulgas` o `lapizes` para `lápiz`).
  - Como `GameFlow` ya usa `isCloseGuess` para `nearMissIdsRef`, el nuevo umbral rige automáticamente tanto la etiqueta visual «¡casi!» como el premio de SPEC 09.
- **Anti-spam con enfriamiento de 1,2 s en `GuesserScreen` y `GameFlow`:**
  - Añadir `GUESS_COOLDOWN_MS = 1200` y `GUESS_RECEIVE_MIN_INTERVAL_MS = 800` en `src/lib/constants.ts`.
  - **En `GuesserScreen.tsx` (tanto en partida real como en `?preview=5`):**
    - Aplicar un enfriamiento fijo de `1200 ms` tras cada intento enviado (sea correcto o incorrecto).
    - Mantener el campo `<input>` siempre editable durante el enfriamiento (`disabled={locked}` únicamente) para no cerrar el teclado móvil (SPEC 13) ni interrumpir la escritura del siguiente intento.
    - Deshabilitar el botón «Enviar» mientras dure el enfriamiento (`disabled={locked || isCoolingDown || !guessInput.trim()}`).
    - Si el jugador pulsa Enter (o envía el formulario) antes de terminar el enfriamiento: ignorar el envío sin borrar el texto escrito y mostrar la píldora flotante discreta `Espera un momento…` en el borde superior derecho del campo (`absolute -top-2 right-4`, `role="status"`, `aria-live="polite"`, `pointer-events-none`, tokens `border-ink bg-sun-soft text-ink`, con prioridad visual sobre `¡casi!` mientras esté activa y sin ocupar una fila extra).
    - Ocultar la píldora y limpiar los temporizadores automáticamente al expirar el enfriamiento, al entrar en `locked` (`reveal`) o al desmontar.
  - **En `GameFlow.tsx`:**
    - En `handleSubmitGuess`, guardar la marca temporal del último envío propio (`lastSubmittedGuessAtRef`) y descartar cualquier intento enviado antes de `GUESS_COOLDOWN_MS` (`1200 ms`), reiniciándola en cada cambio de turno.
    - Al recibir `turn:guess` en la fase `drawing`, llevar un mapa por `playerId` del último intento **incorrecto** aceptado en el turno (`lastWrongGuessAtByPlayerRef`, reiniciado en cada cambio de turno): si llega otro intento incorrecto del mismo jugador en menos de `GUESS_RECEIVE_MIN_INTERVAL_MS` (`800 ms`, margen de 400 ms para absorber variación de latencia en Realtime), descartarlo antes de añadirlo a `guesses`, `recentWrongAttempts` y `nearMissIdsRef`.
    - Nunca descartar en recepción un `turn:guess` con `isCorrect: true` por el filtro de ráfagas (el emisor ya aplicó su enfriamiento y el arbitraje del primer acierto en el host sigue intacto, SPEC 02).
- Actualizar `CLAUDE.md` describiendo las nuevas reglas de `src/lib/text.ts` y el enfriamiento anti-spam en `GuesserScreen` y `GameFlow`.

**Fuera de alcance (para futuras specs):**

- Diccionario de sinónimos o equivalencias semánticas (ej. `perro` ↔ `can`, `coche` ↔ `auto`).
- Corrección ortográfica automática como acierto (las erratas siguen siendo incorrectas o «¡casi!»).
- Plurales irregulares o cambios de género (ej. `perro` ↔ `perra`, `carácter` ↔ `caracteres`).
- Filtrado adicional de intentos duplicados consecutivos fuera del enfriamiento temporal.
- Cambios en la fórmula de puntos o en el valor del premio por quedarse cerca (`NEAR_MISS_POINTS`).
- Moderación, expulsión o silenciado manual de jugadores.
- Cambios en `HowToPlaySheet.tsx` o en el formato de red de `src/types/room.ts`.

## Modelo de datos

No se modifican los tipos del protocolo de red (`GameBroadcastEvent`, `turn:guess`) en `src/types/room.ts`. Solo se añaden constantes y referencias locales de temporización.

```ts
// src/lib/constants.ts (constantes añadidas)
/** Tiempo mínimo entre dos intentos enviados por el mismo jugador. */
export const GUESS_COOLDOWN_MS = 1200;
/**
 * Intervalo mínimo aceptado en recepción entre dos intentos incorrectos del
 * mismo jugador (menor que GUESS_COOLDOWN_MS para absorber latencia de red).
 */
export const GUESS_RECEIVE_MIN_INTERVAL_MS = 800;
```

```ts
// src/lib/text.ts (API pública conservada, helpers internos añadidos)
export function normalizeWord(str: string): string;
export function isCorrectGuess(guess: string, secret: string): boolean;
export function isCloseGuess(guess: string, secret: string): boolean;

// Helpers internos propuestos en src/lib/text.ts
const LEADING_ARTICLES: ReadonlySet<string>; // 'el','la','los','las','un','una','unos','unas'
function tokenizeWithoutLeadingArticle(str: string): string[];
function expandPluralForms(token: string): string[];
function tokensMatchWithPlural(a: string, b: string): boolean;
function buildCompactVariants(tokens: readonly string[]): string[];
```

```ts
// src/components/GuesserScreen.tsx (estado y refs locales de enfriamiento)
const [isCoolingDown, setIsCoolingDown] = useState(false);
const [cooldownNoticeVisible, setCooldownNoticeVisible] = useState(false);
const cooldownUntilRef = useRef<number>(0);
const cooldownTimerRef = useRef<number | null>(null);
```

```ts
// src/components/GameFlow.tsx (refs locales, limpiadas al cambiar de turno)
const lastSubmittedGuessAtRef = useRef<number>(0);
const lastWrongGuessAtByPlayerRef = useRef<Map<string, number>>(new Map());
```

Convenciones:

- Todas las marcas temporales de enfriamiento usan `Date.now()`, igual que `lastSyncRequestRef` en `GameFlow.tsx`.
- La píldora `Espera un momento…` usa tokens de `design/system.md` (`border-ink`, `bg-sun-soft`, `text-ink`) para diferenciarse de `¡casi!` (`tangerine`) y evitar `tomato` en controles interactivos.
- Los nombres `GUESS_COOLDOWN_MS`, `GUESS_RECEIVE_MIN_INTERVAL_MS`, `tokenizeWithoutLeadingArticle`, `expandPluralForms`, `tokensMatchWithPlural`, `buildCompactVariants` y el texto `Espera un momento…` son una propuesta de esta spec: revisar al aprobar.

## Plan de implementación

1. **Constantes y emparejamiento de artículos y plurales en `src/lib/text.ts`.**
   - Añadir `GUESS_COOLDOWN_MS = 1200` y `GUESS_RECEIVE_MIN_INTERVAL_MS = 800` en `src/lib/constants.ts`.
   - En `src/lib/text.ts`, añadir `LEADING_ARTICLES`, `tokenizeWithoutLeadingArticle`, `expandPluralForms` y `tokensMatchWithPlural`, y actualizar `isCorrectGuess` para comparar formas compactas (con y sin plural) y emparejamiento término a término cuando ambos tienen la misma cantidad de palabras.
   - Verificación: `pnpm build` pasa; en `?preview=5` (palabra `jirafa`) escribir `la jirafa`, `una jirafa`, `jirafas` o `las jirafas` cuenta como acierto.
2. **Detección afinada de «¡casi!» en `src/lib/text.ts`.**
   - Añadir `buildCompactVariants` (expansión de plurales por término si `tokens.length <= 2`, o forma compacta y sus plurales si hay 3+ términos) y actualizar `isCloseGuess`: devolver `false` si `isCorrectGuess(guess, secret)` es `true` o si `secretCompact.length <= 4`; usar `maxDist = 1` para 5–6 letras y `maxDist = 2` para 7+ letras evaluando la distancia mínima entre variantes.
   - Verificación: `pnpm build` pasa; en `?preview=5` (palabra `jirafa`, 6 letras) `jirafo` y `las jirafos` disparan `¡casi!`, mientras que `cebra` o palabras a distancia 2 no lo disparan; en una partida real con una palabra de 3–4 letras (`sol`, `pato`, `moco`) ningún fallo dispara `¡casi!` ni suma los 10 puntos de SPEC 09.
3. **Enfriamiento anti-spam en `GuesserScreen.tsx`.**
   - Incorporar `isCoolingDown`, `cooldownNoticeVisible`, `cooldownUntilRef` y `cooldownTimerRef` (con limpieza al entrar en `locked` y al desmontar).
   - En `handleGuessSubmit`: si aún está activo el enfriamiento, conservar `guessInput` sin enviarlo ni limpiar `closeHintVisible` y activar `cooldownNoticeVisible`; si no está activo, iniciar el enfriamiento de `GUESS_COOLDOWN_MS`, ocultar `cooldownNoticeVisible` y `closeHintVisible`, enviar el intento y vaciar `guessInput`.
   - Mantener `<input disabled={locked}>`, cambiar el botón a `disabled={locked || isCoolingDown || !guessInput.trim()}` y renderizar la píldora flotante `Espera un momento…` en el mismo anclaje `absolute -top-2 right-4` con prioridad sobre `¡casi!`.
   - Verificación: `pnpm build` pasa; en `?preview=5` y `?preview=5&teclado=1`, tras enviar un intento el campo sigue enfocado y editable, el botón queda deshabilitado ~1,2 s, pulsar Enter antes conserva el texto y muestra `Espera un momento…`, y pasado 1,2 s el mismo texto puede enviarse normalmente.
4. **Refuerzo anti-spam al enviar y recibir en `GameFlow.tsx`.**
   - Añadir `lastSubmittedGuessAtRef` y `lastWrongGuessAtByPlayerRef`, reiniciándolos junto con `nearMissIdsRef` en `turn:word_selected`, `turn:next` y al adoptar un turno distinto en `turn:sync` / `game:state`.
   - En `handleSubmitGuess`, comprobar `Date.now() - lastSubmittedGuessAtRef.current < GUESS_COOLDOWN_MS` antes de emitir `turn:guess`.
   - En el listener de `turn:guess`, para intentos incorrectos (`!event.isCorrect`), descartar eventos del mismo `playerId` recibidos antes de `GUESS_RECEIVE_MIN_INTERVAL_MS` desde su último intento incorrecto aceptado en el turno; mantener sin filtro de recepción los intentos `isCorrect: true`.
   - Verificación: `pnpm build` pasa; con 3 pestañas en partida real, dos envíos seguidos con más de 1,2 s aparecen en todos los clientes y el chat no se inunda con pulsaciones rápidas.
5. **Documentación en `CLAUDE.md`.**
   - Actualizar la descripción de `src/lib/text.ts` y del envío de intentos en `CLAUDE.md` con la tolerancia a artículos/plurales en español, los nuevos umbrales de `isCloseGuess` y el enfriamiento anti-spam.
   - Verificación: `pnpm build` pasa y `CLAUDE.md` refleja el comportamiento implementado.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Con la palabra secreta `Chancla`, cuentan como acierto `chancla`, `la chancla`, `una chancla`, `chanclas`, `las chanclas` y `unas chanclas`.
- [ ] Si el dibujante escribe la palabra secreta con artículo (`el perro`, `la chancla`), `perro` y `chancla` cuentan como acierto.
- [ ] Con la palabra secreta `uña`, escribir `uña` o `la uña` cuenta como acierto (el término único `una` no se elimina como artículo).
- [ ] Los plurales regulares en español funcionan en ambos sentidos: `avestruz` ↔ `avestruces`, `camión` ↔ `camiones`, `pañal` ↔ `pañales`, `pulgas` ↔ `pulga`, `calzoncillos` ↔ `calzoncillo`, `zombi` ↔ `zombis` / `zombies`, `robot` ↔ `robots` y en 2 palabras `pez espada` ↔ `peces espada` / `los peces espada` / `el pezespada`.
- [ ] Dos palabras distintas cuyo plural coincidiría o difiere en una letra (por ejemplo `sal` vs `sale`, `col` vs `cole`, `pato` vs `pata`) no se aceptan como acierto.
- [ ] Un intento que cuenta como acierto por artículo o plural nunca activa «¡casi!» ni el premio de SPEC 09.
- [ ] Con palabras secretas de 3 o 4 letras (por ejemplo `sol`, `ojo`, `pato`, `moco`, `pavo`), ningún intento incorrecto muestra «¡casi!» ni suma el premio de +10 puntos de SPEC 09.
- [ ] Con palabras secretas de 5 o 6 letras (por ejemplo `bruja`, `perro`, `jirafa`, `pulgas`), un fallo a distancia 1 (`brujo`, `jirafo`, `las jirafos`, `la pulgo`) muestra «¡casi!» y suma SPEC 09 si no gana, mientras que un fallo a distancia 2 (`fruta`, `cerdo`) no lo activa.
- [ ] Con palabras secretas de 7 o más letras (por ejemplo `chancla`, `avestruz`), un fallo a distancia 1 o 2 (`la chanclos`, `avestruzes`) muestra «¡casi!» y suma SPEC 09 si no gana.
- [ ] Tras enviar un intento en `GuesserScreen` (en partida real o `?preview=5`), el botón «Enviar» queda deshabilitado durante 1,2 s mientras el campo `<input>` permanece habilitado y enfocado (el teclado móvil no se cierra).
- [ ] Si el jugador pulsa Enter durante el enfriamiento de 1,2 s, el intento no se envía, el texto escrito en el campo se conserva intacto y aparece la píldora `Espera un momento…` sin desplazar el lienzo ni solaparse con `¡casi!`.
- [ ] Al terminar el enfriamiento de 1,2 s, la píldora `Espera un momento…` desaparece, el botón «Enviar» vuelve a habilitarse y el texto conservado puede enviarse normalmente.
- [ ] En `GameFlow`, `handleSubmitGuess` impide emitir dos `turn:guess` en menos de 1,2 s, y la recepción descarta ráfagas de `turn:guess` incorrectos del mismo jugador en menos de 800 ms sin afectar a `guesses`, `recentWrongAttempts` ni `nearMissIdsRef`.
- [ ] Un `turn:guess` con `isCorrect: true` enviado tras el enfriamiento nunca es descartado en recepción por el filtro anti-spam.
- [ ] Al cambiar de turno o entrar en `reveal` (`locked`), el enfriamiento y la píldora `Espera un momento…` se reinician limpiamente.

## Decisiones

- **Sí:** tolerar los 8 artículos iniciales (`el`, `la`, `los`, `las`, `un`, `una`, `unos`, `unas`) de forma simétrica solo cuando hay 2 o más términos. Elegido por el usuario: resuelve tanto «la chancla» del adivinador como «el perro» del dibujante y protege palabras de 1 término como `uña` (`una`).
- **No:** limitar solo a artículos definidos o aplicarlo únicamente al intento. Descartado por el usuario.
- **Sí:** soportar plurales regulares completos en español (`-s`, `-es` tras `d/j/l/n/r/s/y` o `i/u`, `-z ↔ -ces` y `-s` en extranjerismos terminados en otra consonante), bidireccional y término a término en frases de 2 palabras, comprobando relación directa singular ↔ plural en lugar de intersección de plurales. Elegido por el usuario: cubre todas las palabras de `wordSuggestions.ts` (incluyendo `Avestruz`, `Pañal`, `Resbalón`, `Zombi`, `Pulgas`, `Calzoncillos`) sin falsos positivos como `sal` ↔ `sale`.
- **No:** tolerar solo `-s` o solo `-s`/`-es` sin `-z ↔ -ces`. Descartado por el usuario.
- **Sí:** desactivar «¡casi!» en palabras de 3–4 letras, exigir distancia 1 en 5–6 letras y permitir distancia ≤ 2 desde 7 letras, evaluado sobre formas ya normalizadas sin artículo y con variantes de plural. Elegido por el usuario: elimina falsos positivos en palabras cortas (`sol`/`gol`, `pato`/`gato`, `bruja`/`fruta`) sin romper erratas legítimas en palabras medias y largas.
- **No:** mantener distancia 1 en 4 letras ni añadir reglas especiales de transposición para 4 letras. Descartado por el usuario.
- **Sí:** enfriamiento fijo de `1200 ms` para cualquier intento en `GuesserScreen` y `handleSubmitGuess`, reforzado en recepción de `GameFlow` con `800 ms` sobre intentos incorrectos del mismo jugador. Elegido por el usuario: frena inundaciones en el chat de 4 mensajes y protege ante clientes modificados dejando 400 ms de margen para jitter de Supabase Realtime sin perder envíos legítimos ni aciertos.
- **No:** filtrar duplicados consecutivos aparte ni eximir aciertos del enfriamiento en el emisor (evita fuerza bruta rápida de intentos). Descartado por el usuario.
- **Sí:** mantener `<input>` editable durante el enfriamiento, deshabilitar solo «Enviar», conservar el texto al pulsar Enter antes de tiempo y mostrar la píldora `Espera un momento…` en el borde del campo (tokens `border-ink bg-sun-soft text-ink`). Elegido por el usuario: respeta el teclado móvil de SPEC 13 y no altera la altura fija del chat ni del lienzo.
- **No:** deshabilitar `<input>` (cerraría el teclado móvil en iOS/Android) ni cambiar el ancho del botón «Enviar». Descartado por el usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Variación de latencia (jitter) en Supabase Realtime hace que dos envíos legítimos espaciados 1,2 s lleguen a otro cliente con ~950 ms de diferencia | Usar `GUESS_RECEIVE_MIN_INTERVAL_MS = 800` en recepción (400 ms por debajo de `GUESS_COOLDOWN_MS = 1200`) y no aplicar el filtro de recepción a `isCorrect: true`. |
| Un jugador escribe un intento con muchas palabras (hasta 40 caracteres) y expandir plurales por palabra multiplicaría combinaciones en `isCloseGuess` | Limitar la expansión por término en `buildCompactVariants` a frases de como máximo 2 términos (máximo 9 variantes por lado); con 3 o más términos evaluar solo la cadena compacta y sus plurales. |
| La píldora `Espera un momento…` se superpone con la píldora `¡casi!` cuando el teclado móvil está abierto (SPEC 13) | Renderizar una sola píldora a la vez en el mismo anclaje (`absolute -top-2 right-4`) dando prioridad a `Espera un momento…` mientras dure el enfriamiento y sin borrar `closeHintVisible` en envíos bloqueados. |
| El usuario desactiva `disabled` o envía muy rápido en dos ticks antes del re-render de React | Comprobar `Date.now() < cooldownUntilRef.current` de forma síncrona en `handleGuessSubmit` además de `lastSubmittedGuessAtRef` en `GameFlow`. |
| Una palabra secreta de 1 término coincide con un artículo tras normalizar (`uña` → `una`) | `tokenizeWithoutLeadingArticle` solo elimina el primer término cuando `tokens.length >= 2`. |

## Qué **no** entra en esta spec

- Diccionario de sinónimos o equivalencias semánticas.
- Corrección ortográfica automática como acierto.
- Plurales irregulares o equivalencias de género.
- Bloqueo de intentos duplicados consecutivos fuera del enfriamiento de 1,2 s.
- Cambios en la fórmula de puntos o en el valor de `NEAR_MISS_POINTS`.
- Moderación, expulsión o silenciado manual de jugadores.
- Cambios en `HowToPlaySheet.tsx` ni en `src/types/room.ts`.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
