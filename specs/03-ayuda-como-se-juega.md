# SPEC 03 — Ayuda "Cómo se juega" en la pantalla de inicio

> **Estado:** Implementado
> **Depende de:** SPEC 01, SPEC 02
> **Fecha:** 2026-12-20
> **Objetivo:** Añadir en `HomeScreen` un icono de ayuda que abre una hoja inferior con las reglas del juego, explicando qué hace quien crea la sala (anfitrión) y quien se une (invitado).

## Por qué existe esta spec

Hoy la pantalla de inicio solo dice "Dibuja, adivina y ríe con tu grupo" y "De 3 a 12 jugadores · turnos de 60 a 90 s". Quien llega por primera vez no sabe que el anfitrión es quien inicia la partida, que hacen falta 3 jugadores ni cómo se gana un turno.

La ayuda describe la regla de la SPEC 02 ("el primero que adivina cierra el turno"). Por eso esta spec depende de ella y debe implementarse cuando la SPEC 02 ya esté implementada.

## Alcance

**Dentro:**

- Botón circular con `?` en la esquina superior derecha de `HomeScreen`, con `aria-label="Cómo se juega"`.
- El botón funciona siempre, incluso con el error `MISSING_ENV` o mientras `isJoining` es `true`.
- Nuevo componente `src/components/HowToPlaySheet.tsx`: hoja inferior que sube desde abajo sobre la pantalla de inicio, con fondo oscurecido y contenido con scroll propio.
- Contenido estático en español, en un único scroll con estas secciones y en este orden:
  1. **¿De qué va?** Por turnos, un jugador dibuja una palabra secreta y el resto intenta adivinarla escribiendo en el chat.
  2. **Si creas la sala (anfitrión).** Escribe tu nombre y pulsa "Crear sala nueva". Comparte el código de 4 letras o el enlace. En el lobby eliges la duración del turno. Pulsa "Iniciar partida" cuando haya al menos 3 jugadores. Si sales, otro jugador pasa a ser anfitrión.
  3. **Si te unes (invitado).** Escribe tu nombre y el código de 4 letras, o abre el enlace que te pasaron. Espera en el lobby a que el anfitrión inicie la partida. No se puede entrar si la sala está llena (12 jugadores) o si la partida ya empezó.
  4. **Cómo es un turno.** El dibujante escribe en secreto la palabra que va a dibujar y luego la dibuja. Los demás escriben sus intentos. El primero que adivina cierra el turno. Si nadie acierta, el turno termina al acabarse el tiempo. Todos dibujan una vez por ronda y la partida tiene varias rondas.
  5. **Puntos.** Cuanto antes aciertes, más puntos ganas. El dibujante también suma si adivinan su dibujo. Gana quien tenga más puntos al final.
- Formas de cerrar la hoja: botón `✕`, tocar el fondo oscurecido y tecla `Escape`.
- Accesibilidad de la hoja: `role="dialog"`, `aria-modal="true"` y `aria-labelledby` apuntando al título "Cómo se juega". Al abrir, el foco va al botón `✕`. Al cerrar, el foco vuelve al icono `?`.
- Mientras la hoja está abierta, el `body` no hace scroll.
- Abrir y cerrar la ayuda no borra el nickname ni el código escritos en `HomeScreen`.
- Nueva ruta `?preview=7` en `PreviewRouter` (`src/App.tsx`): `HomeScreen` con la hoja ya abierta.

**Fuera de alcance (para futuras specs):**

- Acceso a la ayuda desde `LobbyScreen` o desde las pantallas de partida.
- Apertura automática en la primera visita y cualquier marca nueva en `localStorage`.
- Cifras exactas de puntuación (80–220, `+50`) o del número de rondas.
- Ilustraciones, animaciones de pasos o carrusel.
- Pestañas separadas para anfitrión e invitado.
- Traducción a otros idiomas.

## Modelo de datos

Esta feature no introduce estructuras de datos nuevas ni eventos de red. No toca `src/types/room.ts` ni `useRoom`.

Solo añade estado local de UI y props:

```ts
// src/components/HowToPlaySheet.tsx
interface HowToPlaySheetProps {
  open: boolean;
  onClose: () => void;
}
```

```ts
// src/components/HomeScreen.tsx
interface HomeScreenProps {
  // ...props actuales
  defaultHelpOpen?: boolean; // solo para ?preview=7
}

const [isHelpOpen, setIsHelpOpen] = useState<boolean>(defaultHelpOpen ?? false);
```

Convenciones:

- Los textos de la ayuda viven dentro de `HowToPlaySheet.tsx`. No se leen de `constants.ts`, porque son cualitativos y no repiten cifras.
- Estilo coherente con `HomeScreen`: fondo `#FFFDF8`, tinta `#1D1B2E`, texto secundario `#625D70`, títulos con `font-display`, ancho máximo `390px`.

## Plan de implementación

1. **Componente de la hoja.** Crear `src/components/HowToPlaySheet.tsx` con las props `open` y `onClose`. Si `open` es `false`, no renderiza nada. Si es `true`, muestra el fondo oscurecido, la hoja anclada abajo con altura máxima de `85dvh`, el título "Cómo se juega", el botón `✕` y las cinco secciones con scroll interno. Todavía no se usa en ninguna pantalla. Verificación: `pnpm build` pasa.
2. **Cierre y accesibilidad.** En `HowToPlaySheet.tsx`:
   - cerrar al pulsar `✕`, al tocar el fondo y con `Escape`;
   - tocar dentro de la hoja no la cierra;
   - añadir `role="dialog"`, `aria-modal` y `aria-labelledby`;
   - al abrir, enfocar `✕` y bloquear el scroll del `body`; al cerrar, restaurarlo.

   Verificación: `pnpm build` pasa.
