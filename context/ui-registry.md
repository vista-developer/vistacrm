# UI Registry

Record each composed application pattern here after it is built, so later sessions reuse it instead of reinventing it. Use this template per entry:

```
### ComponentName

Files: `client/components/<area>/ComponentName.tsx`
Last updated: YYYY-MM-DD

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | |
| Primary text | |
| Secondary text | |
| Spacing | |
| Interactive states | |
| Feedback | |
| Accent | |

**Pattern notes:** when to use it, what it composes, what not to change.
```

## Registered patterns

Paths follow the developer decision on `client/src/` (see `CLAUDE.md`).

### PasswordInput

Files: `client/src/components/auth/PasswordInput.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inherits shadcn `Input`; toggle is shadcn `Button variant="ghost" size="icon-sm"` |
| Primary text | Input text (inherited) |
| Secondary text | Caps Lock hint `text-xs text-muted-foreground` |
| Spacing | Input `pe-11` to leave room for the toggle; toggle `absolute end-0.5 top-1/2 -translate-y-1/2` |
| Interactive states | Toggle has `aria-pressed`; `disabled` passes through to input and toggle |
| Feedback | Caps Lock hint is `role="status"` and linked through `aria-describedby` |
| Accent | None |

**Pattern notes:** Use for every password field (login, change password). It takes the same props as `Input` except `type`. Icons are Hugeicons `ViewIcon` / `ViewOffSlashIcon`. The toggle's `aria-label` stays "Show password" while `aria-pressed` changes, which is a known wording gap to fix in a later accessibility pass. Pass `capsLockHint={false}` to turn off the hint.

### LoginBrandPanel

Files: `client/src/components/auth/LoginBrandPanel.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `bg-primary text-primary-foreground`; `hidden ... lg:flex` (desktop only); `min-h-dvh`; grid pattern at `opacity-10` using `currentColor` |
| Primary text | `text-primary-foreground`; headline `text-5xl leading-tight font-medium xl:text-6xl` |
| Secondary text | `text-primary-foreground/80` body, `/65` second headline line, `/70` footer line |
| Spacing | `px-10 py-10 xl:px-16`; hero block `my-auto pt-16 pb-10`; feature list `mt-10 pt-5` |
| Interactive states | None (decorative; grid is `aria-hidden`) |
| Feedback | None |
| Accent | Logo box border `border-primary-foreground/40`; rule `bg-primary-foreground/60`; divider `border-primary-foreground/20` |

**Pattern notes:** Left column of the split login layout. Hero copy and the feature list are content, so edit them there and not in the page. Do not change the `lg:` breakpoints without also changing the split layout below.

### AuthPageShell

Files: `client/src/components/auth/AuthPageShell.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `main` is `grid min-h-dvh bg-background lg:grid-cols-2`; footer `border-t border-border` |
| Primary text | Mobile logo `text-lg font-semibold` (hidden from `lg`) |
| Secondary text | Top-right label "Staff sign-in" `text-xs text-muted-foreground`; footer `text-xs text-muted-foreground` |
| Spacing | Form column `flex min-h-dvh flex-col px-6 py-8 sm:px-12 lg:px-10 lg:py-10 xl:px-20`; content area `flex flex-1 items-center justify-center py-16 sm:py-20` |
| Interactive states | None on the layout itself |
| Feedback | None |
| Accent | Mobile logo mark `bg-primary text-primary-foreground` |

**Pattern notes:** Takes `ariaLabel` and `children`. Renders `LoginBrandPanel` on the left from `lg` up and the form column on the right; below `lg` only the form column shows, with the logo mark. `main` has `id="main"`. Used by the login, forgot-password and reset-password pages, so a new auth page should use it and not rebuild the layout. `LoginForm` is wrapped in `Suspense` because it reads `useSearchParams`.

### LoginForm

Files: `client/src/components/auth/LoginForm.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (sits on the page background); container `w-full max-w-md` |
| Primary text | Heading `text-4xl font-semibold tracking-tight` |
| Secondary text | Body `text-sm leading-relaxed text-muted-foreground`; eyebrow `text-xs font-semibold uppercase tracking-widest text-primary` |
| Spacing | Header block `mb-10`; fields in `FieldGroup` |
| Interactive states | Submit is shadcn `Button size="lg" className="w-full"`; disabled while submitting or during a 429 countdown; `aria-busy` on the form |
| Feedback | Server error in `Alert variant="destructive"` inside an `aria-live="polite"` wrapper; field errors `FieldError role="alert"` with `data-invalid` and `aria-invalid` |
| Accent | `text-primary` eyebrow; primary submit button |

**Pattern notes:** Uses react-hook-form with zod and `safeNextPath` for the `next` query. If already signed in, it skips the form. Handles 429 by counting down `retryAfterSeconds`. The forgot-password slot (`data-slot="login-forgot-password"`) is filled by a link-variant button to `/forgot-password` (feature 02a). Keep that slot id. Do not add business logic here; it belongs in `authApi`.

### ForgotPasswordForm

Files: `client/src/components/auth/ForgotPasswordForm.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (sits on the page background); container `w-full max-w-md` |
| Primary text | Heading `text-4xl font-semibold tracking-tight` |
| Secondary text | Body `text-sm leading-relaxed text-muted-foreground` |
| Spacing | Header `mb-10` (`mb-6` on the confirmation); fields in `FieldGroup` |
| Interactive states | Submit `Button size="lg" className="w-full"`; "Send another link" is `variant="secondary"`; both disabled while sending or during a 429 countdown; `aria-busy` on the form; "Back to sign in" is a `buttonVariants` link |
| Feedback | One persistent `role="status"` live region in the header so the swap to the confirmation is announced; server error in `Alert variant="destructive"` inside an `aria-live="polite"` wrapper; field errors `FieldError role="alert"` |
| Accent | `text-primary` eyebrow "Account recovery"; primary submit button |

**Pattern notes:** Two states in one component: the email entry form and the confirmation. The confirmation copy is generic ("If an account exists for ..."), so do not change it to reveal whether an account exists. Uses `useForgotPasswordMutation`, react-hook-form with zod, and counts down `retryAfterSeconds` on a 429. Sits inside `AuthPageShell`.

### ResetPasswordForm

Files: `client/src/components/auth/ResetPasswordForm.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; container `w-full max-w-md` |
| Primary text | Heading `text-4xl font-semibold tracking-tight` ("Set a new password" or "Link not valid") |
| Secondary text | Body `text-sm leading-relaxed text-muted-foreground`; eyebrow "Account recovery" `text-xs font-semibold uppercase tracking-widest text-primary` |
| Spacing | Header `mb-10` (`mb-6` on the invalid-link state); actions `mt-6 flex flex-col gap-3 sm:flex-row`; loading state uses `Skeleton` (`h-4 w-32`, `h-10 w-full`) with `aria-busy` |
| Interactive states | Submit `Button size="lg" className="w-full"`, disabled while saving or during a 429 countdown; invalid-link state has "Request a new link" (default `buttonVariants`) and "Back to sign in" (`variant="link"`) |
| Feedback | Server error in `Alert variant="destructive"` inside an `aria-live="polite"` wrapper; invalid link shown in `Alert variant="destructive" role="alert"` using the shared `INVALID_RESET_LINK`; field errors `FieldError role="alert"`; password rules through `PasswordRequirementList` linked with `aria-describedby`; success via sonner `toast.success` |
| Accent | `text-primary` eyebrow; primary submit button |

**Pattern notes:** Reads the token once from the URL fragment (`#token=`) on mount, validates it against the 43-character base64url pattern, then strips the fragment with `history.replaceState`. Keep the token out of the query string. The reset page uses referrer policy `no-referrer`. On success it toasts and calls `router.replace("/login")`. Invalid or expired links show `INVALID_RESET_LINK` from `client/src/lib/constants.ts`. Password rules come from `client/src/lib/password-policy.ts`, the same as `ChangePasswordForm`.

**Invite variant (feature 04):** the same form is reused on `/set-password` for emailed invite links. The invite link uses the same `PasswordResetToken` with a 72-hour expiry instead of the 30-minute reset expiry. Token handling (fragment, `no-referrer`, stripping) is unchanged.

### PasswordRequirementList

Files: `client/src/components/auth/PasswordRequirementList.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Met rule `text-foreground` |
| Secondary text | Unmet or untouched rule `text-muted-foreground` |
| Spacing | `ul` is `flex flex-col gap-1 text-sm`; each `li` is `flex items-center gap-2` |
| Interactive states | None |
| Feedback | Met shows Hugeicons `Tick02Icon`, unmet shows `Cancel01Icon`, each with `aria-hidden`; a `sr-only` " (met)" or " (not met)" is added for screen readers. Rules are unmet until the field is touched |
| Accent | Icon colour follows the text colour |

**Pattern notes:** Takes `password`, `touched` and an optional `id`. Rule order comes from `PASSWORD_RULE_ORDER` and labels from `PASSWORD_RULE_LABELS` in `client/src/lib/password-policy.ts`; change them there, not here. Used by `ChangePasswordForm` and `ResetPasswordForm`. Client messages must match the server verbatim.

### AuthGate

Files: `client/src/components/auth/AuthGate.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Error title via `AlertTitle` |
| Secondary text | Error message via `AlertDescription` |
| Spacing | Loading `min-h-[60svh] gap-4`; error `mx-auto min-h-[60svh] w-full max-w-md gap-4` |
| Interactive states | Retry is shadcn `Button`, disabled while fetching |
| Feedback | Loading skeletons (`Skeleton h-8 w-48`, `h-32 w-full max-w-xl`) with `aria-busy` and `aria-label`; error `Alert variant="destructive"` |
| Accent | None |

**Pattern notes:** Wraps the protected layout (`client/src/app/(protected)/layout.tsx`). It is a UX gate only; the API is the security boundary. On a 401 it redirects to `/login?next=...`, or to `/login` with no `next` after a deliberate sign-out (`authSlice.userSignedOut`). Keep the `userSignedOut` check, because it fixes a blank page on Back.

### ChangePasswordForm

Files: `client/src/components/auth/ChangePasswordForm.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Card` |
| Primary text | `CardTitle` |
| Secondary text | `CardDescription`; rule labels `text-muted-foreground` while unmet or untouched |
| Spacing | `FieldGroup`; rule list `flex flex-col gap-1 text-sm` |
| Interactive states | Submit `Button`, disabled while saving |
| Feedback | Rule list: met `text-foreground` with Tick icon, unmet `text-muted-foreground` with Cancel icon, each with a `sr-only` "(met)" / "(not met)"; server error in `Alert` inside `aria-live`; success via sonner `toast.success`; field errors `FieldError role="alert"` |
| Accent | Tick icon uses the `text-foreground` colour |

**Pattern notes:** Rules come from `client/src/lib/password-policy.ts`. Client messages must match the server verbatim. Server field errors map to `currentPassword` or `newPassword`; other errors show in the alert. After success the form resets and the toast says other sessions were signed out.

### ApiError convention

Files: `client/src/lib/api-error.ts` (type `ApiError` in `client/src/types/index.ts`)
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | Unknown errors show "Something went wrong. Try again." |
| Accent | n/a |

**Pattern notes:** Use `isApiError(err)` to narrow RTK Query errors. Read `message`, `status`, `fieldErrors` and `retryAfterSeconds`. Map `fieldErrors` onto the form fields and show `message` otherwise. Do not show raw server text for unknown errors.

### PermissionGate

