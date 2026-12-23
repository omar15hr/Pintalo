# Pintalo design system

Source: `src/index.css` (Tailwind v4 `@theme` + base layer + `.card-ink`). Only values found there are recorded.

## Colors

"Caja de témperas": each moment of the game floods the whole page with one paint, and white is kept for paper (cards and canvas). One color, one job.

| Token | Value | Usage |
| --- | --- | --- |
| `--color-ink` | `#1B0B5C` | Text, borders and hard shadows. The only text color on top of a paint |
| `--color-muted` | `#574890` | Secondary text, on paper or `*-soft` only (never on a paint) |
| `--color-paper` | `#FFFFFF` | Cards, inputs and the canvas. The eraser paints white: do not tint it |
| `--color-disabled` | `#E4E0F2` | Disabled controls (background) |
| `--color-disabled-ink` | `#645A96` | Disabled controls (text, border) |
| `--color-sky` | `#48CAFD` | Paint: the room (home, lobby, rejoining, podium). Calm time bar |
| `--color-sky-soft` | `#D6F3FF` | Tint of `sky` inside cards |
| `--color-pink` | `#FD8DC5` | Paint: you draw. Drawer chip, "Crear sala nueva" |
| `--color-pink-soft` | `#FFE2F1` | Tint of `pink` inside cards |
| `--color-grape` | `#B08AFD` | Paint: you guess |
| `--color-grape-soft` | `#EBE1FF` | Tint of `grape`; 2nd place on the podium |
| `--color-mint` | `#2BE3A2` | Paint: the word was guessed. Points, first half of the clock |
| `--color-mint-soft` | `#CFF8E7` | Tint of `mint` inside cards |
| `--color-mint-ink` | `#00563A` | Success icon on paper |
| `--color-sun` | `#FED838` | Paint: time is up. Primary buttons, selected state, 1st place |
| `--color-sun-hover` | `#FFE578` | Primary button hover |
| `--color-sun-soft` | `#FFF3BF` | Tint of `sun`; your own card in the lobby |
| `--color-tangerine` | `#FD9E46` | "¡Casi!", near-miss points, second half of the clock, 3rd place |
| `--color-tangerine-soft` | `#FFD9B0` | "¡Casi!" background |
| `--color-tangerine-ink` | `#7A3000` | "¡Casi!" text |
| `--color-tomato` | `#E3173C` | Errors, last quarter of the clock, logo stroke. Never a button |
| `--color-tomato-soft` | `#FFDCE1` | Error background |
| `--color-tomato-ink` | `#A30B2E` | Error text |

### Page paint

`useScreenPaint(paint)` sets `data-paint` on `<html>`, which defines `--paint` / `--paint-soft` (utilities `bg-paint`, `bg-paint-soft`) and updates `<meta name="theme-color">`.

| Paint | Screens |
| --- | --- |
| `sky` | `HomeScreen`, `LobbyScreen`, `RejoiningScreen`, `ResultsScreen` |
| `pink` | `SecretWordScreen`, `DrawerCanvasScreen` |
| `grape` | `WaitingForWordScreen`, `GuesserScreen` |
| `mint` | `TurnSummaryScreen` when the word was guessed |
| `sun` | `TurnSummaryScreen` otherwise |

### Clock

`getTimeColor` (`src/lib/timeColor.ts`): `mint` above 50% of the time left, `tangerine` from 50%, `tomato` from 25%. Used by `CountdownRing` and `TimeBar`.

Avatar, room code and drawing palettes live in `src/lib/constants.ts`. The 12 avatar colors are distinct, ordered so the first players are the easiest to tell apart, also with color blindness.

## Typography

| Token | Value | Source |
| --- | --- | --- |
| `--font-display` | `"Fredoka", ui-rounded, system-ui, sans-serif` | `src/index.css` |
| `--font-sans` | `"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif` | `src/index.css` |

Artboards cannot load remote fonts, so they render with the fallbacks (`ui-rounded`, `system-ui`).

## Spacing

No spacing tokens declared; Tailwind defaults apply.

## Radius

| Token | Value | Source |
| --- | --- | --- |
| `.card-ink` radius | `24px` | `src/index.css` |

## Shadows

| Token | Value | Source |
| --- | --- | --- |
| `.card-ink` shadow | `4px 5px 0` ink | `src/index.css` |
| `.btn-ink` shadow | `3px 4px 0` ink (`1px 1px 0` pressed) | `src/index.css` |

## Motion

No motion tokens declared. The page paint fades in 350ms (no transition with `prefers-reduced-motion`).

## Components

- `.card-ink`: paper surface, `2px` ink border, `24px` radius, hard offset shadow. The signature "sticker" look of the brand.
- `.btn-ink`: button with ink border and hard shadow that sinks when pressed; sets the disabled colors. Add the fill with a utility (`bg-sun` for the primary action).
- `.text-sticker`: paper-colored title with ink outline and shadow, for the logo and the big moments of the game.
