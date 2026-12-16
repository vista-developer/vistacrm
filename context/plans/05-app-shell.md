# 05 App Shell

Frontend only. No Prisma, no API, no server changes: everything the shell needs (`user`, `company`, `role`, `isSuperAdmin`, `permissions`) already comes from `GET /auth/me` (`useGetMeQuery`). No real need for backend work was found.

## 1. Goal

Every protected page (`/dashboard`, `/profile`, `/settings/*`) renders inside one `AppShell`. It has a skip link, a sticky header (sidebar toggle, theme toggle, user menu with Profile and Sign out), a desktop sidebar that collapses to an icon rail, and on mobile a fixed bottom nav whose Menu button opens the sidebar as a sheet. The nav shows only what the signed-in user may see: Super Admin sees Dashboard and Settings (Users, Teams, Roles). Admin sees Dashboard and Settings (Users, Teams). Sales sees Settings only if its role has `USERS.view`. Light, dark and system themes work. The developer can test all of this with the keyboard and at mobile width.

## 2. Scope

**In**
- Wire `next-themes` (`ThemeProvider`) in the root layout. The shadcn `Toaster` already calls `useTheme()`, but no provider exists yet.
- Install the shadcn `sidebar` primitive with the CLI (see §6).
- `AppShell`, `AppSidebar`, `AppHeader`, `MobileBottomNav`, `UserMenu`, `ThemeToggle`, `SkipLink` in `client/src/components/layout/`.
- `NAV_ITEMS` rendering through the existing `visibleNavItems(me)`, plus one small `NavItem` field for mobile primary slots.
- A `useSignOut` hook so `UserMenu` and `SignOutButton` share one sign-out path.
- Trim `DashboardPlaceholder` (Q10). Register the new patterns in `ui-registry.md`.

**Out**
- Global search, notifications bell and live notifications (search ships with Accounts/Contacts lists; notifications with their own feature). See Q4.
- Arabic / RTL language toggle (Q6). Breadcrumbs (Q8).
- Nav items for pages that do not exist (Leads, Deals, Tasks, Accounts, ...). Each later feature appends its own `NAV_ITEMS` / `SETTINGS_ITEMS` entry.
- The real dashboard (feature 26). Profile page changes.
- Any change to `components/ui/*` or theme values in `globals.css`. The `--sidebar-*` tokens already exist in `globals.css` and are used as they are.

## 3. Prisma changes

None.

## 4. API contract

None. The shell consumes `GET /auth/me` (existing `authApi.getMe`, tag `Me`) and `POST /auth/logout` (existing `authApi.logout`, which already runs `resetApiState`).

## 5. Service rules

None on the server. Client rules:
- Quote: "Navigation is role-aware for usability; NestJS guards are the security boundary". Nav filtering is UX only. Pages keep their own `PermissionGate` / `SuperAdminGate` + `AccessDenied` fallbacks, and the shell never replaces them.
- Quote: "Frontend mirrors this with `PermissionGate` and permission-aware navigation — UX only, never the boundary."
- Nav visibility comes only from `visibleNavItems(me)` / `visibleSettingsItems(me)` in `lib/navigation.ts` (which use `can()` and the `"superAdmin"` requirement). Do not add a second permission check path in components. Roles stays `requires: "superAdmin"`.
- No server data in Redux slices. The sidebar open/collapsed state lives in the sidebar primitive's own cookie, and the theme lives in `next-themes` localStorage. Do not add a UI slice.
- No AuditLog, no events.

## 6. Frontend contract

### shadcn primitives (CLI only, existing `components.json`)
- `npx shadcn@latest add sidebar`. A dry run (verified) creates `ui/sidebar.tsx`, `ui/sheet.tsx`, `ui/tooltip.tsx` and `hooks/use-mobile.ts`. It skips button/input/separator/skeleton as identical and adds no new npm package (`cn` is already installed). After install, record in `library-docs.md`: the cookie name, the keyboard shortcut (shadcn default `Ctrl/Cmd+B`), the mobile breakpoint in `use-mobile.ts` (shadcn default 768px = `md`), and the `collapsible` modes. Read these values from the generated file. Do not assume them.
- `npx shadcn@latest add avatar` for the user menu trigger (initials only, no image).
- Already installed and reused: `dropdown-menu`, `button`, `separator`, `skeleton`, `badge`.