Files: `client/src/components/auth/PermissionGate.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (renders children or the fallback) |
| Primary text | n/a (children own their styling) |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a (children keep their own states) |
| Feedback | None; the `fallback` is supplied by the caller |
| Accent | n/a |

**Pattern notes:** UX only. Takes `module`, `action`, an optional `fallback` and `children`, and reads the check through `usePermission` from `@/hooks/usePermission`. Hiding a control here does not secure anything; the API enforces the permission. For a whole page the user must not see, use `AccessDenied` rather than a gate on each control. For Super Admin only controls use `SuperAdminGate` instead.

### AccessDenied

Files: `client/src/components/auth/AccessDenied.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Alert` (default variant) |
| Primary text | `AlertTitle`: "You don't have access to this page" |
| Secondary text | `AlertDescription`: "Ask an administrator to give your role access." |
| Spacing | Container `flex max-w-xl flex-col gap-4` |
| Interactive states | Link to `/dashboard` styled with `buttonVariants({ variant: "secondary" })`, labelled "Back to dashboard" |
| Feedback | The alert itself |
| Accent | None |

**Pattern notes:** Page-level "no access" state for a protected page the user's role cannot open. Do not add a second alert or a retry action. Its file lives under `components/auth/` for now.

### RoleList

Files: `client/src/components/roles/RoleList.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Card`; header `flex flex-row items-center justify-between gap-2` |
| Primary text | `CardTitle` "Roles"; role name `font-medium` inside each button |
| Secondary text | User count `text-xs font-normal text-muted-foreground tabular-nums`; empty state `text-sm text-muted-foreground` |
| Spacing | List `flex flex-col gap-1`; each row button `h-auto w-full flex-col items-start gap-1 py-2 text-start` |
| Interactive states | Selected row is `Button variant="secondary"` with `aria-current="true"`; others `variant="ghost"`; Retry is `secondary`, disabled while fetching |
| Feedback | Loading: `Skeleton h-10` rows with `aria-busy` and `aria-label`; error: `Alert variant="destructive"` |
| Accent | `Badge variant="outline"` for "Built in" and "Default" |

**Pattern notes:** Left pane of the two-pane role editor. The parent passes the Add role control through `action`, already permission gated. Selection is controlled through `selectedId` and `onSelect`.

### RoleEditor

Files: `client/src/components/roles/RoleEditor.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Form has none; sections are shadcn `Card`s |
| Primary text | Role name `text-lg font-semibold`; `CardTitle` "Role details" and "Permissions" |
| Secondary text | `CardDescription` on Permissions |
| Spacing | Form `flex flex-col gap-4`; header `flex flex-wrap items-center justify-between gap-3` |
| Interactive states | Delete is `outline` with `text-destructive`, shown only when deletable; Discard is `secondary` and Save is default, both disabled unless dirty or while saving; locked roles render disabled fields; Make default is a button for Super Admin only (calls `POST /roles/:id/default`) |
| Feedback | Form errors in `Alert variant="destructive"` inside `aria-live="polite"`; field errors `FieldError role="alert"` with `aria-invalid`; a 409 maps to the name field; a 404 shows "This role no longer exists." |
| Accent | `Badge variant="outline"` for "Built in" and "Default" |

**Pattern notes:** Right pane of the two-pane role editor. Reads with `useGetRoleQuery` and uses `currentData`, so a switch between roles never shows the previous role's data. The form is `RoleForm`, keyed by role id so its state resets on switch. Dirty state goes up through `onDirtyChange` so the page can guard navigation. `editable` and `deletable` come from the server; the server enforces them, so the UI state is only a convenience. Delete opens `DeleteRoleDialog`, which is not registered here.

### PermissionMatrixTable

Files: `client/src/components/roles/PermissionMatrixTable.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table`; sticky module cell `bg-card`; group header row `bg-muted/50` |
| Primary text | Module label `font-medium` |
| Secondary text | Group header `text-xs font-medium text-muted-foreground`; module description `text-xs text-muted-foreground` |
| Spacing | Module column `min-w-48`; scope column `min-w-32`; scope trigger `SelectTrigger size="sm" className="w-28"`; capability columns centred |
| Interactive states | `Checkbox` per module and capability; scope `Select` is disabled when View is off; `disabled` disables all controls |
| Feedback | None in the table; the parent shows errors |
| Accent | None |

**Pattern notes:** One row per permission module, grouped by `MODULE_GROUPS`. Turning on any action also turns on View; turning View off clears every action. The module column is sticky (`sticky start-0 z-10`, so it follows the reading direction) so it stays visible when the table scrolls sideways. Checkbox labels are "<module> – <capability>". Labels, groups and capabilities come from `client/src/lib/permission-modules.ts`; change them there.

### UnsavedChangesDialog

Files: `client/src/components/roles/UnsavedChangesDialog.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` |
| Primary text | `AlertDialogTitle`: "Discard unsaved changes?" |
| Secondary text | `AlertDialogDescription`: "Your changes to this role have not been saved." |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel "Keep editing"; action "Discard" as `variant="destructive"` |
| Feedback | Closing the dialog (Escape or overlay) calls `onKeepEditing`, so dismissing always keeps the edits |
| Accent | Destructive action button |

**Pattern notes:** Controlled by `open`. The caller decides what the pending action is and runs it from `onDiscard`. Use it for any in-page navigation that would lose a dirty form. Do not make dismissing it discard changes.

### UserTable

Files: `client/src/components/users/UserTable.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrapper `overflow-x-auto rounded-2xl border border-border`; shadcn `Table` inside |
| Primary text | Name `font-medium`; email below in `text-xs text-muted-foreground` |
| Secondary text | "No team" and "None" in `text-muted-foreground`; "(inactive)" suffix on reporting manager in `text-muted-foreground` |
| Spacing | Table defaults; actions head `w-12` with an `sr-only` "Actions" label |
| Interactive states | Actions trigger is `Button variant="ghost" size="icon-sm"` as `DropdownMenuTrigger` with `aria-label="Actions for <name>"`; menu `align="end" className="w-56"`; Deactivate is `variant="destructive"`; trigger renders only when an action or a lock reason exists |
| Feedback | `lockReason` shown as a `DropdownMenuLabel` (`whitespace-normal`) inside the menu; status via `UserStatusBadge` |
| Accent | None |

**Pattern notes:** Users list table. Actions come from the server's `actions` flags (edit details, change role and team, resend invite, change status). The older shared list layout around it (labelled filter row, 5 `Skeleton h-10` rows with `aria-busy` while loading, empty state `rounded-xl bg-muted/40 p-6` with no border, destructive `Alert` with Retry on error, `ListPagination` below) is the same for `TeamTable`. Users and Teams still use this older layout. New and reworked lists follow the Companies pattern (`ListPageLayout`, see below); migrate Users and Teams when they are next touched. Keep the per-row `aria-label`. Do not show a lock reason as text in the row; it belongs in the menu.

### TeamTable

Files: `client/src/components/teams/TeamTable.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrapper `overflow-x-auto rounded-2xl border border-border`; shadcn `Table` inside |
| Primary text | Team name `font-medium` |
| Secondary text | "(inactive)" suffix on manager in `text-muted-foreground` |
| Spacing | Members count `text-end tabular-nums`; actions head `w-12` |
| Interactive states | Actions trigger is `Button variant="ghost" size="icon-sm"` with `aria-label="Actions for <name>"`; menu `align="end" className="w-48"`; Delete is `variant="destructive"`; trigger renders only when edit or delete is allowed |
| Feedback | None in the table |
| Accent | None |

**Pattern notes:** Teams list. Menu items are "Rename or change manager", "Members" (opens `TeamMembersDialog`, which uses `MemberPicker`) and "Delete". Uses the same shared list layout as `UserTable`.

### UserStatusBadge

Files: `client/src/components/users/UserStatusBadge.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`: `default` for Active, `secondary` for Invited, `outline` for Inactive |
| Primary text | Status label: "Active", "Invited" or "Inactive" |
| Secondary text | None |
| Spacing | Icon `data-icon="inline-start"` (Badge spacing) |
| Interactive states | None |
| Feedback | Label and icon together: `CheckmarkCircle02Icon` (Active), `Mail01Icon` (Invited), `UserBlock01Icon` (Inactive); icons are `aria-hidden` |
| Accent | Colour comes from the badge variant |

**Pattern notes:** Use for every user status. The label is always shown, so colour is never the only signal. Status values are `UserStatus` in `client/src/types`.

### UserCombobox

Files: `client/src/components/users/UserCombobox.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` from `components/ui/combobox`; no own surface |
| Primary text | Option name (`ComboboxItem`) |
| Secondary text | Option email `text-xs text-muted-foreground`; empty text "No users found." or "Searching…" |
| Spacing | Option stacked in `flex flex-col` |
| Interactive states | `ComboboxInput` with `showClear` when a value is set; `disabled` passes through; `invalid` sets `aria-invalid` |
| Feedback | `ComboboxEmpty` shows "Searching…" while fetching |
| Accent | None |

**Pattern notes:** Server search only: `filter={null}`, query through `useListUserOptionsQuery` (limit 20) with a 300 ms debounce from `useDebouncedValue`. `excludeIds` hides users already picked. The selected value stays in the list even if a search drops it. This is the precursor of the planned `OwnerSelect`. Do not add client-side filtering.

### MemberPicker

Files: `client/src/components/teams/MemberPicker.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Member rows `rounded-xl border border-border` |
| Primary text | Member name `font-medium`, truncated |
| Secondary text | Email `text-xs text-muted-foreground`; "(inactive)" suffix; "No members yet." `text-sm text-muted-foreground`; "Can't remove" `text-xs text-muted-foreground` |
| Spacing | Stack `flex flex-col gap-3`; rows `gap-2 px-3 py-1.5 text-sm`; list `max-h-56 overflow-y-auto` |
| Interactive states | Remove is `Button variant="ghost" size="icon-sm"` with `aria-label="Remove <name>"`; picker is `UserCombobox`, remounted after each pick to clear its text |
| Feedback | `manageable === false` shows "Can't remove" and no button; list has `aria-label="Team members"` |
| Accent | None |

**Pattern notes:** Controlled by `members` and `onChange`. The picker hides current members. The server returns 403 if a non-manageable member is removed anyway, so the hint is UX only.

### SuperAdminGate

Files: `client/src/components/auth/SuperAdminGate.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (renders children or `fallback`) |
| Primary text | n/a (children own their styling) |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a (children keep their own states) |
| Feedback | Renders nothing while `/auth/me` loads |
| Accent | n/a |

**Pattern notes:** UX only. Reads `isSuperAdmin` from `useGetMeQuery`. Use for Super Admin only pages or controls, for example `/settings/roles` and "Make default". The API `@SuperAdminOnly()` is the security boundary. For module permissions use `PermissionGate`.

### OptionSelect

Files: `client/src/components/common/OptionSelect.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Select` trigger; default width `w-full` via `className` |
| Primary text | Selected option label (`SelectValue`) |
| Secondary text | None |
| Spacing | Set with `className` |
| Interactive states | `disabled` passes through; `invalid` sets `aria-invalid` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Single value over a plain `{ value, label }[]` list. Pass a visible `<label htmlFor={id}>` or an `aria-label`. Use `UserCombobox` for users, not this.

### ListPagination

