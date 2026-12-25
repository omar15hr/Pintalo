# SPEC 10 — Reacciones con emoji sobre el lienzo

> **Estado:** Obsoleto (funcionalidad eliminada del software)
> **Depende de:** SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Permitir a quienes adivinan enviar reacciones con emoji que flotan sobre el lienzo de todos mientras se dibuja.

## Por qué existe esta spec

Durante un turno solo hay una forma de participar: escribir intentos en el chat. Las reacciones dan otra forma, más rápida y más social, de responder al dibujo ("¡jaja!", "¡qué bueno!") sin ensuciar el chat ni afectar a las reglas ni a los puntos.

## Alcance

**Dentro:**

- 6 emojis fijos: `😂` `🔥` `👏` `😮` `🤔` `💀`.
- Pueden reaccionar todos los jugadores menos el dibujante del turno.
- Solo se puede reaccionar en las fases `drawing` y `reveal` del turno actual.
- Una reacción enviada viaja como evento `reaction:send` y aparece en el lienzo de todos los jugadores, incluido el dibujante y quien la envió.
- **Barra de reacciones** en `GuesserScreen`: una fila compacta de 6 botones redondos, superpuesta en la esquina inferior derecha del lienzo. Con `locked` (fase `reveal`) sigue activa.
- **Capa de reacciones** en `GuesserScreen` y `DrawerCanvasScreen`: cada reacción sube desde el borde inferior del lienzo, en una posición horizontal aleatoria, y se desvanece en `REACTION_DURATION_MS` (1,8 s). La capa no captura toques (`pointer-events: none`), así que el dibujante puede seguir dibujando debajo.
- Límites:
  - al enviar, como máximo 1 reacción por segundo por jugador (los botones se deshabilitan ese segundo);
  - al mostrar, como máximo `MAX_VISIBLE_REACTIONS` (12) a la vez; las que pasen de ese número se descartan.
- Con `prefers-reduced-motion`, la reacción aparece y se desvanece en su sitio, sin subir.
- Ruta `?preview=5`: la barra de reacciones se ve sobre el lienzo.

**Fuera de alcance (para futuras specs):**

- Reacciones del dibujante.
- Reacciones en el resumen del turno o en el podio.
- Mostrar quién envió cada reacción.
- Emojis personalizables o más de 6.
- Puntos o premios ligados a las reacciones.
- Vibrar al recibir reacciones.

## Modelo de datos

```ts
// src/types/room.ts
export const REACTION_EMOJIS = ['😂', '🔥', '👏', '😮', '🤔', '💀'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

// En GameBroadcastEvent:
| {
    type: 'reaction:send';
    turnIndex: number;
    senderId: string;
    reactionId: string; // createId()
    emoji: ReactionEmoji;
  }
```

```ts
// src/lib/constants.ts
export const REACTION_DURATION_MS = 1800;
export const REACTION_COOLDOWN_MS = 1000;
export const MAX_VISIBLE_REACTIONS = 12;
```

```ts
// src/components/ReactionLayer.tsx (nuevo)
export interface FloatingReaction {
  id: string;        // reactionId
  emoji: ReactionEmoji;
  left: number;      // 0–1, posición horizontal aleatoria calculada al recibir
}
interface ReactionLayerProps {
  reactions: FloatingReaction[];
}
```

```ts
// src/components/ReactionBar.tsx (nuevo)
interface ReactionBarProps {
  disabled: boolean;
  onReact: (emoji: ReactionEmoji) => void;
}
```

Convenciones:

- `REACTION_EMOJIS` va en `src/types/room.ts`, porque define qué valores son válidos en la red.
- Al recibir, se descarta todo evento cuyo `emoji` no esté en `REACTION_EMOJIS`, que venga del dibujante, o que no sea del turno y la fase actuales.
- El estado `reactions` vive en `GameFlow.tsx`. Cada reacción se elimina con un `setTimeout` de `REACTION_DURATION_MS`.
- Los eventos de reacción no cuentan como trazos: no deben disparar `turn:sync_request`.

## Plan de implementación

