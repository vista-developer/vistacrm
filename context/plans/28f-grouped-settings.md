# Feature 28f: Grouped settings

Requested and decided by the developer on 2026-12-25 (`build-plan.md` 28f; `CLAUDE.md` Known conflicts): `/settings` becomes an overview of grouped cards instead of tabs, each card with an icon and a one-line description, and a page opened from it has a "Back to settings" button. The five groups and their members are fixed.

**Frontend only. No Prisma, API or permission change.**

## 1. Goal

Opening **Settings** shows one page with up to five titled groups of cards. A person sees only the cards for pages they can open today, and no empty group. Clicking a card opens the page at its current URL, with **Back to settings** at the top and the page's own name in the header. The row of 18 tabs is gone. The developer can test it by signing in as each built-in role and comparing the cards with the table in 5.2.

## 2. Scope

**In**

- `/settings` overview, replacing today's redirect to the first permitted page.
- One list in `client/src/lib/navigation.ts` for groups, labels, descriptions, icons, links and permissions.
- "Back to settings" on the 18 pages; back links on the two nested pages.
- Correct header titles. The header has the page's only `h1`, and today 12 of the 18 pages (Users, Teams, Company and others) show just "Settings" there. The active tab was what named the page, so removing the tabs without this would leave those pages unnamed.
- Removal of `SettingsTabs`.

**Out**

- Any change to a URL, a page's content, a page's `PermissionGate` / `SuperAdminGate`, or a default role.
- Searching settings, or adding them to global search (it covers records only today).
- New unsaved-changes guards. Company, Roles and the other settings forms do not guard leaving through a link today; the back link behaves as the tabs did.
- `ReportsTabs`, which keeps its tabs.
- Feature 28 Part B.

## 3. Prisma changes

None. No migration, no seed change.

## 4. API contract

None. No route is added or changed. The overview uses the already loaded `GET /auth/me` data (`useGetMeQuery`).

## 5. Service rules

No server work: no scope, transaction, domain event or AuditLog change. The rules below are client rules. They are UX only; the NestJS guards remain the boundary ("Frontend mirrors this with `PermissionGate` and permission-aware navigation — UX only, never the boundary").

### 5.1 Groups, cards and permissions

This is the exact content of `SETTINGS_GROUPS`, in display order. Every `requires` value was checked against the gate in the page's `page.tsx` and matches. Icons are the ones the tabs use today.

| Group (`key`) | Label | Description | Path | Icon | Requires |
| --- | --- | --- | --- | --- | --- |
| **Company & people** (`company`) | Company profile | Your firm's details, logo, bank details and VAT rate. | `/settings/company` | `Building06Icon` | SETTINGS configure |
| | Users | The people who can sign in, with their roles and teams. | `/settings/users` | `UserMultiple02Icon` | USERS view |
| | Teams | Your teams, with their managers and members. | `/settings/teams` | `UserGroupIcon` | USERS view |
| | Roles & permissions | What each role can see and do. | `/settings/roles` | `UserShield01Icon` | `"superAdmin"` |
| **Sales** (`sales`) | Lead sources | Where leads come from, in the order staff see them. | `/settings/lead-sources` | `Megaphone01Icon` | LEADS configure |
| | Tags | The labels staff can put on records. | `/settings/tags` | `Tag01Icon` | LEADS configure |
| | Deal stages | The steps a deal goes through and the chance to win at each. | `/settings/pipelines` | `KanbanIcon` | DEALS configure |
| | Follow-ups | The follow-ups planned automatically for new leads. | `/settings/follow-ups` | `RepeatIcon` | SETTINGS configure |
| **Catalog & billing** (`catalog`) | Services | The services you sell and their prices. | `/settings/services` | `Briefcase01Icon` | CATALOG view |
| | Packages | Services sold together, and their prices. | `/settings/packages` | `PackageIcon` | CATALOG view |
| | Currencies | The currencies you use, and the default one. | `/settings/currencies` | `Coins01Icon` | SETTINGS configure |
| | Quotations | Numbering, validity and the standard email. | `/settings/quotations` | `Invoice03Icon` | QUOTATIONS configure |
| | Quotation templates | The look and wording of your quotations. | `/settings/quotation-templates` | `Layout01Icon` | QUOTATIONS configure |
| | Proformas | Numbering, time to pay, the standard email and later periods. | `/settings/proformas` | `Invoice01Icon` | PROFORMAS configure |
| **Automation & integrations** (`automation`) | Reminders | Who is reminded, about what, when and how. | `/settings/reminders` | `Notification03Icon` | REMINDERS view |
| | Integrations | Connections to other services, such as Facebook lead ads. | `/settings/integrations` | `PlugSocketIcon` | INTEGRATIONS view |
| **Data & security** (`data`) | Imports | Files imported into leads, companies and contacts, and their results. | `/settings/imports` | `FileImportIcon` | IMPORTS view |
| | Audit log | Who changed what, and when. | `/settings/audit-log` | `FileSearchIcon` | AUDIT_LOG view |