Files: `client/src/components/common/ListPagination.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | None |
| Secondary text | Summary "Page X of Y · N results" in `text-muted-foreground tabular-nums` |
| Spacing | `nav` is `flex flex-wrap items-center justify-between gap-3 text-sm`; buttons `gap-2` |
| Interactive states | Previous and Next are `Button variant="outline" size="sm"`; disabled at the ends and while fetching |
| Feedback | `nav aria-label="Pagination"` |
| Accent | None |

**Pattern notes:** For server-paged lists. Pass `page`, `limit`, `total`, `isFetching` and `onPageChange`. The page count is at least 1.

**Rows per page (2026-12-15):** pass `onLimitChange` to show a "Rows per page" select (`PAGE_SIZE_OPTIONS`: 10, 25, 50, 100; `OptionSelect` `size="sm"`, `w-20`, before the Previous and Next buttons). The Companies list keeps the choice in the URL as `size` (omitted at the default of 25). Pagination always sits at the bottom of the list.

### AppShell

Files: `client/src/components/layout/AppShell.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Shell background `bg-muted/40`; the header and content sit on it |
| Primary text | None (children own their text) |
| Secondary text | None |
| Spacing | Main `px-4 pt-6 pb-24 sm:px-6 sm:pt-8 md:pb-6 lg:px-8 lg:pt-10`; page wrapper `flex w-full flex-col gap-6`; full width, no max-width |
| Interactive states | Skip link targets `main#main` (`tabIndex="-1"`) |
| Feedback | None |
| Accent | None |

**Pattern notes:** The shell for every authenticated page. Composes `TooltipProvider`, `SidebarProvider`, `SkipLink`, `AppSidebar`, and a content column with `AppHeader`, `main#main` and `MobileBottomNav`. The sidebar's starting open state comes from the `sidebar_state` cookie (`defaultOpen`). Pages render inside `main` with no extra page padding and no max-width. Wrap page content in `ContentSurface`, and never nest one `ContentSurface` in another.

### AppSidebar

Files: `client/src/components/layout/AppSidebar.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sidebar` with `collapsible="icon"`, plus `SidebarRail` |
| Primary text | Brand "Vista CRM" and the company name; both hidden in icon mode |
| Secondary text | Company name (hidden in icon mode) |
| Spacing | shadcn sidebar defaults |
| Interactive states | Items are `SidebarMenuButton render={<Link />}` with `isActive`, `aria-current="page"` on the active item, and a tooltip in icon mode. Row `h-11 gap-3 px-1 py-0` |
| Feedback | None |
| Accent | Icon box `flex size-8 shrink-0 items-center justify-center rounded-lg`. Items with a `tone` use `NAV_TONE_CLASS[tone]` (`solid` when active, `soft` otherwise). The active row uses `NAV_TONE_CLASS[tone].row`: the same tint as the soft box, with a darker label of that colour (transparent row when collapsed). Items without a tone: active `bg-foreground text-sidebar`, inactive `bg-muted text-foreground`. Icon `size-5!` |

**Pattern notes:** The only vertical navigation in the app. Its `nav` has `aria-label="Main"`. Items come from `NAV_ITEMS` in `client/src/lib/navigation.ts` and are filtered by permission. Active state uses `isNavItemActive(pathname, href)` from the same file. On mobile the sidebar is a sheet, and it closes when a link is followed. Add items in `lib/navigation.ts`, not here. Colour is used only on these icon boxes, the active item and the theme toggle icon (developer decision, 2026-12-15). Tinted palettes on other surfaces are rejected.

### AppHeader

Files: `client/src/components/layout/AppHeader.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `sticky top-0 z-20 flex h-14 shrink-0 border-b bg-background` |
| Primary text | `h1` `text-lg font-semibold leading-tight tracking-tight truncate`: the page title |
| Secondary text | None (no page description) |
| Spacing | `gap-3 px-4 sm:px-6 lg:px-8` |
| Interactive states | `SidebarTrigger` with `aria-label="Toggle sidebar"`, shown from `md` up; `ThemeToggle` and `UserMenu` sit at the end |
| Feedback | None |
| Accent | None |

**Pattern notes:** The only place a page title is rendered, and the page's only h1. Pages do not render their own h1. The title comes from `getPageMeta` (see the page header entry below). The header keeps its bottom `border-b`. "No header separator" (developer decision, 2026-12-14) refers only to the vertical divider that was removed between the sidebar trigger and the title.

### Page header (getPageMeta)

Files: `client/src/lib/navigation.ts` (`PAGE_META`, `getPageMeta`)
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | Title string from `PAGE_META` |
| Secondary text | None |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | Unknown paths fall back to the title "Vista CRM" |
| Accent | n/a |

**Pattern notes:** Route map from pathname to `{ title }`. The longest matching prefix wins. A new page adds one `PAGE_META` entry and renders no h1 of its own.

### MobileBottomNav

Files: `client/src/components/layout/MobileBottomNav.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `fixed inset-x-0 bottom-0 z-20 border-t bg-background`, safe-area bottom padding, `md:hidden` |
| Primary text | Item labels |
| Secondary text | None |
| Spacing | Items are evenly spaced across the bar |
| Interactive states | Current item has `aria-current="page"`; Menu button has `aria-haspopup` and `aria-expanded`, with a focus ring |
| Feedback | None |
| Accent | Active item uses the shadcn accent |

**Pattern notes:** `nav` has `aria-label="Primary"`. Shows the `mobilePrimary` items from `NAV_ITEMS` plus a Menu button that opens the sidebar sheet, so every other item stays reachable on small screens. Keep the main padding `pb-24` in `AppShell` so content is not hidden behind the bar.

### UserMenu

Files: `client/src/components/layout/UserMenu.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `DropdownMenu` (`w-64`); avatar trigger `rounded-full` |
| Primary text | Name `text-sm font-medium text-foreground`, truncated |
| Secondary text | Email `text-xs text-muted-foreground`; role name `text-xs text-muted-foreground`, or a `Badge` "Super Admin" for Super Admin |
| Spacing | Menu label `flex flex-col gap-1 py-2` |
| Interactive states | Trigger `aria-label="Account menu"`; "Sign out" item |
| Feedback | None |
| Accent | Super Admin badge (shadcn `Badge`) |

**Pattern notes:** The user's identity and sign-out in the header. Sign-out uses `useSignOut` (`client/src/hooks/useSignOut.ts`), which calls the logout mutation and then goes to `/login` with no `next`, matching `AuthGate`. Keep the two in sync. The old `SignOutButton` is gone.

### ThemeToggle

Files: `client/src/components/layout/ThemeToggle.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button variant="ghost" size="icon"` (no dropdown) |
| Primary text | None |
| Secondary text | None |
| Spacing | Icon wrapper `flex size-4 items-center justify-center`; icon `size-4` |
| Interactive states | Click cycles Light, then Dark, then System. `aria-label` is "Theme: <mode>. Switch to <next>" (or "Change theme" before mount); `Tooltip` shows the current mode |
| Feedback | Icon swaps with `motion-safe:animate-in` fade and zoom. Circle reveal through the View Transitions API (`html[data-theme-transition]` rules in `globals.css`); instant change with reduced motion or no API |
| Accent | Icon colour only: `text-nav-amber` (Light), `text-nav-violet` (Dark), `text-nav-blue` (System) |

**Pattern notes:** Sets the theme through `next-themes`. Default is System. Use this control only; do not add a second theme switch. Replaces the old dropdown (developer decision, 2026-12-15). Keep the circle reveal's origin at the click point, or the button centre for keyboard use.

### ThemeProvider

Files: `client/src/components/providers/ThemeProvider.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | n/a |
| Accent | n/a |

**Pattern notes:** `next-themes` provider with `attribute="class"` and system as the default theme. Tokens are in `globals.css`. Do not add theme logic to components.

### SkipLink

Files: `client/src/components/layout/SkipLink.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `sr-only`; on focus `focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50` |
| Primary text | Skip link label (see the component) |
| Secondary text | None |
| Spacing | `focus:start-4 focus:top-4` |
| Interactive states | Visible on keyboard focus; links to `main#main` |
| Feedback | None |
| Accent | Focus ring |

**Pattern notes:** First focusable element in `AppShell`. Its target is `main#main`, which has `tabIndex="-1"` so focus moves there.

### BrandMark

Files: `client/src/components/layout/BrandMark.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `flex size-8 shrink-0 rounded-md bg-primary text-primary-foreground` |
| Primary text | Mark glyph, `size-5` |
| Secondary text | None |
| Spacing | `size-8` box, centred |
| Interactive states | None |
| Feedback | None |
| Accent | `bg-primary` |

**Pattern notes:** The logo mark used by `AppSidebar` and the mobile auth logo. Same mark as `AuthPageShell`. Change the brand here only.

### ContentSurface

Files: `client/src/components/layout/ContentSurface.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `rounded-2xl bg-card text-card-foreground ring-1 ring-foreground/10` |
| Primary text | Inherits `text-card-foreground` |
| Secondary text | None |
| Spacing | `p-4 sm:p-6` |
| Interactive states | None |
| Feedback | None |
| Accent | None |

**Pattern notes:** The panel for page content. Use it once per page section. Never nest it inside another `ContentSurface`. Use `className` to change layout, not the surface itself.

### SettingsTabs

