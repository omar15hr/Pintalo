# Pintalo design system

Source: `src/index.css` (Tailwind v4 `@theme` + base layer + `.card-ink`). Only values found there are recorded.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `--color-cream` | `#7DF9FF` | Accent panels (page background is `#FFFFFF`) | `src/index.css` |
| `--color-ink` | `#14007A` | Text, borders, hard shadows | `src/index.css` |
| `--color-coral` | `#F0003C` | Primary action | `src/index.css` |
| `--color-coral-hover` | `#C70032` | Primary action hover | `src/index.css` |
| `--color-sun` | `#FFE600` | Secondary action, highlights | `src/index.css` |
| `--color-sun-hover` | `#F5D400` | Secondary hover | `src/index.css` |
| `--color-muted` | `#5A4B9A` | Secondary text | `src/index.css` |
| `--color-border-soft` | `#00D4FF` | Soft dividers | `src/index.css` |
| `--color-border-dashed` | `#7A55F5` | Dashed placeholders | `src/index.css` |
| `--color-track` | `#7DF9FF` | Progress tracks | `src/index.css` |
| `--color-emerald-accent` | `#00C853` | Success accent | `src/index.css` |
| `--color-emerald-tint` | `#8CFFBE` | Success background | `src/index.css` |
| `--color-emerald-ink` | `#005C2E` | Success text | `src/index.css` |
| `--color-rose-tint` | `#FFC2D1` | Error/close background | `src/index.css` |
| `--color-rose-ink` | `#A80029` | Error/close text | `src/index.css` |

Avatar and drawing palettes (`src/lib/constants.ts`) are game content, not UI tokens.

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
| `.card-ink` shadow | `4px 5px 0 #14007A` | `src/index.css` |

## Motion

No motion tokens declared.

## Components

- `.card-ink`: white surface, `2px solid #14007A` border, `24px` radius, hard offset shadow `4px 5px 0 #14007A`. The signature "sticker" look of the brand.