- 18 existing pages, 18 cards, each in exactly one group. **No page is missing from the developer's list.**
- The nested pages (`/settings/quotation-templates/[id]`, `/settings/integrations/meta`, `/settings/integrations/meta/callback`) are reached through their parent and get no card.
- Descriptions say what the page holds, not what the reader can do, because some people have view access only.

### 5.2 What each default role sees

| Role | Cards |
| --- | --- |
| Super Admin | All 18, in five groups |
| Admin | 14, in five groups: all except Company profile, Roles & permissions, Follow-ups and Currencies (Admin has SETTINGS view, not configure) |
| Manager | 5, in three groups: Users, Teams; Services, Packages; Reminders |
| Sales | 2, in one group: Services, Packages |
| Service Staff | None: no Settings item in the sidebar or Menu, and `/settings` shows `AccessDenied` |

This is what the tabs show today. Custom roles follow the same checks.

## 6. Frontend contract

RTK Query: no endpoint or tag change. shadcn primitives to install: none (`card` is installed). Do not modify `components/ui/*` or the theme.

### 6.1 `client/src/lib/navigation.ts`

```ts
export type SettingsItem = Pick<NavItem, "label" | "href" | "icon" | "requires"> & {
  /** One line on the overview card. */
  description: string;
};
export type SettingsGroup = {
  key: "company" | "sales" | "catalog" | "automation" | "data";
  label: string;
  items: SettingsItem[];
};

export const SETTINGS_GROUPS: SettingsGroup[]; // section 5.1
/** Groups with only the items this person may open; empty groups are left out. */
export function visibleSettingsGroups(me: MeResponse | undefined): SettingsGroup[];
/** Where a settings page's back link goes, or null for no link. */
export function settingsBackTarget(
  me: MeResponse | undefined,
  pathname: string,
): { href: string; label: string } | null;
```

- `SETTINGS_GROUPS` replaces `SETTINGS_ITEMS`, and `visibleSettingsGroups` replaces `visibleSettingsItems`; remove the old two. Keep `allowed()` as the only check, with its parameter narrowed to `Pick<NavItem, "requires">`.
- `visibleNavItems` shows Settings when `visibleSettingsGroups(me).length > 0` (same rule as today).
- `PAGE_META`: add one entry per settings item, built from `SETTINGS_GROUPS` with the label as the title. Delete the hand-written entries those replace (imports, audit-log, integrations, services, packages, quotation-templates). Keep `/settings`, `/settings/integrations/meta`, its callback, and the "Edit template" rule.
- `settingsBackTarget`:
  - pathname exactly equal to a settings item's `href`: `{ href: "/settings", label: "settings" }`, only when the person has at least one visible group (otherwise the link would lead to a second "no access" page);
  - `/settings/integrations/meta`: `{ href: "/settings/integrations", label: "integrations" }`, only when the Integrations item is allowed;
  - anything else: `null`.