### Store
No new RTK Query slice or endpoints. Reuse `useGetMeQuery` and `useLogoutMutation`. No tag changes.

### `lib/navigation.ts` (edit)
- Add an optional field `mobilePrimary?: boolean` to `NavItem`. Set it to `true` on Dashboard. Later features set it on Leads, Deals and Tasks, as ui-rules requires.
- Add `isNavItemActive(pathname, href)`: `pathname === href || pathname.startsWith(href + "/")`. Use it in the shell and in `SettingsNav`, replacing the inline copy there.
- `NAV_ITEMS`, `SETTINGS_ITEMS`, `visibleNavItems` and `visibleSettingsItems` otherwise stay unchanged.

### `hooks/useSignOut.ts` (new)
Takes the logic from `SignOutButton`: `logout()` then `router.replace("/login")`. Returns `{ signOut, isSigningOut }`. `SignOutButton` uses it, or is deleted if Q10 leaves it unused.

### Root layout `app/layout.tsx` (edit)
- Add `suppressHydrationWarning` on `<html>`. Keep `lang="en"` and set no `dir` (Q6).
- Add `components/providers/ThemeProvider.tsx` (client, named export), which wraps `next-themes` with `attribute="class"`, `defaultTheme="system"`, `enableSystem` and `disableTransitionOnChange`. It wraps `StoreProvider` and `Toaster`, so the Toaster gets the theme too.
- Do not change the fonts or `globals.css`.

### Protected layout `app/(protected)/layout.tsx` (edit)
- Becomes `<AuthGate><AppShell>{children}</AppShell></AuthGate>`. The `main` element moves into `AppShell`.
- `AuthGate` change: its loading and error branches render inside `<main id="main" className="w-full px-4 py-6 sm:px-6 lg:px-8">`, so a landmark exists before the shell mounts. Its behaviour does not change.
- Optional, per Q1: read the sidebar cookie with `await cookies()` and pass `defaultOpen` to `AppShell`, so a collapsed sidebar does not flash open on load.

### Components (`client/src/components/layout/`, named exports, client components)

| Component | Contract |
| --- | --- |
| `AppShell` | Props `{ children, defaultOpen?: boolean }`. Renders `SidebarProvider` → `SkipLink`, `AppSidebar`, then `SidebarInset` containing `AppHeader` and `<main id="main" tabIndex={-1} className="w-full px-4 py-6 sm:px-6 lg:px-8 …">`. The main area gets extra bottom padding below `md` so the bottom nav never covers content. Then `MobileBottomNav`. Reads `me` from `useGetMeQuery()`; `AuthGate` guarantees it is loaded. |
| `SkipLink` | `<a href="#main">Skip to main content</a>` as the first focusable element. It is `sr-only` until focused, then a fixed, visible control at the top start corner, styled with `buttonVariants` and semantic tokens only. |
| `AppSidebar` | `Sidebar collapsible="icon"` (Q1) + `SidebarRail`. **Header:** brand mark reused from `LoginBrandPanel` (`ShieldCheckIcon` + "Vista CRM"), with `me.company.name` as muted subtext that hides in icon mode. **Content:** one `SidebarGroup` with a `<nav aria-label="Main">` around `SidebarMenu`, holding the items from `visibleNavItems(me)`. Each item is a `SidebarMenuButton` rendering a Next `Link`, with `isActive` from `isNavItemActive`, `aria-current="page"` when active, and `tooltip={label}` for icon mode. Settings is one item, active for every `/settings/*` route (Q9). **Footer:** none (Q7). On mobile the same component renders as the primitive's sheet. Clicking a link there closes it (`setOpenMobile(false)`). |
| `AppHeader` | `<header>`, sticky `top-0`, `bg-background`, bottom border, and a z-index above content. From start to end: `SidebarTrigger` (`md` and up, accessible name "Toggle sidebar"), the brand mark below `md`, a flex spacer, `ThemeToggle`, `UserMenu`. No page title, search or bell (Q4, Q8). |
| `ThemeToggle` | Icon-only `DropdownMenu` trigger, `aria-label="Change theme"`. It shows one static icon so the server render matches the client. It has a `DropdownMenuRadioGroup` with Light, Dark and System, whose value is `theme` from `useTheme()`. Content renders only when the menu is open, so it has no hydration mismatch. Do not use `dark:` classes. |
| `UserMenu` | `DropdownMenu` trigger: an `Avatar` with initials from `me.user.name`, plus accessible name "Account menu". The label shows name, email and role name, plus a `Badge` "Super Admin" when `me.isSuperAdmin`. Items: Profile (link to `/profile`), separator, Sign out (`useSignOut`, disabled while pending). |
| `MobileBottomNav` | `<nav aria-label="Primary">`, `fixed bottom-0 inset-x-0`, `md:hidden`, `bg-background`, top border, safe-area bottom padding. Slots: the `visibleNavItems(me)` items with `mobilePrimary` (today only Dashboard), then a **Menu** button that calls `setOpenMobile(true)` to open the sidebar sheet, which holds every authorized item (Q2). Each slot shows an icon and a text label, with `aria-current` on the active slot. Active style is foreground with a muted background (ui-rules). |

