# UI Rules

## Source of truth

The developer's already-configured shadcn theme. `client/components.json`, generated primitives under `client/components/ui`, and `globals.css` define the system. `ui-registry.md` records composed application patterns after they are built.

## Component rules

- **shadcn/ui only.** Do not add another UI library (no MUI, Chakra, Ant, DaisyUI, etc.)
- **Never modify files in `components/ui/` and never change theme values** unless the developer explicitly asks. Fix layout needs by composition in application components
- Never hand-roll UI primitives. Install missing ones with the shadcn CLI (`npx shadcn@latest add <component>`) using the existing configuration
- Use installed primitives first (button, input, label, card, table, dialog, sheet, select, combobox, tabs, badge, dropdown-menu, popover, calendar, textarea, switch, scroll-area, skeleton, sonner)
- Keep generated geometry; no page-local shape overrides on generated controls
- Compose around primitives; never edit a primitive for a page-local need
- Lucide icons at the size inherited from the primitive
- Named exports for reusable components (Next route entries may default-export)

## Layout rules

- Mobile-first
- Protected pages: sticky top header (global search, notifications, profile) + full-width content `w-full px-4 py-6 sm:px-6 lg:px-8`; collapsible desktop sidebar
- Mobile: fixed bottom navigation (Dashboard, Leads, Deals, Tasks, Menu); the Menu drawer carries Accounts, Contacts, Clients, Billing, Services, Reports and Settings by permission
- Record detail pages: header (name, status, owner, primary actions) + two-column layout on desktop — left tabs (Overview, Timeline, Tasks, Files), right summary/related records; stacked on mobile
- Deals board: horizontal scroll of stage columns with snap on mobile; a list view toggle must always exist as the accessible alternative to drag-and-drop
- Login is a single focused card without protected navigation
- Tables scroll horizontally on small screens instead of compressing columns

## Lists and filters

- Every list has server-side pagination, search, sort and filters; filter state lives in the URL query
- Owner filter defaults to the current user for Reps and "All in scope" for Managers/Admins
- Empty, loading (Skeleton) and error states are required for every list
- Bulk actions (reassign, tag, archive, export) appear only when rows are selected and the user has permission

## Forms

- Every input has a visible associated label
- Validation and API errors next to the field, `role="alert"`
- Submit shows disabled/loading state and blocks duplicates
- Dialog forms reset transient state on close
- Destructive actions (archive, mark lost, reassign in bulk) need explicit confirmation language
- Duplicate warnings on create show matching records inline with Open / Link / Create anyway actions
- Mark-as-Lost requires the lost reason field in the same dialog

## Navigation and authorization

- Navigation is role-aware for usability; NestJS guards are the security boundary
- Active nav uses foreground emphasis and a subtle muted background
- Mobile bottom nav exposes the same authorized primary destinations as desktop
- Skip link and semantic `header`, `nav`, `main` landmarks in the protected shell

## Accessibility

- Preserve generated focus-visible styles
- Icon-only actions need accessible names
- Success/error feedback uses live regions
- Never rely on color alone for state — pair status color with text or icon
- Drag-and-drop must have a keyboard path (stage select in the card menu)
- Respect reduced motion

## Color and typography

- Only semantic theme utilities from `ui-tokens.md`
- The application font is whatever the existing theme defines; do not change it
- No raw Tailwind palette utilities, hardcoded colors, or manual `dark:` modifier classes

## Finance workflow screens

- Money is right-aligned with `tabular-nums` and always shows currency (e.g. `AED 1,299.00`)
- Document states (Quotation, Proforma, Billing cycle, Service cycle) use Badge with text label; overdue also shows an icon
- Deal and client detail pages use Tabs: Overview, Quotations, Billing, Services, Documents, Timeline
- Account detail (`/accounts/[id]`) uses the standard record tabs (Overview, Timeline, Tasks, Files) plus Contacts and Deals; when the account is onboarded it shows a link to its `/clients/[id]` page
- Onboarding is a multi-step Dialog or Sheet (Client → Billing mode → Services → Review) using generated form, Select, RadioGroup, Calendar/Popover and Checkbox components
- Package comparison for quotations may reuse the Starter / Essential / Premium card pattern (included/not-included rows with check/x icons) built from Card + Badge + Button
- `/settings/reminders` is a table of rules with a Dialog editor (subject, offset, time, channels, recipients, active Switch)
- Upload of tax invoices/payment proofs uses an input of type file inside a Dialog with filename, size and type validation shown inline
