# Krikbuzz Live Design System (Module 6)

## Color Palette (`src/theme/tokens.ts`)

| Token           | Hex       | Usage                                      |
| :-------------- | :-------- | :----------------------------------------- |
| `bgDefault`     | `#07111F` | Application canvas background              |
| `bgNavigation`  | `#0A1525` | Sticky top header & mobile bottom nav      |
| `bgPaper`       | `#101E30` | Primary section cards & scoreboard         |
| `bgElevated`    | `#16283D` | Inner tiles, chase box, over accordions    |
| `bgHover`       | `#1B3048` | Interactive hover surfaces                 |
| `borderDefault` | `#25364B` | Card and control borders                   |
| `borderSubtle`  | `#1B2C40` | Table dividers and track containers        |
| `primaryMain`   | `#22C55E` | Live status & emerald brand accent         |
| `secondaryMain` | `#38BDF8` | Focus rings, chase targets, secondary CTAs |
| `boundaryFour`  | `#3B82F6` | Boundary FOUR delivery badge & accent      |
| `boundarySix`   | `#A855F7` | Boundary SIX delivery badge & accent       |
| `wicket`        | `#EF4444` | WICKET badge & alerts                      |
| `extras`        | `#F59E0B` | Wides, No-balls, Byes, Free Hit banner     |
| `dotBall`       | `#64748B` | Dot delivery badge (`0`)                   |

Team colors stored in PostgreSQL (`Team.primaryColor`) are adjusted via `resolveAccessibleTeamColor()` so dark primaries remain readable against `#101E30` surfaces.

## Typography

- **UI & Tables**: `'Inter', system-ui, sans-serif`
- **Score Numerals**: `'Barlow Condensed', 'Roboto Condensed', 'Inter', sans-serif` with `fontVariantNumeric: 'tabular-nums'` across all changing scores, overs, strike rates, and economies to prevent layout shift (`99 -> 100`, `9.5 -> 10.0`).
- **Live Score Scale**: Responsive `clamp(2.75rem, 6vw, 4.5rem)` (~44px mobile to ~72px desktop).

## Layout & Spacing

- **Spacing Grid**: `8px` unit, `14px`–`16px` card radius, `10px` control radius.
- **Breakpoints**: Mobile-first `320px–767px` (single column + sticky bottom nav + `48px` tap targets), Tablet `768px–1199px`, Desktop `1200px+` (`23% / 52% / 25%` 3-column grid capped inside `1440px` `xl` container).

## Motion Principles

- Restrained `160ms`–`300ms` transitions for live score ticks and `FOUR`/`SIX`/`WICKET` event pills.
- Historical replay (`since` catch-up) suppresses celebratory animations (`latestLiveSeq` only advances on fresh live deliveries).
- Full `@media (prefers-reduced-motion: reduce)` and `useReducedMotion()` compliance.