### Existing components touched
- `SettingsNav`: no layout change (Q9). Switch it to `isNavItemActive`.
- `DashboardPlaceholder`: remove the Profile, Settings and Sign out buttons, since the shell carries them. Keep the identity card (Q10).
- `SignOutButton`: switch to `useSignOut`, or delete it if unused (Q10).

### States
- **Loading:** `AuthGate` skeleton (unchanged), without the shell. The shell never renders without `me`.
- **Error / 401:** `AuthGate` (unchanged).
- **Empty nav:** Dashboard always has `requires: null`, so the nav is never empty. Settings is hidden when `visibleSettingsItems(me)` is empty.

### PermissionGate usage
The shell does not wrap items in `PermissionGate`. It filters through `visibleNavItems` / `visibleSettingsItems`, which use the same `can()` as `PermissionGate`, plus the `"superAdmin"` rule. `refetchOnFocus` in `AuthGate` keeps the nav current after a role edit.

### Registry (`ui-registry.md`)
Register `AppShell`, `AppSidebar`, `AppHeader`, `MobileBottomNav`, `UserMenu`, `ThemeToggle`, `SkipLink` and `useSignOut`. Remove `AppShell` from "Planned patterns". Update the `DashboardPlaceholder` / `SignOutButton` entries if they changed.

## 7. Tests

No automated tests (developer decision for this phase). `test-writer` does not run. Manual checklist:

1. **Keyboard:** load `/dashboard` and press Tab. The first stop is "Skip to main content", and it is visible. Press Enter and focus moves to `main`. Header, sidebar and main are separate landmarks (check with a screen reader or the devtools accessibility tree).
2. **Sidebar:** the `Ctrl/Cmd+B` shortcut and the trigger both collapse it to an icon rail, and tooltips show the labels. Reload, and the state persists with no flash open. Active item: `/settings/teams` highlights Settings and has `aria-current="page"`.
3. **Mobile (below 768px):** the sidebar is hidden and the bottom nav shows Dashboard and Menu. Menu opens the sheet with all authorized items. Tapping a link navigates and closes the sheet. Escape closes it and returns focus to Menu. Content at the bottom of a long page (the Users table) is not hidden behind the bar.
4. **Theme:** switch Light, Dark and System. The choice persists across reload. System follows the OS. A toast uses the same theme. No hydration warning in the console.
5. **Permissions:** as **Super Admin**, the nav shows Dashboard and Settings, and settings sub-nav shows Users, Teams and Roles. As **Admin**, it shows Dashboard and Settings, the sub-nav shows Users and Teams with no Roles, and visiting `/settings/roles` shows `AccessDenied`. As **Sales** (no `USERS.view`), the nav shows Dashboard only, and visiting `/settings/users` shows `AccessDenied`. While signed in as Admin, have a Super Admin revoke `USERS.view` from the Admin role. Refocus the Admin tab and Settings disappears.
6. **User menu:** shows name, email and role, plus the Super Admin badge only for a Super Admin. Profile opens `/profile`. Sign out lands on `/login` without `next=`, and Back does not show protected content.
7. `cd client && npx tsc --noEmit && npm run lint && npm run build` pass.

