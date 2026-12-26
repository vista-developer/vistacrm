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
- Hugeicons icons at the size inherited from the primitive
- Named exports for reusable components (Next route entries may default-export)

## Layout rules

- Mobile-first
- Protected pages (developer decision, 2026-12-14): sticky top header that carries the page title (the page's only `h1`, from `getPageMeta` in `lib/navigation.ts`; title only, no description), plus the notifications bell (`NotificationBell`, between the title and the theme toggle, on every protected page and on phones; feature 17), profile menu and theme toggle; global search joins it in a later feature. Collapsible desktop sidebar is the only vertical navigation. Content sits on a soft `bg-muted/40` shell, full available width (no max-width) with generous padding, inside white `ContentSurface` panels that are never nested. Calm and spacious: avoid cards inside cards.
- Sub-sections of a page area (e.g. Reports → Sales, Money, Service work) are URL-driven horizontal link tabs at the top of the content (`ReportsTabs`), not a side sub-nav. Settings is the exception (plan 28f; developer decision, 2026-12-25): `/settings` is an overview of grouped cards (`SettingsOverview`, from `SETTINGS_GROUPS` in `lib/navigation.ts`), and each page opened from it has a "Back to settings" link.
- Mobile: fixed bottom navigation (Dashboard, Leads, Deals, Follow-ups, Menu); the Menu drawer carries Accounts, Contacts, Clients, Billing, Services, Reports and Settings by permission
- Record detail pages: header (name, status, owner, primary actions) + tabs (Overview, Activity) top right beside the back button. Overview on desktop: details and related-record cards on the left, "Next follow-ups" then "Notes and calls" on the right (24rem); stacked on mobile. The Activity tab holds only the timeline. `BackButton` sits above the title card and returns to the list as the user left it.
- Deals board: horizontal scroll of stage columns with snap on mobile; a list view toggle must always exist as the accessible alternative to drag-and-drop
- Login is a split auth page without protected navigation: `LoginBrandPanel` (primary-coloured, `lg` and up only) beside a single focused form column (developer decision, 2026-12-14). Auth pages may use larger hero type (`text-4xl` form heading, `text-5xl`/`text-6xl` brand headline) as the only exception to the typography table; the form's `h1` stays the first heading.
- Tables scroll horizontally on small screens instead of compressing columns

## Lists and filters

- Record lists follow the Companies list (developer decisions, 2026-12-15): `ListPageLayout` is full-bleed and dense with no card or table frame, only the rows scroll, and the column header and pagination stay in view. Toolbar left: search, refresh, Filters, Columns; right: the one primary action. Filters open inline below the toolbar as dropdowns (search inside when there are more than 8 options); active filters show as removable chips while the panel is closed. Every filter field is multi-select (`MultiFilterSelect`): values in one field are OR, fields are AND; only a view switch such as Records: Active / Archived is single choice. Pagination includes rows per page.

- Every list has server-side pagination, search, sort and filters; filter state lives in the URL query
- Owner filter defaults to the current user for Reps and "All in scope" for Managers/Admins
- Empty, loading (Skeleton) and error states are required for every list
- Bulk actions (reassign, tag, archive, export) appear only when rows are selected and the user has permission

## Forms

- Record create/edit forms use a wide right side sheet (`AccountFormSheet` pattern, developer decision, 2026-12-15): two columns, main fields first, the rest under "More details", only required fields marked. Edit sends only the changed fields and loads fresh data on opening.

- Every input has a visible associated label
- Validation and API errors next to the field, `role="alert"`
- Submit shows disabled/loading state and blocks duplicates
- Dialog forms reset transient state on close
- Destructive actions (archive, mark lost, reassign in bulk) need explicit confirmation language
- Duplicate warnings on create show matching records inline with Open / Link / Create anyway actions
- Mark-as-Lost requires the lost reason field in the same dialog

## Navigation and authorization

- Navigation is role-aware for usability; NestJS guards are the security boundary
- The active sidebar row uses a light tint of that item's own icon colour (the same tint as its idle icon box) with a darker label of the same colour; an item without a colour gets a muted row (developer decision, 2026-12-16)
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

## Phone and date fields

- Every phone number is entered through `PhoneInput` (react-phone-input-2), never a plain text or `tel` input (developer decision, 2026-12-17)
- Every date is entered through `DatePicker`: our calendar popover on larger screens, the native date input on phones (developer decision, 2026-12-17)
- A form that continues from a record shows what that record already holds as read-only text and asks only for what is missing (convert lead; developer decision, 2026-12-17)

## Finance workflow screens

- Money is right-aligned with `tabular-nums` and always shows currency (`AED 1,299`, `AED 1,299.50`), through `formatMoney`; recurring prices add the period (`AED 1,000/m`, `/q`, `/y`) through `MoneyValue`
- Document states (Quotation, Proforma, Billing cycle, Service cycle) use Badge with text label; overdue also shows an icon
- Deal and client detail pages use Tabs: Overview, Quotations, Billing, Services, Documents, Timeline
- Account detail, shown to staff as Company (`/companies/[id]`; label "Company", developer decision 2026-12-14) uses the standard record tabs (Overview, Activity) plus Contacts and Deals; when the account is onboarded it shows a link to its `/clients/[id]` page
- Onboarding is a multi-step Dialog or Sheet (Client → Billing mode → Services → Review) using generated form, Select, RadioGroup, Calendar/Popover and Checkbox components
- Package comparison for quotations may reuse the Starter / Essential / Premium card pattern (included/not-included rows with check/x icons) built from Card + Badge + Button
- `/settings/reminders` (feature 17) is one `SettingRow` per subject (only Follow-ups today) holding its rules as a dense `divide-y` list of `ReminderRuleRow`s (plain-language summary, active `Switch`, Edit/Delete menu), not a table, with an Add/Edit `ReminderRuleDialog` (when, day and time or minutes before, send to, how, one message per person) and an `AlertDialog` to delete. Without `REMINDERS.configure` it is read-only
- The notifications bell: ghost icon button with a small solid count `Badge` ("9+" above 9), a `Popover` list (mark read on click, Mark all as read, Show more), polled every minute; a new one while the app is open shows one sonner toast with **Open**
- Files on a lead, company, contact or deal use the Files card (`RecordFiles` inside `RecordFileDrop`): no upload dialog, errors shown on the file's own row
- Upload of tax invoices/payment proofs uses an input of type file inside a Dialog with filename, size and type validation shown inline
