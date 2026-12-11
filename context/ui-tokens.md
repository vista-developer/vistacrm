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

Pipeline stage colors on the kanban use `--chart-1…5` by stage position, with WON using `status-success` and LOST using `status-danger`.

## Typography

| Element         | Classes                                  |
| --------------- | ---------------------------------------- |
| Page title      | `text-2xl font-semibold tracking-tight`  |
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