## 8. Work split

- `frontend-ui` only: shadcn installs, providers, layouts, `components/layout/*`, `lib/navigation.ts`, `hooks/useSignOut.ts`, placeholder trim.
- `db-schema`, `backend-api`, `test-writer`: do not run.
- `invariant-reviewer` reviews the diff, then `docs-keeper` updates `build-plan.md`, `progress-tracker.md`, `ui-registry.md` and `library-docs.md` (sidebar and next-themes notes).
- Nothing runs in parallel, since there is a single builder.

## 9. Open questions

**Resolved 2026-12-14:** the developer accepted every recommended answer (Q1–Q11).

**Revised after the developer's manual test (2026-12-14):** the header now shows the page title only (no description) (route map `getPageMeta`), replacing "no page title" (Q4/Q8 header part); Settings uses top link tabs (`SettingsTabs`) instead of the side `SettingsNav` (Q9); UserMenu shows one role label; shell uses a `bg-muted/40` background with full-width content in `ContentSurface` panels.

Each question has a recommended answer. The builder follows the recommendation unless the developer says otherwise.

1. **Desktop sidebar collapse mode.** Recommend `collapsible="icon"` (icon rail with tooltips) plus `SidebarRail`, persisted by the primitive's cookie and read in the protected layout via `cookies()` as `defaultOpen`. The alternative is `offcanvas`, which hides it fully.
2. **Mobile Menu: separate sheet or the sidebar's own sheet?** Recommend reusing the sidebar's mobile sheet (`setOpenMobile(true)`): one nav source and no second drawer component. Today's bottom nav is Dashboard and Menu only. Leads, Deals and Tasks join as their features ship (`mobilePrimary`). The alternative is a separate `Sheet` listing only the non-primary items.
3. **Mobile bottom nav with only 2 slots for now.** Recommend shipping it as is (Dashboard and Menu), not padding it with Settings or Profile, so the slot order in ui-rules stays stable.
4. **Header search and notifications.** ui-rules lists both, but neither backend exists. Recommend leaving both out for now, rather than showing dead disabled controls. Search arrives with the Accounts/Contacts lists (06/07), and the bell with the notifications feature. The alternative is a disabled placeholder input and bell.
5. **Theme toggle options and default.** Recommend Light, Dark and System in a dropdown, with `defaultTheme="system"` and storage in `next-themes` localStorage. The alternative is a single light/dark button.
6. **RTL / Arabic toggle.** Recommend later: keep `lang="en"` with no `dir`. New shell components use logical classes only (`ps/pe/ms/me/start/end`, sidebar `side` default) so RTL works later without rework. A language toggle needs i18n strings and a package choice. No i18n library is on the approved list, so that is a separate decision.
7. **Where Profile and Sign out live.** Recommend the header `UserMenu` only, which matches the ui-rules note "sticky top header (… profile)". Do not also put them in the sidebar footer. The alternative is a sidebar-footer user block, as in the shadcn sidebar-07 example.
8. **Breadcrumbs.** Recommend none in 05. Pages already have an `h1`, and settings has its sub-nav. Revisit with record detail pages (06+), which would need the shadcn `breadcrumb` primitive.
9. **Settings sub-nav inside the shell.** Recommend keeping `SettingsNav` as it is (horizontal on mobile, a 14rem column at `lg`), with Settings as a single sidebar item. The alternative is expanding Settings into `SidebarMenuSub` children in the sidebar and dropping `SettingsNav`. That duplicates nav on mobile and gets crowded as features 09, 13 and others add settings pages.
10. **Dashboard placeholder.** Recommend keeping the identity card (name, email, role, Super Admin badge) until feature 26, and removing its Profile, Settings and Sign out buttons. `SignOutButton` then has no callers. Recommend deleting it and its registry entry in favour of `useSignOut`, rather than keeping dead code.
11. **Brand in the sidebar.** Recommend reusing the `LoginBrandPanel` mark (`ShieldCheckIcon` + "Vista CRM"), with the company name as subtext. In icon mode only the mark shows. The alternative is a real logo asset: none exists in `client/public`, and the developer would have to supply one.