Files: `client/src/components/settings/SettingsTabs.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `nav` with `ul.-mb-px.flex.gap-1.overflow-x-auto`; tabs have a bottom border |
| Primary text | Active tab `font-medium text-foreground` |
| Secondary text | Inactive tab `text-muted-foreground` |
| Spacing | Tab `flex items-center gap-2 border-b-2 px-4 py-3 text-sm` |
| Interactive states | Active `border-primary`; inactive `border-transparent`; focus-visible ring |
| Feedback | Active tab is the current URL |
| Accent | `border-primary` on the active tab |

**Pattern notes:** Top, URL-driven link tabs for `/settings/*`. `nav` has `aria-label="Settings sections"`. Replaces the old side `SettingsNav`. Add a tab in `SettingsTabs` and a `PAGE_META` entry in `lib/navigation.ts`. Tabs are links, not buttons, so each section keeps its own URL.

### Roles master-detail layout

Files: `client/src/components/roles/RolesManagement.tsx`
Last updated: 2026-12-14

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | One `ContentSurface` with `lg:p-0`; list column `lg:border-e` |
| Primary text | Inherits from `RoleList` and `RoleEditor` |
| Secondary text | Inherits |
| Spacing | Grid `gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-0` |
| Interactive states | Inherits from `RoleList` and `RoleEditor` |
| Feedback | Inherits |
| Accent | None |

**Pattern notes:** Master-detail in a single panel. Below `lg` the list and editor stack, and the role choice is an `OptionSelect`. Do not wrap it in another `ContentSurface`. The `RoleList` and `RoleEditor` entries above describe the two panes.

### ListPageLayout

Files: `client/src/components/layout/ListPageLayout.tsx`, `client/src/lib/shell-padding.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `bg-card text-card-foreground`; slots draw `border-b` / `border-t border-border/60`; no radius (full-bleed) |
| Primary text | Inherits from the rows |
| Secondary text | Inherits from the footer content |
| Spacing | Cancels `AppShell` main padding with `MAIN_PADDING_INVERSE` (`-mx-4 -mt-4 -mb-24 sm:-mx-6 sm:-mt-5 md:-mb-6 lg:-mx-8 lg:-mt-6`); footer `px-4 py-2 lg:px-6`; below `md` `max-md:pb-24` |
| Interactive states | None on the layout |
| Feedback | None |
| Accent | None |

**Pattern notes:** Full-bleed list page. `toolbar` is shrink-0; the `children` body is `flex min-h-0 flex-1` and is the scroller; `footer` holds `ListPagination`, so pagination is always at the bottom. From `md` up the page is `100svh - 3.5rem` (the h-14 header) and does not scroll; below `md` it scrolls normally. `MAIN_PADDING` and `MAIN_PADDING_INVERSE` in `lib/shell-padding.ts` must stay exact inverses; change them together, and the `AppShell` main padding too. Companies and Contacts use it. Leads and Deals should reuse it with `ListToolbar` and `FilterPanel`, and the table pattern of `AccountTable` or `ContactTable`. Users and Teams do not use it yet.

### ListToolbar

Files: `client/src/components/common/ListToolbar.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (sits in the `ListPageLayout` toolbar slot) |
| Primary text | None |
| Secondary text | None |
| Spacing | Row `flex flex-wrap items-center gap-2`; search group `flex w-full items-center gap-2 sm:w-auto`; actions `ms-auto flex items-center gap-2` |
| Interactive states | Search `InputGroup` `h-8 min-w-0 flex-1 max-md:h-9 sm:w-72 sm:flex-none`; refresh is shadcn `Button variant="outline" size="icon-sm"` (`max-md:size-9`), spins while refreshing |
| Feedback | Refresh icon spin uses `motion-safe:animate-spin` |
| Accent | None |

**Pattern notes:** Search (with its icon, `aria-label` from props), refresh, and an `actions` slot (the "New company" button goes there, inside `PermissionGate`). Filters are not in this bar; they go in `FilterPanel`.

### FilterPanel and FilterPanelTrigger

Files: `client/src/components/common/FilterPanel.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Panel `border-t border-border/60 bg-muted/40`; no radius |
| Primary text | None |
| Secondary text | Status line `text-sm text-muted-foreground tabular-nums` |
| Spacing | Panel `flex max-h-[40svh] flex-col gap-3 overflow-y-auto px-4 py-3 lg:px-6`; grid `grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]`; footer `border-t border-border/60 pt-3` |
| Interactive states | Trigger shadcn `Button variant="outline" size="sm" className="group/filters max-md:h-9"` with `aria-expanded`; chevron rotates via `group-aria-expanded/filters:rotate-180`; the panel is a `CollapsibleContent` that animates height and opacity (`duration-200`, off with reduced motion); the footer has a `ghost sm` button |
| Feedback | `FilterPanelTrigger` shows a `Badge variant="secondary"` with the active count (`tabular-nums`, plus sr-only " active") |
| Accent | None |

**Pattern notes:** Inline collapsible panel of filter dropdowns (developer decision, 2026-12-14/15). The trigger and the panel are separate exports so the trigger can sit in the toolbar. The count shows how many filters are set. Filters hold their state in the URL through `useUrlQuery`.

### FilterSelect and SelectCombobox

Files: `client/src/components/common/FilterSelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Trigger `buttonVariants({ variant: "outline" })`, `w-full min-w-0 justify-between`; popup is the shadcn combobox content |
| Primary text | Selected label `truncate` in the trigger (placeholder is the field label) |
| Secondary text | Field label `Label text-xs text-muted-foreground` (`FilterSelect` only); "No results" in the popup |
| Spacing | Field `flex min-w-0 flex-col gap-1.5`; popup list scrolls at about `18rem` |
| Interactive states | Single choice; picking applies at once and closes the popup. The search box (`ComboboxInput`, `aria-label="Search <label>"`) appears when the list is long (`SEARCH_THRESHOLD`) or text is typed; search can be client-side (filters by label and keywords) or server-side |
| Feedback | A non-default value gets `font-medium` and `border-foreground/40` (`emphasized`), so state is not colour only. "Searching…" while a server search is fetching |
| Accent | None |

**Pattern notes:** `SelectCombobox` is the bare dropdown (no label, takes an `id` and `label`). `FilterSelect` adds the visible label above it. `defaultValue` (default `""`) means "no filter". Single choice only. Still used for Records (Active / Archived, which switches the view) and by `CountrySelect`. A list field that takes several values uses `MultiFilterSelect` instead. Use `OptionSelect` for simple forms. Keep the `emphasized` rule for any filter that can be non-default.

### MultiFilterSelect

Files: `client/src/components/common/MultiFilterSelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Trigger `buttonVariants({ variant: "outline" })`, `w-full min-w-0 justify-between`; popup is the shadcn combobox content |
| Primary text | Trigger text in `truncate`: "All ..." when nothing is chosen, the one name, or the first name " +N" |
| Secondary text | Field label `Label text-xs text-muted-foreground`; "No results" or "Searching…"; limit note `role="status"` `text-xs text-muted-foreground` ("Limit of 50 reached. Untick one to add another.") |
| Spacing | Field `flex min-w-0 flex-col gap-1.5`; popup list scrolls at about `18rem` |
| Interactive states | Base UI Combobox `multiple`. The popup stays open while ticking and each tick applies at once; the search text stays until the popup closes. The first item "All ..." clears the field and is hidden while searching. Chosen values are listed first when the popup opens. At `max` (default 50) the other options are disabled |
| Feedback | A chosen field gets `font-medium` and `border-foreground/40`, so state is not colour only. Accessible name is "<label>: <trigger text>" with ", N selected" when several |
| Accent | None |

**Pattern notes:** Props: `label`, `allLabel`, `options`, `selected` (string[]), `nameOf`, `onToggle(value, on, optionLabel)`, `onClear`, optional `search` (the same shape as `FilterSelect`'s) and `max`. `onToggle` reports only the value that was added or removed; values not in `options` stay selected and are named by `nameOf`, so a server search never drops them. Do not compute the whole next array from stale props; send the add or remove change. Used by the Assigned to, Tag, Company, Status, Industry and Role filters.

### listFilterChips

Files: `client/src/components/common/ActiveFilterChips.tsx` (exports `listFilterChips`, `MAX_VALUE_CHIPS`)
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Chips rendered by `ActiveFilterChips` (shadcn `Button variant="secondary" size="sm"`) |
| Primary text | Chip label "<Field>: <name>" |
| Secondary text | None |
| Spacing | Set by `ActiveFilterChips` |
| Interactive states | One removable chip per value while the field has up to 3 values. Above 3, one chip "<Field>: 5 selected" that clears the field |
| Feedback | Chips show the picked name, or a generic label when none is known |
| Accent | None |

**Pattern notes:** Returns an array of `FilterChip` for `ActiveFilterChips`. It is a plain function, so spread its result into the chips array. Props: `key`, `label`, `values`, `nameOf`, `onRemoveValue`, `onClear`. Do not write per-list chip code for multi-value fields.

### useSelectedFilterNames

Files: `client/src/hooks/useSelectedFilterNames.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | Name order: picked in this session, then loaded options, then rows on screen, then a generic label ("Selected person", "Selected tag", "Selected company") |
| Accent | n/a |

**Pattern notes:** Returns `ownerName`, `tagName`, `companyName` and `pick`. Pass the chosen ids and `rows`. The picked names are kept for every chosen value, not only the last. Owner and tag options are loaded only when a chosen id needs a name (`skip`). `pick` is called from the `onToggle` handlers of the list.

### useUrlQuery and list-params helpers

Files: `client/src/hooks/useUrlQuery.ts`, `client/src/lib/list-params.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | `latestParams` is the query including changes not yet committed, so ticks show at once |
| Accent | n/a |

**Pattern notes:** `setParams` takes a patch, or a function of the latest pending `URLSearchParams` that returns a patch. Use the function form for any change that depends on the current value (add or remove one list value), so quick changes in one field are not lost. Without it, two ticks in one field can drop the first. Changes other than `page` reset the page. Pending changes are dropped when the route is left. `lib/list-params.ts` holds `MAX_FILTER_VALUES` (50), `parseListParam` (comma-separated, trimmed, de-duplicated, capped), `addListValue`, `removeListValue`, `joinListParam` (API value, or `undefined` when empty), `toggleListParam` and `listFieldHandlers` (`onToggle`, `onRemoveValue`, `onClear`). Use these for every multi-value URL key; URL keys stay singular.

### ActiveFilterChips

Files: `client/src/components/common/ActiveFilterChips.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Chips are shadcn `Button variant="secondary" size="sm"` |
| Primary text | Chip label (inherited) |
| Secondary text | None |
| Spacing | `flex flex-wrap items-center gap-2` |
| Interactive states | Each chip removes one filter, `aria-label="Remove filter <label>"`, with an `aria-hidden` close icon; a `ghost sm` button clears all filters |
| Feedback | `role="group" aria-label="Active filters"`; renders nothing when no chip is set |
| Accent | None |

**Pattern notes:** Summary of the set filters, shown next to the toolbar, so filters stay visible when the panel is closed. Pass `onClearAll` and the chips array. Build the chips for multi-value fields with `listFilterChips` (see above), not by hand.

### ColumnsMenu and useColumnVisibility

Files: `client/src/components/common/ColumnsMenu.tsx`, `client/src/hooks/useColumnVisibility.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Trigger shadcn `Button variant="outline" size="sm" className="max-md:h-9"`; menu shadcn `DropdownMenuContent align="end" className="w-56"` |
| Primary text | Column labels in the menu |
| Secondary text | None |
| Spacing | Menu defaults |
| Interactive states | Each column is a checkbox item. The hook's `reset()` restores all columns |
| Feedback | The visible choice is stored per list in localStorage under a list key; the server and first client render show every column, then the stored choice applies after hydration (`useSyncExternalStore`) |
| Accent | None |

**Pattern notes:** Generic over the column keys (`ColumnsMenu<K>`). `useColumnVisibility(storageKey, columns)` returns `isVisible`, `setVisible`, `reset` and `isDefault`. Never hide the name column or the actions column. Storage is a per-device choice, not per user.

### AccountTable

Files: `client/src/components/accounts/AccountTable.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Scroll region `role="region" aria-label="Companies table"`, `min-h-0 overflow-auto md:flex-1`; shadcn `Table`; rows `border-border/60`, hover `bg-muted/40`; no radius |
| Primary text | Name `block max-w-64 truncate font-medium`, a link with hover underline |
| Secondary text | Website `block max-w-48 truncate text-muted-foreground`; owner "(inactive)" `text-muted-foreground`; "Not set" `text-muted-foreground` |
| Spacing | Rows `h-11`, cells `py-0`; edge cells `ps-4 lg:ps-6` / `pe-4 lg:pe-6`; header `h-10` |
| Interactive states | Sortable headers (Name, Updated) are `ghost sm` buttons with `aria-sort`; actions trigger shadcn `Button variant="ghost" size="icon-sm"` with `aria-label="Actions for <name>"`, menu `align="end" className="w-48"`; Archive is `destructive`, shown only when allowed |
| Feedback | Archived rows show a `Badge variant="outline"` "Archived"; tags show as `TagBadge` (`max-w-28 truncate`), then "+N" with sr-only " more tags" |
| Accent | Status column uses `AccountStatusBadge` |

**Pattern notes:** Dense one-line rows, sticky header (`md:sticky md:top-0 md:z-10 md:bg-muted`). The table scrolls inside its own region, so the header stays put. The columns `website`, `status`, `owner`, `industry`, `city`, `tags` and `updated` can be hidden with `ColumnsMenu`; name and actions are fixed. Keep the per-row action label. Do not show `actions` flags as text; they decide which menu items render.

### AccountStatusBadge

Files: `client/src/components/accounts/AccountStatusBadge.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`: Prospect `outline`, Active `default`, Paused `secondary`, Churned `destructive` |
| Primary text | Label: "Prospect", "Active", "Paused" or "Churned" |
| Secondary text | None |
| Spacing | Icon `data-icon="inline-start"` (Badge spacing) |
| Interactive states | None |
| Feedback | Label and icon together: `Clock01Icon`, `CheckmarkCircle02Icon`, `PauseCircleIcon`, `CancelCircleIcon`; icons `aria-hidden` |
| Accent | Colour comes from the badge variant |

**Pattern notes:** Use for every account status. `ACCOUNT_STATUS_ITEMS` is the filter option list. There are no `status-*` tokens yet, so the ui-tokens fallback applies. Status is read-only in 06 (the server sets it).

### AccountFormSheet

Files: `client/src/components/accounts/AccountFormSheet.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sheet` (right side); `SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0"`; footer `border-t` |
| Primary text | `SheetTitle` "New company" or "Edit company" |
| Secondary text | `SheetDescription`: "Only the name is required..." |
| Spacing | Body `flex-1 overflow-y-auto px-6 pb-6`, stack `flex flex-col gap-4`; two columns `grid gap-4 sm:grid-cols-2`; footer `flex-row justify-end` |
| Interactive states | "More details" is `ghost sm className="group/more -ms-2.5"`, chevron rotates on `aria-expanded`, collapsible `data-closed:hidden`; Cancel `secondary`, submit default; both disabled while saving |
| Feedback | Loading: 6 `Skeleton h-10` rows with `aria-busy` and `aria-label="Loading company"`; load error in `Alert variant="destructive"`; field errors `FieldError role="alert"` with ids; `DuplicateWarning` under name, website and TRN |
| Accent | None |

**Pattern notes:** Right-side sheet for create and edit (developer decision, 2026-12-14/15). Width override is the only change to the shadcn sheet; do not edit `components/ui`. It stays mounted and is driven by `open`, with `useExitableDialog` (`session` keys the form so it starts fresh each time). Edit waits for data fetched after `openedAt` (latched, so a refetch never resets the open form). Core fields are first, optional details are under "More details". Edit sends only the changed fields (PATCH). Create navigates to the detail page; edit closes with a toast.

### useExitableDialog

Files: `client/src/hooks/useExitableDialog.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | n/a |
| Accent | n/a |

**Pattern notes:** State for a dialog or sheet that stays mounted so its exit animation runs. `show(value)`, `hide()`, and `clear()`. Call `clear()` from `onOpenChangeComplete(false)`, not on close, so the content does not blank during the exit. `session` changes on every `show()` (key forms by it). `openedAt` is the time of the last `show()`. Dialogs close in an effect cleanup, not during render (developer lesson, 2026-12-15).

### PhoneInput

Files: `client/src/components/common/PhoneInput.tsx`, `client/src/components/common/phone-input.css`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | react-phone-input-2 with `containerClass="phone-input"`; styled by `phone-input.css` to match shadcn `Input`; country list is `position: fixed` and kept inside the viewport |
| Primary text | Input text (inherited) |
| Secondary text | None |
| Spacing | Set by `phone-input.css` |
| Interactive states | `disabled` passes through; `enableSearch` country search (placeholder "Search country", "No results"); `autoFormat`; default country AE, with `PREFERRED_COUNTRIES` listed first |
| Feedback | `aria-invalid` and `aria-describedby` on the input |
| Accent | None |

**Pattern notes:** Pair with `<Label htmlFor={id}>`. `onChange` gives E.164 (`+` plus digits), or an empty string when only the dial code is typed. Validation is google-libphonenumber on both sides; the server stores E.164. Do not add a second country dropdown here; use `CountrySelect` for the address country. The `react-phone-input-2` CSS import stays in this file.

### CountrySelect

Files: `client/src/components/common/CountrySelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `SelectCombobox` trigger with `border-input` |
| Primary text | Selected country name |
| Secondary text | None |
| Spacing | Set by `SelectCombobox` |
| Interactive states | Search by name or code when the list is long; not clearable |
| Feedback | "Country" label through `htmlFor`; see `SelectCombobox` |
| Accent | None |

**Pattern notes:** ISO 3166-1 alpha-2 value from `COUNTRY_OPTIONS` (`client/src/lib/countries.ts`), Gulf countries first. The form defaults it to `AE`. It is independent of the phone field's own country picker.

### TagBadge

Files: `client/src/components/common/TagBadge.tsx`, `client/src/lib/tag-colors.ts` (`TAG_COLORS`, `tagColorClass`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge variant="secondary"` with `max-w-40`; a coloured tag adds `bg-tag-<color>-bg` (soft); no border |
| Primary text | Name in `truncate` with `title` set to the full name; a coloured tag adds `text-tag-<color>-fg` (darker text in light theme, light text in dark theme) |
| Secondary text | None |
| Spacing | Badge defaults; set width with `className` (`max-w-64`, `max-w-28`, `max-w-full`) |
| Interactive states | None; the badge is not a control |
| Feedback | The name is always shown, so colour is never the only signal. A tag without a colour is the neutral secondary badge |
| Accent | Six colours (blue, violet, teal, amber, rose, green), each a token pair in `globals.css` (`--tag-<color>-bg` and `--tag-<color>-fg`), at least 4.5:1 in both themes |

**Pattern notes:** Use for every tag wherever it shows: the Companies and Contacts lists, both detail pages, the tag picker and the Settings tags table. The whole tag is coloured, not an icon (developer change, 2026-12-16). Keep the colour classes in `lib/tag-colors.ts` as full literals, because Tailwind needs them whole. Do not colour the badge or its text anywhere else.

### TagPicker

Files: `client/src/components/common/TagPicker.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` `multiple` with `ComboboxChips`; the chips are `ComboboxChip` |
| Primary text | Chip text with `aria-label="Tag <name>"`; a coloured tag's chip takes `tagColorClass` (the whole chip is coloured) and keeps its remove button readable; options are `TagBadge` |
| Secondary text | Limit note `mt-1.5 text-xs text-muted-foreground` ("Up to 10 tags per company."), shown only when the limit is reached. Empty text: "Searching…", "Tags could not be loaded.", "No tag matches.", or "No tags yet." (see notes) |
| Spacing | Chips inline, input after them |
| Interactive states | Typing searches tags (server search, 300 ms debounce). A name nobody has shows "Create tag “<name>”", only for people with `LEADS.configure`. Items beyond `max` are disabled; input `maxLength` 40 |
| Feedback | Input placeholder "Search or create tags" when empty (or "Search tags" without `LEADS.configure`); `aria-invalid` and `aria-describedby` (`describedBy` prop) on the input |
| Accent | Tag colour only, through `TagBadge` and the chips |

**Pattern notes:** The value is `TagPickerValue[]`, `{ id, name, color }`. `id: null` is a new name. Picking an existing name always takes its id. Only a user with `usePermission("LEADS", "configure")` can add a new name: `onValueChange` drops new names for everyone else, so typing, Enter, a comma or a paste adds nothing. Without the permission the empty texts are "No tag matches. Ask an admin to add it." and "No tags yet. Ask an admin to add them."; with it, "No tags yet. Type a name to create one." The file exports `sameTagValues` (compares by id, or by name for new ones) and `toTagRequest` (builds `tagIds` and `tagNames`). `max` defaults to `ACCOUNT_TAGS_MAX` (10). `noun` sets the limit note ("company" by default; the contact form passes `noun="contact"` and `max={CONTACT_TAGS_MAX}`). Uses `useListTagOptionsQuery`. Rename, colour and merge live in the Settings tags page, not here.

### DuplicateWarning

Files: `client/src/components/common/DuplicateWarning.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Panel `flex flex-col gap-2 rounded-xl bg-muted/60 p-3 text-sm`; no border |
| Primary text | Heading `font-medium`; match name `truncate font-medium` |
| Secondary text | Match meta `text-xs text-muted-foreground` (domain, owner); "more matching" note `text-muted-foreground` |
| Spacing | Match rows `flex flex-wrap items-start justify-between gap-2`; list `flex flex-col gap-2` |
| Interactive states | "Open" link `text-sm font-medium underline underline-offset-4`, new tab, with sr-only " <name> in a new tab" |
| Feedback | Wrapper `role="status" aria-live="polite"`; each match shows its reasons; `Badge variant="outline"` "Archived"; `hiddenCount > 0` adds a count-only note about matches owned by people outside the user's scope (no names) |
| Accent | None |

**Pattern notes:** Inline warning under the name, website and TRN fields in `AccountFormSheet`, and below the fields in `ContactFormSheet` (`noun="contact"`, `nounPlural="contacts"`). It is generic: each match takes a `detail`, `reasons` and `archived`, and `noun` and `nounPlural` set the heading. It never blocks. "Create anyway" is the normal submit. Only a unique collision blocks, on save (server 409): a company domain or a contact email. Keep the out-of-scope message count-only. Leads (10) reuse it next.

### BackButton and list return

Files: `client/src/components/common/BackButton.tsx`, `client/src/lib/list-return.ts`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Link `inline-flex w-fit self-start rounded-full`; circle `flex size-8 items-center justify-center rounded-full border bg-card` |
| Primary text | None |
| Secondary text | `text-sm font-medium text-muted-foreground` (hover `text-foreground`) |
| Spacing | Gap `gap-2`; icon `size-4` |
| Interactive states | Hover fills the circle with `bg-muted`; focus ring `focus-visible:ring-3 focus-visible:ring-ring/50`; `aria-label="Back to <label>"` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Sits above the title card on a detail page. `useListReturnUrl(basePath)` returns the last list URL (path and query) for that list, so Back restores the filters and page. The URL is remembered in sessionStorage (`vista:list-url:`) by `useUrlQuery`; only same-path URLs are accepted. `clearListReturnUrls()` must run on sign-out, because the stored search text belongs to the last user.

### AccountSelect

Files: `client/src/components/accounts/AccountSelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` with `ComboboxInput`; `showClear` when a value is set |
| Primary text | Company name (`ComboboxItem`) |
| Secondary text | Domain `text-xs text-muted-foreground`; "No results." or "Searching…" |
| Spacing | Option stacked in `flex flex-col` |
| Interactive states | `disabled`, `invalid` (`aria-invalid`) and `describedBy` (error id) pass through; placeholder "Search companies" |
| Feedback | `ComboboxEmpty` shows "Searching…" while fetching |
| Accent | None |

**Pattern notes:** Company picker for the parent company (Companies form) and for a contact's company (`ContactFormSheet`). Server search through `listAccountOptions` (in scope, not archived). `excludeId` keeps a company from picking itself (parent picker only). Same shape as `UserCombobox`. Do not add client-side filtering. The server still checks for loops.

### Companies detail page layout

Files: `client/src/components/accounts/AccountDetailView.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Header and main panel are `ContentSurface`s; the summary is a sibling `aside`, not nested |
| Primary text | Name `h2` `text-2xl font-semibold tracking-tight break-words`, the page's record heading (the header title stays "Accounts"/"Companies" via `PAGE_META`) |
| Secondary text | Header meta `text-sm text-muted-foreground`; field labels `dt text-xs text-muted-foreground`; "Not set" `text-muted-foreground` |
| Spacing | Stack `flex flex-col gap-8`; grid `grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]`; field grid `grid gap-4 sm:grid-cols-2`; summary `aside` `flex flex-col gap-6 self-start` |
| Interactive states | Actions `outline` (Edit, Archive, Unarchive), shown per `actions`; `TabsList variant="line"` (Overview and Contacts) |
| Feedback | "Archived" `Badge variant="outline"`; load error or 404 in `Alert variant="destructive"` with a link back to the list (secondary button); loading `Skeleton` with `aria-label="Loading company"` |
| Accent | Tags are `TagBadge` (coloured when the tag has a colour); status uses `AccountStatusBadge` |

**Pattern notes:** Left: tabs with the details (a definition list). Right: summary (owner, created by and date, tags, parent, shown as "outside your scope" when hidden, and child companies as links). Back link (`BackButton`) sits above the header card and uses `useListReturnUrl("/companies")`. The Contacts tab (feature 07, `AccountContactsTab`) is built. Deals, timeline, tasks and files arrive with features 13 to 16; do not add empty tabs.

### ContactTable

Files: `client/src/components/contacts/ContactTable.tsx` (exports `ContactTable`, `ContactActionsMenu`, `ContactCompanyCell`, `CONTACT_COLUMNS`)
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Scroll region `role="region" tabIndex={0} aria-label="Contacts table"`, `min-h-0 overflow-auto md:flex-1`; shadcn `Table`; rows `border-border/60`, hover `bg-muted/40`; no radius |
| Primary text | Name link `block max-w-64 truncate font-medium`, hover underline |
| Secondary text | Job title `max-w-40`, email `max-w-56` (truncated); "Not set" and "None" `text-muted-foreground`; "Outside your scope" for a hidden company; owner "(inactive)" |
| Spacing | Rows `h-11`, cells `py-0`; edge cells `TABLE_EDGE_START` / `TABLE_EDGE_END`; header `TABLE_HEAD` (`h-10`, sticky from `md`) |
| Interactive states | Name and Updated headers are `SortHead`; row actions `ContactActionsMenu` (`ghost icon-sm`, `aria-label="Actions for <name>"`, menu `w-48`, Archive `destructive`, shown per `actions`); columns company, job title, email, phone, roles, owner, tags and updated are hidable through `ColumnsMenu` |
| Feedback | Archived rows show a `Badge variant="outline"` "Archived"; roles through `ContactRoleBadges`; tags show the first two, then "+N" with sr-only " more tags"; phone is `dir="ltr"` |
| Accent | None |

**Pattern notes:** Dense one-line rows for `/contacts`, same shape as `AccountTable`. `ContactActionsMenu` is shared with the company page's Contacts tab. Name and actions are fixed columns. Keep the per-row action label and do not show the `actions` flags as text.

### ContactRoleBadges

Files: `client/src/components/contacts/ContactRoleBadges.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrapper `flex items-center gap-1`; shadcn `Badge` |
| Primary text | Inherited from `Badge` |
| Secondary text | None |
| Spacing | `gap-1` |
| Interactive states | None |
| Feedback | "Primary" is `Badge variant="secondary"`; "Billing" is `Badge variant="outline"`. Text is always shown, so colour is never the only signal. Renders nothing when neither role is set |
| Accent | None |

**Pattern notes:** Use wherever a contact's roles show (`isPrimary`, `isBillingContact`). Do not add a colour to the badges.

### ContactFormSheet

Files: `client/src/components/contacts/ContactFormSheet.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sheet` (right side); `SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0"`; footer `border-t` |
| Primary text | `SheetTitle` "New contact" or "Edit contact" |
| Secondary text | `SheetDescription`: "Only the first name is required..." |
| Spacing | Body `flex-1 overflow-y-auto px-6 pb-6`, stack `flex flex-col gap-4`; two columns `grid gap-4 sm:grid-cols-2`; tags under "More details" (`Collapsible`, `keepMounted`) |
| Interactive states | "More details" is `ghost sm`, chevron rotates on `aria-expanded`; "Primary contact" and "Billing contact" are `Checkbox`es in a `fieldset`; Cancel `secondary`, submit default; both disabled while saving |
| Feedback | Loading: 6 `Skeleton h-10` rows with `aria-busy` and `aria-label="Loading contact"`; load error in `Alert variant="destructive"`; field errors `FieldError role="alert"` with ids; `DuplicateWarning` (noun "contact") below the fields; role hints in `role="status"` ("Replaces <name> as the primary contact", the company-change notice, the billing-without-email note); an error inside "More details" opens the section and focuses the field |
| Accent | None |

**Pattern notes:** Right-side sheet for create and edit, the same shell as `AccountFormSheet`. Create can prefill the company (`defaultAccount`, used by the company page). Changing the company unticks both roles; going back restores them. Edit sends only the changed fields (PATCH), and a company change always sends both roles. Phones are E.164 (`toE164`), checked by `isValidPhone` in the resolver. The company field and the roles need `ACCOUNTS.view`. Keep `contactId` set until `onExited`, so the content does not change during the exit.

### AccountContactsTab

Files: `client/src/components/contacts/AccountContactsTab.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the tab; table is shadcn `Table`; empty state `rounded-xl bg-muted/40 p-6` |
| Primary text | Name link `font-medium` |
| Secondary text | Empty state "No contacts for this company yet." `text-sm text-muted-foreground`; "None" roles; "Not set" through `NotSet` |
| Spacing | Stack `flex flex-col gap-4`; add button row `flex justify-end`; body `flex flex-col gap-3` |
| Interactive states | "Add contact" is `Button size="sm"` inside `PermissionGate module="CONTACTS" action="create"`, hidden when the company is archived; row actions `ContactActionsMenu`; Retry is `secondary` |
| Feedback | Loading: 4 `Skeleton h-11` rows with `aria-busy` and `aria-label="Loading contacts"`; error in `Alert variant="destructive"` with Retry; a page that empties after an archive steps back to the last page |
| Accent | None |

**Pattern notes:** The Contacts tab on the company page (`AccountDetailView`). Mount it only while the tab is open. It queries `sort: "role"`, 25 per page, with local page state. Add and edit open `ContactFormSheet` with the company prefilled.

### OwnerFilterSelect

Files: `client/src/components/common/OwnerFilterSelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `MultiFilterSelect` trigger (see `MultiFilterSelect`) |
| Primary text | Selected label: "Anyone", one name, or first name " +N" |
| Secondary text | Inactive owners suffixed "(inactive)"; search label "Search people" |
| Spacing | Set by `MultiFilterSelect` |
| Interactive states | Options: "All owners", "Me", then owners in scope for `module`, with server search (300 ms debounce, `FILTER_OPTIONS_LIMIT`). Several owners can be ticked. The search box shows when there are more than `SEARCH_THRESHOLD` owners |
| Feedback | `nameOf` labels a chosen owner that is not in the loaded options (fallback "Selected owner"). `onToggle(id, on, label)` reports one tick; the caller keeps the label for chips |
| Accent | None |

**Pattern notes:** Props: `module`, `selected` (string[]), `myId`, `nameOf`, `onToggle`, `onClear`. The `onPick` prop is gone. The owner filter for list pages, used by the Companies and Contacts filters. It reads `GET /users/owner-options`, so roles without `USERS.view` can still filter by owner. The list hides it for Own scope (`showOwnerFilter`). Do not write a second owner filter. The assign picker (`OwnerSelect`, feature 08) is a separate component.

### TagFilterSelect

Files: `client/src/components/common/TagFilterSelect.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `MultiFilterSelect` trigger (see `MultiFilterSelect`) |
| Primary text | Selected tag label: "All tags", one name, or first name " +N" |
| Secondary text | "All tags" as the first item; search label "Search tags" |
| Spacing | Set by `MultiFilterSelect` |
| Interactive states | Server search over tag options (300 ms debounce, `FILTER_OPTIONS_LIMIT`); several tags can be ticked (any of them matches); the search box shows when there are more than `SEARCH_THRESHOLD` tags |
| Feedback | `nameOf` labels a chosen tag that is not in the loaded options (fallback "Selected tag"). `onToggle(id, on, label)` reports one tick, as in `OwnerFilterSelect` |
| Accent | None |

**Pattern notes:** Props: `selected`, `nameOf`, `onToggle`, `onClear`. The `onPick` prop is gone. The tag filter for list pages, the filter counterpart of `TagPicker`. Keep `onToggle` wired so the list can name its chips.

### SortHead

Files: `client/src/components/common/SortHead.tsx`
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `TableHead` with `TABLE_HEAD`: sticky from `md` (`md:sticky md:top-0 md:z-10 md:bg-muted`) |
| Primary text | Label in a `ghost sm` button, `text-xs text-muted-foreground` |
| Secondary text | None |
| Spacing | Header `h-10`; `TABLE_EDGE_START` (`ps-4 lg:ps-6`) and `TABLE_EDGE_END` (`pe-4 lg:pe-6`) are exported for the other header cells |
| Interactive states | Button click sorts; the header has `aria-sort` (ascending, descending or none) |
| Feedback | The icon shows the direction: `ArrowUpDownIcon` when inactive, `ArrowUp01Icon` ascending, `ArrowDown01Icon` descending (`aria-hidden`) |
| Accent | None |

**Pattern notes:** Sortable header for dense list tables. The sort value is `"key"` or `"-key"`: a click on an active ascending column sorts descending, and any other click sorts ascending. It is generic over the sort type. Use `TABLE_HEAD` and the edge classes for the other header cells so they line up.

### DetailFields

Files: `client/src/components/common/DetailFields.tsx` (exports `NotSet`, `Detail`, `DetailList`)
Last updated: 2026-12-15

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Value `dd text-sm` |
| Secondary text | Label `dt text-xs text-muted-foreground`; `NotSet` "Not set" `text-muted-foreground`; `DetailList` title `h3 text-sm font-medium` |
| Spacing | `Detail` stack `flex flex-col gap-0.5`; `DetailList` is a `section` `flex flex-col gap-4` with a `dl` grid `gap-4 sm:grid-cols-2` |
| Interactive states | None |
| Feedback | `Detail` renders `NotSet` when the value is `null` or `undefined` |
| Accent | None |

**Pattern notes:** Use for read-only detail pages and tabs. `DetailList` takes a `title` and sets `aria-label` on its section. Keep the empty-value text "Not set" everywhere.

### OwnerSelect

Files: `client/src/components/common/OwnerSelect.tsx`

The **Assign to** Combobox searches eligible people on the server for every module involved in a move. Each option shows the name and role, with Invited when applicable. Use `OwnerFilterSelect` for filtering records.

### Bulk owner selection

Files: `client/src/components/common/SelectionBar.tsx`, `client/src/hooks/useRowSelection.ts`, `client/src/components/layout/ListPageLayout.tsx`

A fixed checkbox column selects eligible records from the current page. The selection bar replaces the list toolbar while rows are selected. The list layout can keep the toolbar visible below the mobile header. Opening **Reassign** captures the current assignments for confirmation.

### Ownership dialogs and RecordHistory

Files: `client/src/components/ownership/ReassignDialog.tsx`, `client/src/components/ownership/HandOverDialog.tsx`, `client/src/components/common/RecordHistory.tsx`

Use the reassignment dialog for a selection of companies or contacts. Use the handover dialog for all visible records of one user, optionally after deactivation. History renders a paginated list with the actor, action, time and changed values. The API resolves company names within the reader's scope.

### Sortable settings list (LeadSourceTable)

Files: `client/src/components/lead-sources/LeadSourceTable.tsx`, `client/src/components/lead-sources/LeadSourcesManagement.tsx`, `client/src/store/api/leadSourcesApi.ts`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table` inside the page's `ContentSurface` (no frame of its own); rows `h-11 border-border/60 hover:bg-muted/40`; the dragged row adds `relative z-10 bg-muted shadow-md` |
| Primary text | Name `block max-w-64 truncate font-medium`; inactive names `text-muted-foreground` |
| Secondary text | Status as text, "Active" or "Inactive" (inactive in `text-muted-foreground`); header `h-10 text-xs font-medium text-muted-foreground`; hint above the table `text-sm text-muted-foreground` |
| Spacing | Handle cell `w-10 py-0 pe-0`; other cells `py-0`; actions head `w-12` |
| Interactive states | Handle is `Button variant="ghost" size="icon-sm"` with `aria-label="Reorder <name>"`, `touch-none`, `cursor-grab` (`cursor-not-allowed` while reordering is off). Drag starts after 5 px of pointer movement. Keyboard: space or Enter picks up, arrow keys move, space or Enter drops, Escape cancels. Row menu has Move up and Move down, disabled on the first and last row and while reordering is off |
| Feedback | `role="status"` line: "<name> moved to position N". Drag announcements use the name and position, never the id. A failed save shows an error toast with the server's message |
| Accent | None |

**Pattern notes:** Use for a short, fully loaded, ordered list (lead sources are at most 50 rows). `DndContext` wraps `SortableContext` and sits outside the `Table`, so its hidden helper elements stay out of the table. Its `id` keeps the generated attributes the same on server and in the browser. Keep both paths: the drag handle (mouse, touch and keyboard) and Move up and Move down in the row menu. Ordering is optimistic: `orderLeadSources` updates the cached list at once (`onQueryStarted`), keeps the saved list from the response, and undoes its change on error and refetches. The order shown during the save is held by `usePendingOrder`. One change at a time: `reorder` does nothing while a save runs or the list is fetching (`reorderDisabled = busy || isFetching`), so a move never starts from an old order. After a drag, focus returns to the handle; after a menu move, to the row's actions button (`requestAnimationFrame`). Do not use it for long or paged lists, because the whole order is sent on every change.

### Settings list pages (Lead sources and Tags)

Files: `client/src/app/(protected)/settings/lead-sources/page.tsx`, `client/src/app/(protected)/settings/tags/page.tsx`, `client/src/components/lead-sources/LeadSourcesManagement.tsx`, `client/src/components/tags/TagsManagement.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Each page is `PermissionGate module="LEADS" action="configure"` with `AccessDenied` as the fallback, around one `ContentSurface`. Nothing nested |
| Primary text | Table rows (inherited). No `h1`; the title comes from `PAGE_META` |
| Secondary text | Table footnote `text-sm text-muted-foreground` (Tags: "Numbers include archived records." with merge rights, otherwise "Numbers include only records you can see."); empty state `rounded-xl bg-muted/40 p-6` |
| Spacing | Stack `flex flex-col gap-4`: `ListToolbar`, notices, table, pagination |
| Interactive states | Toolbar refresh (`icon-sm`, outline) and the solid `Button size="sm" className="max-md:h-9"` ("Add source" or "Add tag") in `actions`. Tags also has a search box (URL `q`, 300 ms debounce), a `SortHead` on the name, and `ListPagination` (50 per page, `page` in the URL; a page past the end steps back) |
| Feedback | Loading: 8 `Skeleton h-11` with `aria-busy` and `aria-label`. Error with no data: destructive `Alert` ("... could not be loaded") with a secondary Retry. Error after data: see the "could not be refreshed" alert below |
| Accent | None |

**Pattern notes:** `SettingsTabs` sits above; each page renders only its component inside one `ContentSurface`. Do not wrap these in `ListPageLayout`, which cancels the shell padding under the tabs. Dialogs stay mounted and use `useExitableDialog`, and every dialog is hidden in an effect cleanup, so a page that stays mounted but hidden never shows an old dialog. `listTags` uses `refetchOnMountOrArgChange`, because counts change when records are tagged elsewhere. Lead sources have no search or pagination; the list is at most 50 rows and returned whole.

### Could-not-be-refreshed alert

Files: `client/src/components/lead-sources/LeadSourcesManagement.tsx`, `client/src/components/tags/TagsManagement.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Alert variant="destructive"`, above the table |
| Primary text | `AlertTitle`: "Lead sources could not be refreshed" or "Tags could not be refreshed" |
| Secondary text | `AlertDescription`: "The list below may be out of date." |
| Spacing | Description `flex flex-wrap items-center gap-3`, with Retry beside the text |
| Interactive states | Retry is `Button size="sm" variant="secondary"`, disabled while fetching |
| Feedback | Shown only when a refetch fails and data is already loaded (`isError && currentData`). The table keeps the last loaded rows |
| Accent | None |

**Pattern notes:** Use above any list that keeps its last good data when a refresh fails. A failure with no data at all is a different state: a full destructive `Alert` ("... could not be loaded") with Retry, and no table. Do not blank a table because a refresh failed.

### Irreversible-action dialogs (MergeTagDialog, DeleteTagDialog)

Files: `client/src/components/tags/MergeTagDialog.tsx`, `client/src/components/tags/DeleteTagDialog.tsx`, `client/src/components/tags/tag-usage.ts` (`isUnused`, `usagePhrase`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Merge is shadcn `Dialog`; Delete is shadcn `AlertDialog` |
| Primary text | Merge title "Merge <name> into another tag"; Delete title "Delete <name>?" |
| Secondary text | Description with the record counts from `usagePhrase` (archived ones included) and "This cannot be undone."; for an unused tag, "is not on any company or contact" (merge) or "No company or contact uses it." (delete) |
| Spacing | Merge: body `flex flex-col gap-4`, footer `mt-2`. Delete: `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Merge: the target is a server-searched `Combobox` (`MergeTargetSelect`) that leaves the merged tag out. Its confirm stays off until a target is chosen and reads "Merge <name> into <target>". Delete: when the tag is in use and merging is allowed, a `link` button "Merge it into another tag instead" closes Delete and opens Merge. Confirm is `variant="destructive"` ("Delete tag", "Deleting…") |
| Feedback | Errors in an `aria-live="polite"` region, as a destructive `Alert`. Merge: a 400 on `targetId` shows under the field and clears the chosen target; a 404 closes the dialog with the toast "This tag no longer exists." Delete: the error is keyed by `session`, so an old error never shows in a reopened dialog; a 404 does the same as Merge |
| Accent | Destructive confirm button only |

**Pattern notes:** For an action that changes many records and cannot be undone. State the numbers the person is agreeing to. The tag is a snapshot taken when the dialog opens and is kept until `onExited`. Both stay mounted and are driven by `open` through `useExitableDialog`, and the form is keyed by `session`. While saving, the close button is hidden and dismissal is blocked (Merge: `onBusyChange`; Delete: `isLoading`), and Cancel is disabled. Use an `AlertDialog` for a plain yes or no, and a `Dialog` when the person must choose something first (Merge).

### Lead conversation layout

Files: `client/src/components/leads/LeadHeader.tsx`, `LeadStatusPath.tsx`, `LeadNeeds.tsx`, `LeadContactActions.tsx`

The header gives the name, contact actions and status path the most space. Form answers are plain text in a definition list, with long values taking the full width. The mobile action bar sits above the bottom navigation and hides when a text field has focus. Status steps use short neutral labels and a progress line.

### Lead activity timeline

Files: `client/src/components/leads/LeadActivity.tsx`, `client/src/components/common/RecordHistory.tsx`

The Activity tab groups audit entries by date and shows a 12-hour clock time for each entry in the company's timezone. The focusable scroll area fetches 20 entries at a time as the reader approaches the end. Entries use the shared audit labels and change details.

### Lead notes and private files

Files: `client/src/components/leads/LeadNotes.tsx`, `LeadFiles.tsx`, `FilePreviewDialog.tsx`, `client/src/hooks/useLeadFiles.ts`, `client/src/lib/download.ts`

Notes keep their draft when saving fails and support Ctrl or Cmd plus Enter. Files upload sequentially with an independent status and Retry per file. File preview uses an authenticated object URL and revokes it when the dialog closes or the page is hidden. Downloads use the same authenticated URL.

### LeadStatusBadge

Files: `client/src/components/leads/LeadStatusBadge.tsx` (exports `LeadStatusBadge`, `LEAD_STATUS_DOT`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `border-0`, solid fill `bg-lead-<status>` (one `--lead-*` token per status, one set for both themes) |
| Primary text | `LEAD_STATUS_LABEL`, `text-lead-foreground` (white) |
| Secondary text | None |
| Spacing | `h-6 gap-1.5 px-3` |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: New `CircleIcon`, Attempted `CallOutgoing01Icon`, Contacted `Message01Icon`, Qualified `CheckmarkCircle02Icon`, Unqualified `CancelCircleIcon`, Converted `UserCheck01Icon`; icons `aria-hidden` |
| Accent | Status colour from `globals.css` `--lead-*` tokens |

**Pattern notes:** Use for a lead's status. `LEAD_STATUS_DOT` is the same colour as a small dot, used in board column headers and the status menu. Keep one colour per status, and keep the label, because colour is never the only signal.

### LeadStatusPath

Files: `client/src/components/leads/LeadStatusPath.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Container `min-w-0 border-t border-border/60 pt-4`; no surface |
| Primary text | Current step `font-semibold`; unqualified reason `font-semibold` |
| Secondary text | Other steps `font-normal text-muted-foreground`; unqualified note `whitespace-pre-wrap text-muted-foreground`; hint `text-sm text-muted-foreground` |
| Spacing | Steps `grid grid-cols-4 gap-2 sm:gap-3`, each `min-h-11`; "Mark unqualified" / "Change reason" beside them from `sm` up |
| Interactive states | Each step is `Button variant="ghost"` with `aria-current="step"` on the current one; disabled while busy or without `actions.edit` |
| Feedback | Progress line `h-0.5`: `bg-primary` up to the current step, `bg-border` after; `aria-busy` on the wrapper; sr-only `role="status"` "Saving status" or "Status: <label>" |
| Accent | `bg-primary` progress line |

**Pattern notes:** Status path on the lead detail page (in `LeadHeader`). Props: `lead`, `busy`, `hint`, `onChange(status)`, `onUnqualify()`. Steps come from `LEAD_PATH_STATUSES` in `lib/leads.ts`. Converted shows only `LeadStatusBadge`. Unqualified is set through the button and the reason dialog, not as a step.

### LeadStatusMenu

Files: `client/src/components/leads/LeadStatusMenu.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `DropdownMenuSub`; sub-content `w-56` |
| Primary text | Sub-trigger "Change status"; item labels |
| Secondary text | None |
| Spacing | Menu defaults |
| Interactive states | `DropdownMenuRadioGroup` with the current status checked; choosing the current status does nothing; offers `LEAD_SETTABLE_STATUSES` only (no Converted) |
| Feedback | Choosing Unqualified calls `onUnqualify` (opens the reason dialog) instead of saving |
| Accent | Status dot (`LEAD_STATUS_DOT`, `size-2`, `aria-hidden`) |

**Pattern notes:** Render inside `DropdownMenuContent`. It is used by `LeadActionsMenu`, so it appears in the list row and the board card. Keep the reason step in the dialog, not here.

### LeadActionsMenu

Files: `client/src/components/leads/LeadActionsMenu.tsx` (exports `LeadActionsMenu`, `hasLeadAction`, `LeadRowHandlers`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `DropdownMenuContent` `align="end" className="w-48"` |
| Primary text | Edit, Change status, Reassign, Archive, Unarchive |
| Secondary text | None |
| Spacing | Groups; `DropdownMenuSeparator` before the archive items |
| Interactive states | Trigger `Button variant="ghost" size="icon-sm"` with `aria-label="Actions for <name>"`; each item shows only when its `actions` flag is true; Change status needs `actions.edit` |
| Feedback | None; handlers open dialogs or save |
| Accent | Archive is `variant="destructive"` |

**Pattern notes:** One menu for the list row and the board card. `LeadRowHandlers` is the shared set of handlers. `hasLeadAction` decides whether the menu is drawn at all. Do not show the `actions` flags as text.

### LeadBoard, LeadBoardColumn, LeadBoardCard and useLeadBoard

Files: `client/src/components/leads/LeadBoard.tsx`, `LeadBoardColumn.tsx`, `LeadBoardCard.tsx`, `client/src/hooks/useLeadBoard.ts`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Board scroller `flex gap-3 p-3 lg:p-4`; column `rounded-xl bg-muted/50`; drop highlight `bg-accent ring-2 ring-ring/60 ring-inset`; card `rounded-lg bg-card shadow-xs ring-1 ring-border/60` |
| Primary text | Column heading `h2 text-sm font-medium`; card name `font-medium` |
| Secondary text | Count `text-xs tabular-nums text-muted-foreground`; company, source, owner and age `text-xs text-muted-foreground`; "No leads" and "Show more" `text-muted-foreground` |
| Spacing | Column `w-[min(18rem,85vw)]` below `md`, then `md:flex-1 md:basis-0 md:min-w-52 md:max-w-96`; header `px-3 py-2.5`; body `gap-2 px-2 pb-2`; card `p-3` |
| Interactive states | Mouse drags after 6 px, touch after a 250 ms hold, only when `actions.edit`, not Converted, not archived and not moving. The name link stretches over the card; the menu sits above it and stops press propagation. Dragged card `opacity-40`. Converted column never takes a drop. Below `md` columns snap sideways |
| Feedback | `DragOverlay` shows the card preview; announcements use names and column labels, never ids; loading 3 `Skeleton h-24`; column error `role="alert"` with Retry; "Could not load more" `role="alert"` with Retry; past 100 loaded, "Showing the first 100 of N" |
| Accent | Column dot `LEAD_STATUS_DOT` |

**Pattern notes:** The board view for leads (plan 10 section 10). `LeadBoard` owns the `DndContext` and overlay. The page owns the data, the dialogs and `onMove`. `useLeadBoard` runs one query per status (`statuses=<one>`, 25 first, doubling up to 100). A move is held in state with its own token and drawn in its new column until the target column is fresh (a finished request that started at or after the save's `savedAt`) and every other column is fresh or no longer lists the lead. It ends after 1.5 s with no column fetching, or after 10 s at most. Only the move with that token can save, discard or time out, so a late answer never touches a newer move. Undo starts a reverse move through `observeLeadUndo`. The drop target is `pointerWithin` only (the column under the pointer), so a drop on Converted or outside the board takes no column and the card flies back. After a card's menu moves it, `restoreActionsFocus` in `LeadsManagement` focuses the new menu button, or the board region if the card left the board, but only while focus is nowhere else. **The Deals board should reuse this shape:** one `DndContext` with a `DragOverlay`, one query per column, a pending move with its own token, and no drop on a column that cannot take it. Do not add drag to the archived view.

### observeLeadUndo (useChangeLeadStatus)

Files: `client/src/hooks/useChangeLeadStatus.ts` (exports `useChangeLeadStatus`, `observeLeadUndo`, `UndoObserver`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | Toast action "Undo" (8 s) restores the previous status and sends the saved `updatedAt` as a precondition |
| Feedback | Toast id `lead-status-<id>`, so a new change replaces the earlier toast; "Reason updated" for a reason-only change; the stale message when someone else changed the lead |
| Accent | n/a |

**Pattern notes:** `useChangeLeadStatus()` returns `change(subject, next, options)`, used by the detail page, the row menu and the board. `observeLeadUndo(observer)` registers the one observer for the board: it is told when Undo starts, moves the card at once, and settles it with `saved` or `failed`. `saved` receives the server's save time (the mutation's `fulfilledTimeStamp`) and the new `updatedAt`; the local clock is only a fallback. A list counts as fresh only if its request started at or after that time. `failed` drops the move at once, which puts the card back. It is a single slot; the cleanup removes it only if it is still the same observer. With no board mounted, Undo just saves.

### LeadLayoutToggle and useLeadLayout

Files: `client/src/components/leads/LeadLayoutToggle.tsx`, `client/src/hooks/useLeadLayout.ts`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Group `rounded-lg bg-muted p-0.5`; chosen button `bg-background shadow-xs` |
| Primary text | Icon only |
| Secondary text | Unchosen icon `text-muted-foreground` |
| Spacing | Buttons `size-7` (`max-md:size-8`), `gap-0.5` |
| Interactive states | Two `Button variant="ghost" size="icon-sm"` with `aria-pressed`, `aria-label` "List" and "Board", and a tooltip each; the pressed one does nothing; group `aria-label="Layout"` |
| Feedback | `value` is null until the stored choice is known, so nothing is pressed during hydration |
| Accent | None |

**Pattern notes:** Segmented List and Board switch (Hugeicons `LeftToRightListBulletIcon` and `KanbanIcon`). The choice lives in the URL key `layout=board|list` (`view` is taken by Archived) and is remembered in localStorage (`vista.leads.layout`); the URL wins. `useStoredLeadLayout()` uses `useSyncExternalStore` with a server value of "unknown", so server and first client render match. `storeLeadLayout` writes and notifies. Reuse the pair for any list-and-board page, such as Deals.

### lead-board.css (quiet scrollbars)

Files: `client/src/components/leads/lead-board.css` (imported by `LeadBoard.tsx` and `LeadBoardColumn.tsx`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | Column bodies use `scrollbar-gutter: stable`, so a bar appearing does not shift cards |
| Interactive states | Column bar shows on hover or `focus-within`; board bar always thin |
| Feedback | n/a |
| Accent | Thumb uses the `--border` token; track transparent |

**Pattern notes:** Thin scrollbars only (`scrollbar-width` and `scrollbar-color`). Touch scrolling is unaffected. Keep the classes `lead-board-scroll` and `lead-board-column-scroll` for any new board.

### ConvertLeadDialog

Files: `client/src/components/leads/ConvertLeadDialog.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog`; content `max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto sm:max-w-lg`; sections have no frame |
| Primary text | Title "Convert lead"; section legends "Company", "Contact"; heading "Already in your contacts" `font-semibold` |
| Secondary text | Description with the lead's name and owner; hints `text-xs text-muted-foreground` ("Choose a company first.", "No matching contacts.") |
| Spacing | Form `grid gap-5`; fieldsets `grid gap-3`; new company and person fields `sm:grid-cols-2` |
| Interactive states | Company and contact choose through `OptionSelect` (an existing one, or a new one only with the create permission and ownership or assign rights); known contacts get "Use" (`outline`) or "Selected" (`default`, `aria-pressed`); fieldsets `disabled` while saving; submit "Convert lead" / "Converting…" |
| Feedback | Field errors `role="alert"` with `aria-invalid` and `aria-describedby`; focus goes to the first error in screen order; form error in `Alert variant="destructive"`; success toast "Lead converted"; cancel returns focus to the lead's convert button |
| Accent | Primary submit button only |

**Pattern notes:** The convert dialog for a lead (plan 11). Suggests existing companies from the duplicate check (company name and email) and existing contacts with the lead's exact email or phone. Server field paths (`newAccount.*`, `newContact.*`) map to the form fields. Deal creation is not here yet; it arrives with feature 13. Do not change the field order, because focus follows it.

### ConvertedLeadRecords

Files: `client/src/components/leads/ConvertedLeadRecords.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; sits in the company or contact detail tab |
| Primary text | Lead name `h3 font-semibold wrap-anywhere` (one lead) |
| Secondary text | "No converted leads are visible." `text-sm text-muted-foreground` |
| Spacing | Stack `grid gap-5`; header row `flex flex-wrap gap-2` |
| Interactive states | "Open lead" `Button variant="outline" size="sm"` links to `/leads/<id>`; `OptionSelect` appears with more than one converted lead; `ListPagination` when `total > limit` |
| Feedback | Loading `Skeleton h-16`; error `Alert variant="destructive"` "Could not load the converted leads." with Retry |
| Accent | None |

**Pattern notes:** Used by `AccountDetailView` (`entity="ACCOUNTS"`) and `ContactDetailView` (`entity="CONTACTS"`). For the selected lead it shows the lead's notes read-only (`addNote={false}`, only with the activities view permission) and its files, both embedded. Do not add a write action here.

### usePendingOrder

Files: `client/src/hooks/usePendingOrder.ts`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | n/a (the page shows any error toast) |
| Accent | n/a |

**Pattern notes:** `usePendingOrder(cached)` returns `{ items, begin, settle }`. Used by `LeadSourcesManagement` and `StagesManagement`. Call `begin(ids)` before the first `await`, in the same render as the drop, then `settle("saved" | "failed")` when the save ends. The pending order is dropped once the cached list matches it (saved) or matches the old order again (failed), or after 1.5 s at most. It is also cleared when the component unmounts or is hidden. Pair it with the page's optimistic cache update and refetch, and keep the page's rule of no new move while a save runs.

### StageBadge

Files: `client/src/components/pipelines/StageBadge.tsx`
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `border-0`, solid fill `bg-stage-open`, `bg-stage-won` or `bg-stage-lost` (one `--stage-*` token per type, one set for both themes); `h-6 max-w-full gap-1.5 px-3` |
| Primary text | Stage name `max-w-48 truncate`, `text-stage-foreground` (white), with `title` set to the full name |
| Secondary text | None |
| Spacing | `gap-1.5 px-3` |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: OPEN `CircleIcon`, WON `CheckmarkCircle02Icon`, LOST `CancelCircleIcon`; icon `aria-hidden` |
| Accent | Colour from the stage type in `globals.css` (`--stage-open` blue, `--stage-won` green, `--stage-lost` red) |

**Pattern notes:** Use for a pipeline stage wherever it shows. Colour follows the type, not the stage, so a renamed stage keeps its colour. It mirrors `LeadStatusBadge` (solid fill, white text, icon, label always shown). Do not add a colour per stage.

### StageTable

Files: `client/src/components/pipelines/StageTable.tsx` (used by `client/src/components/pipelines/StagesManagement.tsx`)
Last updated: 2026-12-16

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table` inside the page's `ContentSurface` (no frame of its own); rows `h-11 border-border/60 hover:bg-muted/40`; dragged row `relative z-10 bg-muted shadow-md` |
| Primary text | Stage as `StageBadge` |
| Secondary text | Header `h-10 text-xs font-medium text-muted-foreground`; chance `text-right tabular-nums`; "Used for" `text-muted-foreground` (set by type and system key: "New deals start here", "After a quotation is accepted", "After the first payment", "When a deal does not go ahead") |
| Spacing | Handle cell `w-10 py-0 pe-0`; actions head `w-12`; other cells `py-0` |
| Interactive states | Handle is `Button variant="ghost" size="icon-sm"` with `aria-label="Reorder <name>"`, `touch-none`; drag starts after 5 px; keyboard space or Enter picks up, arrow keys move, space or Enter drops, Escape cancels. Row menu: Edit, Move up and Move down (disabled on the first and last movable row and while reordering is off), and Remove (destructive, only when `actions.remove`). Fixed rows (no `actions.move`) have no handle and no move items and sit below the movable rows |
| Feedback | Announcements use the stage name and position, never the id. `reorderDisabled` (saving or fetching) turns dragging and the move items off |
| Accent | None (the colour is in `StageBadge`) |

**Pattern notes:** Settings table for pipeline stages. Which rows can move or be removed comes from the server's `actions` flags; do not hard-code it. The page keeps the order with `usePendingOrder`. The drag and menu pattern matches `LeadSourceTable`. Do not use it for long or paged lists, because the whole order is sent on every change. Keep both paths: the handle and the Move items.

## Planned patterns (register when built)

- `StatusBadge` — maps lead/deal/task state to `status-*` tokens
- `ActivityTimeline` — shared timeline for lead/contact/account/deal
- `QuickLogDialog` — log call / meeting / note + optional follow-up task
- `DealBoard` / `DealCard` — kanban with list-view fallback
- `KpiCard`, `FunnelChart`, `ForecastChart`
- `PackageCard` / `PackageComparison` — included/not-included service lists per interval
- `QuotationEditor`, `LineItemsTable`, `DocumentStatusBadge`
- `OnboardingWizard` — billing mode, interval, services
- `BillingCycleTable`, `RecordPaymentDialog`, `AttachTaxInvoiceDialog`
- `ServiceCycleBoard`, `ReminderRuleDialog`, `MoneyText`