1. **Tipos y constantes.** Añadir `REACTION_EMOJIS`, `ReactionEmoji` y `reaction:send` a `src/types/room.ts`, y las constantes a `constants.ts`. Verificación: `pnpm build` pasa.
2. **Capa de reacciones.** Crear `ReactionLayer.tsx` con la animación en CSS (keyframes en Tailwind o en `index.css`) y el caso de `prefers-reduced-motion`. Verificación: `pnpm build` pasa.
3. **Barra de reacciones.** Crear `ReactionBar.tsx`: 6 botones con `aria-label` en español ("Reaccionar con risa", etc.). Tras pulsar uno, la barra se deshabilita `REACTION_COOLDOWN_MS`. Verificación: `pnpm build` pasa.
4. **Integración en pantallas.** `GuesserScreen` recibe las props `reactions` y `onReact`: muestra la capa y la barra sobre el lienzo. `DrawerCanvasScreen` recibe `reactions`: muestra solo la capa. Mostrar la barra en el mock de `?preview=5`. Verificación: `?preview=5` muestra la barra.
5. **Red en `GameFlow`.** Enviar `reaction:send` desde `onReact`. Manejar el evento antes del bloque de trazos `draw:*`, con las validaciones de las convenciones, añadiendo a `reactions` con el límite de `MAX_VISIBLE_REACTIONS`. Vaciar `reactions` al cambiar de turno. Verificación: con 3 pestañas, una reacción aparece en las 3 y desaparece en unos 2 s.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] Quien adivina ve 6 botones de emoji sobre el lienzo durante el dibujo.
- [ ] El dibujante no ve la barra de reacciones.
- [ ] Al pulsar un emoji, aparece flotando en el lienzo de todas las pestañas, incluida la del dibujante y la de quien lo envió, en menos de 1 s.
- [ ] Cada reacción desaparece por completo en unos 2 s.
- [ ] Tras pulsar un emoji, los botones quedan deshabilitados durante 1 s.
- [ ] El dibujante puede seguir dibujando mientras flotan reacciones sobre su lienzo.
- [ ] Durante la pausa tras un acierto se puede seguir reaccionando. En el resumen del turno no aparece la barra.
- [ ] Nunca hay más de 12 reacciones visibles a la vez en un lienzo.
- [ ] Recibir reacciones no provoca eventos `turn:sync_request`.
- [ ] Con `prefers-reduced-motion` activado, las reacciones no se desplazan.
- [ ] `?preview=5` muestra la barra de reacciones sin errores en la consola.

## Decisiones

- **Sí:** reaccionan todos menos el dibujante, solo en `drawing` y `reveal`. Elegido por el usuario. Las reacciones son la respuesta del público al dibujo.
- **No:** reacciones en el resumen. Elegido por el usuario.
- **Sí:** 6 emojis fijos. Caben en una fila en 375 px y no hace falta un selector.
- **Sí:** barra superpuesta al lienzo. La pantalla del adivinador ya es muy justa en altura (`h-dvh` con lienzo, chat e input). Una fila extra quitaría espacio al chat.
- **Sí:** reacciones anónimas. Con nombres, la capa se llena de texto y tapa el dibujo.
- **Sí:** límite en el envío y en la visualización. Evita que alguien sature el canal o tape el dibujo.
- **Sí:** la elección de emojis, la posición de la barra y los nombres `ReactionLayer`, `ReactionBar` y `reaction:send` son una propuesta de esta spec: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La barra tapa parte del dibujo en la esquina | Botones pequeños y semitransparentes. Revisar con un dibujo real en `?preview=5`. |
| Muchos jugadores reaccionando generan tráfico en el canal | Como mucho 1 por segundo por jugador: con 11 adivinadores son unos 11 eventos por segundo, mucho menos que los trazos. |
| Un cliente modificado envía reacciones sin límite | El límite de 12 visibles a la vez protege a los demás. No hay más defensa: es un juego entre amigos. |
| Los emojis se ven distintos según el sistema | Se acepta. Usar imágenes propias queda fuera de alcance. |

## Qué **no** entra en esta spec

- Reacciones del dibujante.
- Reacciones en el resumen o en el podio.
- Autor visible de cada reacción.
- Emojis personalizables.
- Puntos por reacciones.
- Vibración al recibir reacciones.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
