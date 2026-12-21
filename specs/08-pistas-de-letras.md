# SPEC 08 — Pistas de letras durante el turno

> **Estado:** Implementado
> **Depende de:** SPEC 02, SPEC 03
> **Fecha:** 2026-12-20
> **Objetivo:** Revelar a quienes adivinan hasta 2 letras de la palabra a medida que pasa el tiempo del turno, para que menos turnos terminen sin acierto.

## Por qué existe esta spec

Con la regla de la SPEC 02, un turno sin acierto deja a todos sin puntos, también al dibujante. Pasa sobre todo con palabras difíciles o dibujos poco claros. Revelar alguna letra en la segunda mitad del turno da una pista sin regalar la palabra.

## Alcance

**Dentro:**

- Número de pistas según las letras de la palabra (sin contar espacios): `min(2, floor(letras / 3))`.
  - 1–2 letras: ninguna pista.
  - 3–5 letras: 1 pista.
  - 6 o más letras: 2 pistas.
- Momento de cada pista, según el tiempo transcurrido del turno:
  - la 1.ª, al pasar el 50% del tiempo;
  - la 2.ª, al pasar el 75%.
- Las letras reveladas se eligen de forma determinista a partir de la palabra y del `turnIndex`. Todos los clientes revelan las mismas letras sin enviar eventos nuevos.
- Nunca se revela un espacio. No se revela dos veces la misma posición.
- En `GuesserScreen`, la letra revelada aparece en mayúscula sobre su raya, en la fila de rayas que ya existe. El contador "N letras" no cambia.
- Durante `reveal`, las pistas se quedan como estaban al congelarse el reloj.
- Las pistas no cambian la puntuación.
- `GuesserScreen` recibe las posiciones reveladas por una prop nueva. Calcularlas es tarea de `GameFlow`.
- Ruta `?preview=5`: el mock pasa una posición revelada para poder ver el estilo.
- Ayuda: en la sección "Cómo es un turno" de `HowToPlaySheet.tsx`, añadir la frase "Con el paso del tiempo se revelan algunas letras como pista."

**Fuera de alcance (para futuras specs):**

- Restar puntos por pista revelada.
- Activar o desactivar las pistas desde el lobby.
- Mostrar al dibujante qué letras se han revelado.
- Aviso en el chat o vibración al revelar una pista.
- Elegir entre 3 palabras propuestas (descartado por ahora: el dibujante sigue escribiendo su palabra).

## Modelo de datos

No hay eventos ni campos de red nuevos.

```ts
// src/lib/hints.ts (nuevo)

/** Número de pistas que admite la palabra: min(2, floor(letras / 3)). */
export function getHintCount(word: string): number;

/**
 * Posiciones (índices sobre word.trim().split('')) de las letras que se
 * revelan, en orden de revelado. Determinista para (word, turnIndex).
 */
export function getHintPositions(word: string, turnIndex: number): number[];

/** Cuántas pistas están visibles con el tiempo restante: 0, 1 o 2. */
export function getVisibleHintCount(
  hintCount: number,
  secondsLeft: number,
  totalSeconds: number,
): number;
```

```ts
// src/lib/constants.ts
export const MAX_HINTS = 2;
export const HINT_THRESHOLDS = [0.5, 0.75] as const; // fracción del turno transcurrida
```

```ts
// src/components/GuesserScreen.tsx
interface GuesserScreenProps {
  // ...props actuales
  /** Posiciones de wordChars que se muestran como letra en lugar de raya. */
  revealedPositions?: number[];
}
```

Convenciones:

- La semilla es un hash sencillo de `normalizeWord(word)` + `turnIndex`. Con ella, un generador pseudoaleatorio (por ejemplo mulberry32) baraja las posiciones de letras.
- La letra mostrada es el carácter original de la palabra en mayúscula (con tilde si la tiene).

## Plan de implementación

1. **Funciones de pistas.** Crear `src/lib/hints.ts` con `getHintCount`, `getHintPositions` y `getVisibleHintCount`, y las constantes en `constants.ts`. Verificación: `pnpm build` pasa. En la consola del navegador, `getHintPositions('jirafa', 3)` devuelve siempre las mismas 2 posiciones.
2. **UI de la pista.** Añadir la prop `revealedPositions` a `GuesserScreen`. Las posiciones incluidas muestran la letra sobre la raya. Actualizar el mock de `?preview=5` con una posición revelada. Verificación: `?preview=5` muestra una letra sobre su raya.
3. **Conexión en `GameFlow`.** Calcular con `useMemo` las posiciones visibles a partir de `secretWord`, `turnIndex`, `drawingSecondsLeft` y `turnDuration`, y pasarlas a `GuesserScreen`. Verificación: con 3 pestañas y una palabra de 6 letras, aparece una letra a mitad del turno y otra al 75%, la misma en todas las pestañas de adivinador.
4. **Ayuda.** Añadir la frase a "Cómo es un turno" en `HowToPlaySheet.tsx`.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Con una palabra de 6 o más letras y un turno de 60 s, la 1.ª letra aparece con 30 s o menos restantes y la 2.ª con 15 s o menos.
- [ ] Con una palabra de 3 a 5 letras, solo aparece 1 letra, al llegar a la mitad del turno.
- [ ] Con una palabra de 1 o 2 letras, no aparece ninguna letra.
- [ ] Todas las pestañas de adivinador muestran las mismas letras en las mismas posiciones.
- [ ] Nunca se revela un espacio en palabras compuestas como "pez espada".
- [ ] Tras un acierto, las letras visibles no cambian durante la pausa.
- [ ] Los puntos del acertante son los mismos que antes de esta spec para el mismo tiempo restante.
- [ ] La pantalla del dibujante no cambia.
- [ ] `?preview=5` muestra una letra revelada sin errores en la consola.
- [ ] La sección "Cómo es un turno" de la ayuda menciona las pistas.

## Decisiones

- **Sí:** 2 pistas como máximo, al 50% y al 75% del turno, sin penalización. Elegido por el usuario. Los puntos ya bajan con el tiempo, así que acertar con pista ya vale menos.
- **No:** penalizar cada pista. Complica la fórmula sin aportar mucho.
- **No:** ajuste en el lobby. Se puede añadir después si alguien lo pide.
- **Sí:** nunca más de un tercio de las letras. Evita regalar palabras cortas.
- **Sí:** cálculo determinista en cada cliente. Todos tienen ya la palabra y el `turnIndex`, así que no hacen falta eventos nuevos ni que el anfitrión arbitre.
- **No:** un evento `turn:hint` del anfitrión. Añade tráfico y estados de error para algo que se puede calcular localmente.
- **Sí:** el momento depende del reloj local. El heartbeat `turn:sync` ya corrige desvíos de más de 2 s, que es margen suficiente.
- **Sí:** los nombres `hints.ts`, `revealedPositions`, `MAX_HINTS` y `HINT_THRESHOLDS` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La palabra viaja en claro a todos los clientes, así que cualquiera puede verla en las herramientas de desarrollo | Ya pasa hoy y esta spec no lo empeora. Es un juego entre amigos. |
| Dos clientes con relojes desfasados revelan la pista con 1–2 s de diferencia | Se acepta. El heartbeat mantiene el desfase por debajo de 2 s. |
| Palabras con caracteres raros (guiones, números) | `getHintPositions` solo elige posiciones cuyo carácter normalizado sea una letra `a-z`. |

## Qué **no** entra en esta spec

- Penalización por pista.
- Ajuste de pistas en el lobby.
- Pistas visibles para el dibujante.
- Avisos o vibración al revelar una pista.
- Elegir entre 3 palabras propuestas.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