- Update the `NavItem.group` comment that mentions settings tabs.

The gates in each `page.tsx` stay as they are. They are a second check on direct URLs and must not be replaced by the overview's filter.

### 6.2 Components and routes

| File | Change |
| --- | --- |
| `app/(protected)/settings/page.tsx` | Server Component that renders `<SettingsOverview />`. The redirect goes |
| `app/(protected)/settings/layout.tsx` | `flex flex-col gap-4`; `<SettingsBackLink />` then `{children}` |
| `components/settings/SettingsOverview.tsx` | New, client. The groups |
| `components/settings/SettingsCard.tsx` | New. One card link |
| `components/settings/SettingsBackLink.tsx` | New, client. `usePathname` + `useGetMeQuery` + `settingsBackTarget`; renders `BackButton` or nothing. Do not use `useSearchParams` |
| `components/common/BackButton.tsx` | Optional `showBackTo?: boolean` (default false): the visible text becomes `Back to {label}`. Every existing use outside Settings stays the same |
| `components/settings/SettingsTabs.tsx` | Delete |
| `QuotationTemplateEditor.tsx` | Its `BackButton`: `label="quotation templates" showBackTo`; same `href` |
| `SendProformaDialog.tsx`, `QuotationTemplateEditor.tsx` | Visible text "Settings > Company" becomes "Settings > Company profile" |

**`SettingsOverview`**

- `me` undefined: render `null`. No groups: `<AccessDenied />`, as today.
- Otherwise a `flex flex-col gap-8` stack directly on the page background, with no `ContentSurface` (cards must not sit inside a panel). Each group is a `<section aria-labelledby>` with an `h2` (`text-base font-semibold`) and a `<ul>` of cards.
- Grid: each section is an `@container`; the list is `grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4`. Container widths are used because the sidebar takes a large, collapsible part of the screen.

**`SettingsCard`**

- `<li>` > `<Link>` > shadcn `Card size="sm"` with `h-full`. The whole card is one link, with nothing else clickable inside.
- Content: a neutral icon tile (`size-9 rounded-lg bg-muted`, icon `size-5`, `aria-hidden`), then `CardTitle` and `CardDescription`. Text wraps and is never cut off. No accent colour on the icons (`ui-tokens.md`, "Where colour goes").
- Link: `aria-labelledby` the title and `aria-describedby` the description, so a screen reader hears a short name first. `rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50`. Hover strengthens the card's ring (`ring-foreground/25`), with a colour transition only.

### 6.3 Back links on nested pages

| Page | Back link |
| --- | --- |
| The 18 pages in 5.1 | **Back to settings** → `/settings` |
| Quotation template editor | **Back to quotation templates** → `/settings/quotation-templates`, from the editor's own button. The layout adds none |
| Meta lead ads | **Back to integrations** → `/settings/integrations` |
| Meta callback | None. It keeps its own "Back to integrations" button on a cancelled or failed sign-in, and shows nothing to click while the one-time code is being used |

- **Unsaved changes:** `useUnsavedChangesGuard` holds back clicks on real `<a href>` links. `BackButton` is one, so the editor's "Discard unsaved changes?" dialog keeps working. Never replace it with a button that calls `router.push` or `router.back`.
- **OAuth callback:** its URL is registered with Meta and must not change. The layout must always render the same tree (`<SettingsBackLink />` then `{children}`, never a different wrapper per path), so the callback is not remounted when it cleans its address and the code is not sent twice.
- The link always goes to these fixed places, also when someone arrived from elsewhere (for example from Send proforma or an import message). The browser's Back button still returns them there.

### 6.4 What depended on the tabs or the redirect

- Sidebar and mobile Menu link to `/settings` and stay active on every sub-page (`isNavItemActive`). No change.
- Browser Back from a settings page now returns to the overview; before, the redirect replaced that history entry.
- Global search, breadcrumbs (there are none), the user menu, emails and the Meta notice link (`/settings/integrations/meta`) do not use the tabs. Links straight to a settings page keep working.
- A server message still says "Settings > Company" (`auto-proforma-rules.ts`). It stays understandable, so no backend change is made for it.

