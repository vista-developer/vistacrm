# UI Tokens

The installed shadcn preset is the visual source of truth.

The project's shadcn theme is **already set up by the developer**. `client/components.json` and `client/app/globals.css` are the source of truth for preset, colors, radius, font and icon library. The AI agent never changes the theme, the palette, fonts or generated component classes unless explicitly asked. Do not introduce a second palette.

## Usage

| Purpose              | Utilities                                           |
| -------------------- | --------------------------------------------------- |
| Page                 | `bg-background text-foreground`                     |
| Card                 | `bg-card text-card-foreground border-border`        |
| Primary action       | `bg-primary text-primary-foreground`                |
| Secondary action     | `bg-secondary text-secondary-foreground`            |
| Muted content        | `bg-muted text-muted-foreground`                    |
| Destructive          | `text-destructive` or shadcn destructive variant    |
| Form control         | `border-input`, `focus-visible:border-ring`, `focus-visible:ring-ring/50` |
| Charts               | `var(--chart-1)` … `var(--chart-5)`                 |

### Sidebar icon tokens

`nav-blue`, `nav-violet`, `nav-teal`, `nav-amber`, `nav-rose`, `nav-green` (light and dark, in `globals.css`) colour the main navigation icons only: a tinted box with an icon of the same colour (developer decision, 2026-12-15). Set them through `tone` in `client/src/lib/navigation.ts`. They are decoration; do not use them for status, badges, buttons or charts.

`tag-<color>-bg` and `tag-<color>-fg` for the six tag colours (light and dark, in `globals.css`) colour a whole tag: background and text (developer decision, 2026-12-16). Use them only through `TagBadge` and `lib/tag-colors.ts`, only for tags. Keep each pair at 4.5:1 or better.

`lead-new`, `lead-atc`, `lead-contacted`, `lead-qualified`, `lead-unqualified`, `lead-junk` (dark grey, 2026-12-17), `lead-converted` with `lead-foreground` (white) colour the lead status badge: solid background, white text and icon, the same values in light and dark (developer decision, 2026-12-16). Use them only through `LeadStatusBadge` and the status menu. White text is at least 4.5:1 on each and each is at least 3:1 on the page and card backgrounds.

`stage-open`, `stage-won`, `stage-lost` with `stage-foreground` (white) colour the deal stage badge: blue for open stages, green for Won, red for Lost; solid background, white text and icon (developer decision, 2026-12-16, plan 12 Q4 A). Defined in `:root` only, so light and dark match, with the same values as `lead-new`, `lead-converted` and `lead-unqualified`. Use them only through `StageBadge`. The deal board (feature 13) decides its own column colours.

### Where colour goes

Primary buttons use the plain shadcn `default` variant (solid `primary`). Accent colour is limited to those buttons, the sidebar icons, the active nav item and the theme toggle icon. Surfaces stay neutral. A tinted app-wide palette (60-30-10) and gradient buttons were both tried and rejected as too much (developer decision, 2026-12-15).

### Business status tokens

Status colors are independent from `primary`. Use existing semantic tokens and shadcn Badge variants first. If dedicated `status-*` tokens do not exist in `globals.css`, ask the developer before adding them; until then, map states to the existing Badge variants (default, secondary, destructive, outline) plus an icon/text label.

| State                                    | Token             |
| ---------------------------------------- | ----------------- |
| Won, qualified, completed, active        | `status-success`  |
| Due soon, attempted to contact (ATC), contacted, needs follow-up, awaiting payment | `status-warning`  |
| Lost, overdue, unqualified               | `status-danger`   |
| New, informational                       | `status-info`     |
| Converted, in negotiation                | `status-accent`   |
| Archived, cancelled, neutral             | `status-neutral`  |

Follow-up date badges use the solid `due-*` tokens with white text: `due-overdue`, `due-today`, `due-done`, `due-cancelled` (developer decision, 2026-12-17). Later dates use the neutral secondary badge.

Stage badges use the `stage-*` tokens above. The deals board colours its columns the same way (plan 13 confirms the details).

## Typography

| Element         | Classes                                  |
| --------------- | ---------------------------------------- |
| Page title      | `text-2xl font-semibold tracking-tight` (exception: the protected-shell page title lives in the h-14 `AppHeader` and uses `text-lg font-semibold leading-tight tracking-tight`, developer decision 2026-12-14) |
| Section title   | `text-base font-semibold`                |
| Card title      | `text-sm font-medium`                    |
| Body            | `text-sm`                                |
| Supporting text | `text-sm text-muted-foreground`          |
| Caption         | `text-xs text-muted-foreground`          |
| Money / KPI figure | `text-2xl font-semibold tabular-nums` |

## Shape and spacing

Preserve the classes of generated shadcn components.

- Standard control `h-8`, large `h-9`
- Page gutters `px-4 sm:px-6 lg:px-8`
- Card padding `p-5` or generated spacing; section gap `gap-6`
- Dense table row `h-10`; kanban card `p-3`, column `gap-2`

## Invariants

- shadcn components before any custom primitive
- Semantic theme utilities only — no raw Tailwind palette utilities or hex values
- Dark tokens stay available through the `.dark` variable set