3. **Integración en `HomeScreen`.** Añadir el estado `isHelpOpen` y la prop opcional `defaultHelpOpen`. Colocar el botón `?` en la esquina superior derecha de `<main>`, sin desplazar el logo centrado. El botón no se deshabilita con `isJoining` ni con `MISSING_ENV`. Al cerrar la hoja, devolver el foco al botón `?`. Verificación: en `?preview=1`, pulsar `?` abre la hoja y cerrarla conserva el nombre "Sofía" y el código.
4. **Ruta de preview.** En `src/App.tsx`, añadir `'7'` a la lista de pantallas de preview. En `PreviewRouter`, el caso `'7'` renderiza `HomeScreen` igual que el `'1'` pero con `defaultHelpOpen`. En `CLAUDE.md`, actualizar la sección "UI preview mode" para que diga `?preview=1`…`?preview=7` e incluya "Help sheet" en la lista. Verificación: `?preview=7` muestra la hoja abierta al cargar.

## Criterios de aceptación

- [ ] `pnpm build` termina sin errores.
- [ ] En la pantalla de inicio aparece un botón `?` en la esquina superior derecha con `aria-label="Cómo se juega"`.
- [ ] Pulsar `?` abre una hoja inferior con el título "Cómo se juega" y las secciones "¿De qué va?", "Si creas la sala (anfitrión)", "Si te unes (invitado)", "Cómo es un turno" y "Puntos", en ese orden.
- [ ] El texto de "Cómo es un turno" dice que el primero que adivina cierra el turno.
- [ ] Ningún texto de la ayuda muestra cifras de puntos.
- [ ] La hoja se cierra con el botón `✕`, al tocar el fondo oscurecido y con la tecla `Escape`.
- [ ] Tocar el contenido de la hoja no la cierra.
- [ ] Con la hoja abierta, la página de fondo no hace scroll. En un viewport de 375×667, el contenido de la hoja hace scroll hasta la última sección.
- [ ] Tras escribir un nombre y un código, abrir y cerrar la ayuda los conserva.
- [ ] Al cerrar la hoja, el foco vuelve al botón `?`.
- [ ] Con `MISSING_ENV` activo, el botón `?` sigue abriendo la ayuda.
- [ ] `?preview=7` muestra la pantalla de inicio con la hoja abierta, sin errores en la consola.
- [ ] `CLAUDE.md` documenta la ruta `?preview=7`.
- [ ] `?preview=1` sigue mostrando la pantalla de inicio con la hoja cerrada.
- [ ] La aplicación no guarda ninguna clave nueva en `localStorage`.

## Decisiones

- **Sí:** hoja inferior sobre `HomeScreen`. Es el patrón natural en móvil y no pierde lo escrito en el formulario.
- **No:** modal centrado. En móvil aprovecha peor la altura.
- **No:** pantalla propia de ayuda. Añadiría estado de navegación en `App.tsx` sin necesidad.
- **Sí:** icono `?` en la esquina superior derecha. Discreto y reconocible.
- **No:** enlace de texto en el pie, solo o junto al icono. Elegido por el usuario: basta con el icono.
- **Sí:** un único scroll con secciones para anfitrión e invitado. Todo se ve sin interacción extra.
- **No:** pestañas anfitrión/invitado. Obligan a repetir las reglas comunes o a añadir una tercera pestaña.
- **No:** carrusel ilustrado. Mucho más trabajo de diseño para el mismo contenido.
- **Sí:** solo en la pantalla de inicio. Es lo que se pidió. Lobby y partida quedan para otra spec.
- **Sí:** describir la regla de la SPEC 02 (el primer acierto cierra el turno). El usuario confirmó que esta spec va después de la SPEC 02. Revisar al aprobar si la SPEC 02 aún no está implementada.
- **Sí:** puntuación cualitativa. No hay que mantener cifras sincronizadas con la fórmula de `GameFlow.tsx`.
- **No:** cifras exactas de puntos o de rondas. Se desactualizan si cambian las constantes.
- **Sí:** la ayuda solo se abre al pulsar. Quien llega por un enlace de invitación entra sin interrupciones.
- **No:** apertura automática en la primera visita. Requeriría una clave nueva en `localStorage`.
- **Sí:** ruta `?preview=7`. Sigue el patrón de `PreviewRouter` para revisar la UI sin Supabase.
- **Sí:** el nombre `HowToPlaySheet.tsx` y la prop `defaultHelpOpen` son una propuesta de esta spec. No se discutieron explícitamente: revisar al aprobar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El texto de la ayuda queda desfasado si cambian las reglas (mínimo de jugadores, regla de acierto) | Los textos evitan cifras de puntos y rondas. Las specs que cambien reglas deben revisar `HowToPlaySheet.tsx`. |
| Bloquear el scroll del `body` deja la página bloqueada si el componente se desmonta abierto | Restaurar el estilo del `body` en la limpieza del efecto, no solo en `onClose`. |
| En iOS Safari el teclado virtual sigue abierto al pulsar `?` con un input enfocado | Al abrir la hoja, el foco pasa al botón `✕`, lo que cierra el teclado. |

## Qué **no** entra en esta spec

- Ayuda en el lobby o durante la partida.
- Apertura automática en la primera visita.
- Cifras exactas de puntuación o de rondas.
- Ilustraciones, animaciones o carrusel de pasos.
- Pestañas separadas para anfitrión e invitado.
- Otros idiomas.

Cada uno de esos puntos, si entra en el proyecto, tendrá su propia spec.