### 6.5 States

- **Loading:** `AuthGate` shows "Loading your session" and renders no page until permissions are loaded, so no card or `AccessDenied` flashes. No extra skeleton.
- **Error:** `AuthGate` shows the session error with Retry.
- **Permissions changed meanwhile:** `/me` is read again on window focus, and the cards follow.
- **Keyboard:** Tab goes through the cards in reading order, Enter opens one, and the focus ring is visible. On a page, the back link is the first stop in the content.
- **390 px:** one column, no sideways scroll, and the last card clears the bottom navigation (the shell's padding).
- **Dark view:** theme tokens only, no `dark:` classes.

## 7. Tests

- **Automated: none.** The project's process is no automated test step per feature (developer, 2026-12-14), the client has no test runner, and no permission, scope, money or endpoint behaviour changes on the server. Do not add a test package.
- **Checks:** client `npx tsc --noEmit`, `npm run lint`, `npm run build`. `grep` finds no `SettingsTabs`, `SETTINGS_ITEMS` or `visibleSettingsItems` in `client/src`.
- **Reviewer focus:** each `requires` in `SETTINGS_GROUPS` equals its page's gate; no page gate changed; the callback is not remounted.

**Manual browser test**

1. As Super Admin, open Settings: five groups, 18 cards, no tabs.
2. Open Users: the header says "Users". **Back to settings** returns to the overview. Repeat with a few cards in other groups.
3. Open Quotation templates and a template, change its name, click **Back to quotation templates**: the unsaved-changes dialog appears. "Keep editing" stays; discarding goes to the list.
4. Open Integrations, then Meta lead ads: **Back to integrations** works. If Meta is set up, press Connect or Reconnect and cancel at Facebook: the "You cancelled" message appears. Then connect once fully: it ends on the Meta page.
5. Sign in as Admin, Manager and Sales: the cards match 5.2. As Sales, type `/settings/users`: "You don't have access to this page".
6. As Service Staff: no Settings in the menu, and `/settings` shows the same message.
7. At 390 px and in dark view: one column, readable cards, nothing hidden behind the bottom bar. Tab and Enter work on desktop.

## 8. Work split

1. `frontend-ui`: all of section 6. `db-schema`, `backend-api` and `test-writer` do not run.
2. `invariant-reviewer`: one pass, with the focus in section 7.
3. `docs-keeper`:
   - `build-plan.md` and `progress-tracker.md`: the 28f status and entry.
   - `ui-registry.md`: replace the `SettingsTabs` entry with `SettingsOverview`, `SettingsCard` and `SettingsBackLink`; add `showBackTo` to `BackButton`; correct the lead sources and tags page note that says "`SettingsTabs` sits above".
4. Orchestrator (files `docs-keeper` does not own):
   - `ui-rules.md`, Layout rules: the sub-sections line names Settings and `SettingsTabs` as the tab example. Settings is now the grouped overview; Reports is the tab example.
   - `CLAUDE.md`: the 28f row says "Planned ... plan to follow"; point it at this plan.
   - `project-overview.md`: the route list has no `/settings` overview.

Leave the existing local changes to `client/package-lock.json`, `server/package-lock.json` and `server/.env.example` alone.

## 9. Questions (all answered)

**Answered by the developer, 2026-12-26: keep "Deal stages" (Q1).**

1. **Should the "Deal stages" page be renamed "Pipelines"?** The developer's list says "Pipelines", but the page has been called "Deal stages" since feature 12, there is only one pipeline, and its messages say "Deal stages". The list may simply have used the URL's name. **Recommended: keep "Deal stages".** If "Pipelines" is chosen, only the label in `SETTINGS_GROUPS` changes, and the card and header title follow.

"Company profile" and "Roles & permissions" replace the tab names "Company" and "Roles", because the developer's list names them that way.
