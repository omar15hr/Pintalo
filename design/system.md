# Pintalo design system

Source: `src/index.css` (Tailwind v4 `@theme` + base layer + `.card-ink`). Only values found there are recorded.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `--color-cream` | `#FFF8EC` | App background | `src/index.css` |
| `--color-ink` | `#1D1B2E` | Text, borders, hard shadows | `src/index.css` |
| `--color-coral` | `#D2401F` | Primary action | `src/index.css` |
| `--color-coral-hover` | `#BE3719` | Primary action hover | `src/index.css` |
| `--color-sun` | `#FFC93C` | Secondary action, highlights | `src/index.css` |
| `--color-sun-hover` | `#F4BD2D` | Secondary hover | `src/index.css` |
| `--color-muted` | `#625D70` | Secondary text | `src/index.css` |
| `--color-border-soft` | `#E3DDD0` | Soft dividers | `src/index.css` |
| `--color-border-dashed` | `#9A93A8` | Dashed placeholders | `src/index.css` |
| `--color-track` | `#E6DFD0` | Progress tracks | `src/index.css` |
| `--color-emerald-accent` | `#2E9C6A` | Success accent | `src/index.css` |
| `--color-emerald-tint` | `#DDF2E7` | Success background | `src/index.css` |
| `--color-emerald-ink` | `#17603F` | Success text | `src/index.css` |
| `--color-rose-tint` | `#FDE7E1` | Error/close background | `src/index.css` |
| `--color-rose-ink` | `#9E2F18` | Error/close text | `src/index.css` |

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
| `.card-ink` shadow | `4px 5px 0 #1D1B2E` | `src/index.css` |

## Motion

No motion tokens declared.

## Components

- `.card-ink`: white surface, `2px solid #1D1B2E` border, `24px` radius, hard offset shadow `4px 5px 0 #1D1B2E`. The signature "sticker" look of the brand.
