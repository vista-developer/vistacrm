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
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inherits shadcn `Input`; toggle is shadcn `Button variant="ghost" size="icon-sm"` |
| Primary text | Input text (inherited) |
| Secondary text | Caps Lock hint `text-xs text-muted-foreground` |
| Spacing | Input `pe-11` to leave room for the toggle; toggle `absolute end-0.5 top-1/2 -translate-y-1/2` |
| Interactive states | Toggle has `aria-pressed`; `disabled` passes through to input and toggle |
| Feedback | Caps Lock hint is `role="status"` and linked through `aria-describedby` |
| Accent | None |

**Pattern notes:** Use for every password field (login, change password). It takes the same props as `Input` except `type`. Icons are Hugeicons `ViewIcon` / `ViewOffSlashIcon`. The toggle's `aria-label` stays "Show password" while `aria-pressed` changes, which is a known wording gap to fix in a later accessibility pass. Pass `capsLockHint={false}` to turn off the hint. From 28e it can be controlled: pass `visible` and `onVisibleChange` (as `SetPasswordDialog` does, so the Generate button can reveal the password it made). Without `visible` it manages its own state, as before.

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
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Met rule `text-foreground` |
| Secondary text | Unmet or untouched rule `text-muted-foreground` |
| Spacing | `ul` is `flex flex-col gap-1 text-sm`; each `li` is `flex items-center gap-2` |
| Interactive states | None |
| Feedback | Met shows Hugeicons `Tick02Icon`, unmet shows `Cancel01Icon`, each with `aria-hidden`; a `sr-only` " (met)" or " (not met)" is added for screen readers. Rules are unmet until the field is touched |
| Accent | Icon colour follows the text colour |

**Pattern notes:** Takes `password`, `touched` and an optional `id`. Rule order comes from `PASSWORD_RULE_ORDER` and labels from `PASSWORD_RULE_LABELS` in `client/src/lib/password-policy.ts`; change them there, not here. Used by `ChangePasswordForm`, `ResetPasswordForm` and `SetPasswordDialog`. Client messages must match the server verbatim.

The password generator sits beside the rules it follows: `generateStrongPassword(length = 16)` in `client/src/lib/password-policy.ts` (added 28e). It takes one character from each set, avoids look-alike characters, and draws from `crypto.getRandomValues` with rejection sampling (no modulo bias). Use it for any "Generate" button; do not write a second generator.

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
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Card` (`variant="card"`, the default); no card with `variant="plain"` (the same fields inside a `ContentSurface`, used on `/profile`) |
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
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrapper `overflow-x-auto rounded-2xl border border-border`; shadcn `Table` inside |
| Primary text | Name `font-medium`; email below in `text-xs text-muted-foreground` |
| Secondary text | "No team" and "None" in `text-muted-foreground`; "(inactive)" suffix on reporting manager in `text-muted-foreground` |
| Spacing | Table defaults; actions head `w-12` with an `sr-only` "Actions" label |
| Interactive states | Actions trigger is `Button variant="ghost" size="icon-sm"` as `DropdownMenuTrigger` with `aria-label="Actions for <name>"`; menu `align="end" className="w-56"`; Deactivate is `variant="destructive"`; trigger renders only when an action or a lock reason exists |
| Feedback | `lockReason` shown as a `DropdownMenuLabel` (`whitespace-normal`) inside the menu; status via `UserStatusBadge` |
| Accent | None |

**Pattern notes:** Users list table. Actions come from the server's `actions` flags (edit details, change role and team, resend invite, change status). The older shared list layout around it (labelled filter row, 5 `Skeleton h-10` rows with `aria-busy` while loading, empty state `rounded-xl bg-muted/40 p-6` with no border, destructive `Alert` with Retry on error, `ListPagination` below) is the same for `TeamTable`. Users and Teams still use this older layout. New and reworked lists follow the Companies pattern (`ListPageLayout`, see below); migrate Users and Teams when they are next touched. Keep the per-row `aria-label`. Do not show a lock reason as text in the row; it belongs in the menu. From 28d the name cell shows the person's picture (`UserAvatar` at `sm`, initials when there is none).

From 28e there are two more row actions, Send reset link and Set password (`SetPasswordDialog`). Both show only when the server's `actions` flags allow them. While a reset link is being sent for a row, its Send reset link item is disabled (`sendingLinkFor`), so a double click cannot send two links.

### SetPasswordDialog

Files: `client/src/components/users/SetPasswordDialog.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wide two-pane dialog: `ScrollDialogContent` with `md:max-w-3xl`; "What happens next" panel `flex flex-col gap-3 rounded-xl bg-muted/40 p-4 text-sm`; footer `sticky bottom-0 -mx-6 -mb-6 rounded-b-4xl border-t border-border/60 bg-popover px-6 py-4` |
| Primary text | Title through `DialogTitle`; panel heading `font-medium`; field labels (shadcn `FieldLabel`) |
| Secondary text | Person line `DialogDescription` with `UserAvatar size="sm" decorative`; panel list `text-muted-foreground` |
| Spacing | Form `grid gap-6`; panel and fields `md:grid-cols-[minmax(0,1fr)_18rem]` (one column on phones); Generate and Copy row `flex flex-wrap gap-2` |
| Interactive states | Generate and Copy are `variant="outline" size="sm"` with `max-md:h-11`; Copy is disabled until a password is typed; the close button is hidden and Cancel is disabled while saving (`showCloseButton={!isLoading}`); submit shows "Saving…" |
| Feedback | Server error in `Alert variant="destructive"` inside an `aria-live="polite"` wrapper; field errors `FieldError role="alert"`; live rules through `PasswordRequirementList`; success is a sonner `toast.success`; a 404 shows "This user no longer exists." and closes |
| Accent | Primary "Set password" submit button |

**Pattern notes:** An admin sets another person's password (USERS Configure, shown from the server's row flags). Use the password rules from `client/src/lib/password-policy.ts` through `newPasswordSchema`; the server checks them again. Generate fills both fields and reveals the password (controlled `PasswordInput`). The dialog mounts only while open, so the typed password leaves state on close; do not keep it mounted. The panel is the only place that explains the effects (signed out everywhere, links stop working, not emailed), so keep the wording in step with the server. Do not put a reset link in this dialog; that is the row's other action.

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
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sidebar` with `collapsible="icon"`, plus `SidebarRail`; soft grey surface (mist token) |
| Primary text | Brand "Vista CRM" and the company name; both hidden in icon mode |
| Secondary text | Company name (hidden in icon mode); section labels Sales, Documents and Clients |
| Spacing | Rows 40px (`h-10`), gap and padding `gap-3.5 px-3.5`; labels 15px (`text-[0.9375rem]`); collapsed mode is re-centred |
| Interactive states | Items are `SidebarMenuButton render={<Link />}` with `isActive`, `aria-current="page"` on the active item, and a tooltip in icon mode. Hover and active tint `sidebar-accent` |
| Feedback | None |
| Accent | Plain muted line icons, `size-5!` (20px), no coloured tiles. The active item is a white pill (`data-active:bg-sidebar-accent`, `--sidebar-accent` is white in light mode) with a blue icon and a medium-weight label |

**Pattern notes:** The only vertical navigation in the app. Its `nav` has `aria-label="Main"`. Items come from `NAV_ITEMS` in `client/src/lib/navigation.ts` and are filtered by permission. Active state uses `isNavItemActive(pathname, href)` from the same file. On mobile the sidebar is a sheet, and it closes when a link is followed. Add items in `lib/navigation.ts`, not here. Colour is used only on the active icon and the theme toggle icon (developer decision, 2026-12-15; look changed 2026-12-22). No coloured icon tiles. Tinted palettes on other surfaces are rejected. Do not bring back the coloured icon boxes of the 2026-12-14 version.

### AppHeader

Files: `client/src/components/layout/AppHeader.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `sticky top-0 z-20 flex h-14 shrink-0 border-b bg-background` |
| Primary text | `h1` `text-lg font-semibold leading-tight tracking-tight truncate`: the page title |
| Secondary text | None (no page description) |
| Spacing | `gap-3 px-4 sm:px-6 lg:px-8` |
| Interactive states | `SidebarTrigger` with `aria-label="Toggle sidebar"`, shown from `md` up; `NotificationBell` (feature 17), `ThemeToggle` and `UserMenu` sit at the end. Bell and theme buttons are 40px soft grey circles with 20px icons. The avatar is the 40px account button itself, not wrapped in a ghost icon button, so it keeps its full size (2026-12-22) |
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
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `fixed inset-x-0 bottom-0 z-20 border-t bg-background`, safe-area bottom padding, `md:hidden` |
| Primary text | Item labels |
| Secondary text | None |
| Spacing | Items are evenly spaced across the bar |
| Interactive states | Current item has `aria-current="page"`; Menu button has `aria-haspopup` and `aria-expanded`, with a focus ring |
| Feedback | None |
| Accent | Active item is blue (2026-12-22; was the shadcn accent) |

**Pattern notes:** `nav` has `aria-label="Primary"`. Shows the `mobilePrimary` items from `NAV_ITEMS` plus a Menu button that opens the sidebar sheet, so every other item stays reachable on small screens. Keep the main padding `pb-24` in `AppShell` so content is not hidden behind the bar.

### UserMenu

Files: `client/src/components/layout/UserMenu.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `DropdownMenu` (`w-64`); the trigger is the 40px avatar itself (`rounded-full`), not wrapped in a ghost button (2026-12-22) |
| Primary text | Name `text-sm font-medium text-foreground`, truncated |
| Secondary text | Email `text-xs text-muted-foreground`; role name `text-xs text-muted-foreground`, or a `Badge` "Super Admin" for Super Admin |
| Spacing | Menu label `flex flex-col gap-1 py-2` |
| Interactive states | Trigger `aria-label="Account menu"`; "Sign out" item |
| Feedback | None |
| Accent | Super Admin badge (shadcn `Badge`) |

**Pattern notes:** The user's identity and sign-out in the header. Sign-out uses `useSignOut` (`client/src/hooks/useSignOut.ts`), which calls the logout mutation and then goes to `/login` with no `next`, matching `AuthGate`. Keep the two in sync. The old `SignOutButton` is gone. From 28d the trigger and the menu label show the picture through `UserAvatar` (`lg` on the trigger, `default` in the label), with initials when there is none.

### ThemeToggle

Files: `client/src/components/layout/ThemeToggle.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button size="icon"` (no dropdown), 40px soft grey circle in the top bar (2026-12-22; was a ghost button) |
| Primary text | None |
| Secondary text | None |
| Spacing | Icon 20px (2026-12-22; was `size-4`) |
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

### SettingsOverview

Files: `client/src/components/settings/SettingsOverview.tsx` (rendered by `client/src/app/(protected)/settings/page.tsx`)
Last updated: 2026-12-26

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None. No `ContentSurface`; the page sits under the settings back link |
| Primary text | Group heading `h2`, `text-base font-semibold` |
| Secondary text | None here (card descriptions are in `SettingsCard`) |
| Spacing | Page `flex flex-col gap-8`; each group `@container flex flex-col gap-3`; card list `grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4` |
| Interactive states | None here; the cards carry them |
| Feedback | Renders nothing until `/auth/me` loads; `AccessDenied` when no card is visible |
| Accent | None |

**Pattern notes:** The `/settings` overview: five groups of cards, each group a `section` labelled by its `h2`. The groups, their order and each card's icon, label and description come from `SETTINGS_GROUPS` in `client/src/lib/navigation.ts`, filtered by `visibleSettingsGroups(me)`; empty groups are left out. A new settings page needs one entry in `SETTINGS_GROUPS`. That entry also gives its header title (`getPageMeta` reads the groups), so there is no separate `PAGE_META` entry. The overview is UX only; each page keeps its own permission gate.

### SettingsCard

Files: `client/src/components/settings/SettingsCard.tsx`
Last updated: 2026-12-26

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Whole card is one Next `Link`, `block h-full rounded-2xl`; shadcn `Card` with `size="sm"`; hover ring `group-hover/settings-card:ring-foreground/25` |
| Primary text | `CardTitle` (the card's label) |
| Secondary text | `CardDescription` (one line from `SETTINGS_GROUPS`) |
| Spacing | Content `flex items-start gap-3`; icon tile `flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted`; text column `flex min-w-0 flex-col gap-1 break-words` |
| Interactive states | Focus `focus-visible:ring-3 focus-visible:ring-ring/50` on the link; hover ring as above; `aria-labelledby` and `aria-describedby` point at the title and description |
| Feedback | None |
| Accent | Hugeicons icon in the tile, `strokeWidth={2}`, `size-5`, `aria-hidden` |

**Pattern notes:** One card per settings page, rendered as an `li` by `SettingsOverview`. The whole card is the link, so keep the description short. Icon, label and description come from `SETTINGS_GROUPS`; do not hard-code them here.

### SettingsBackLink

Files: `client/src/components/settings/SettingsBackLink.tsx` (rendered by `client/src/app/(protected)/settings/layout.tsx` above every settings page)
Last updated: 2026-12-26

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Through `BackButton`: `inline-flex w-fit rounded-full` pill |
| Primary text | None |
| Secondary text | `text-sm font-medium text-muted-foreground` (through `BackButton`) |
| Spacing | Through `BackButton`: `gap-2` |
| Interactive states | As `BackButton`; visible text "Back to settings" (`showBackTo`) |
| Feedback | Renders nothing when `settingsBackTarget` returns null: no visible settings card for this person, or a path that is not a settings page |
| Accent | None |

**Pattern notes:** The one back link for `/settings/*`; do not add a back button to a settings page itself. The target comes from `settingsBackTarget(me, pathname)` in `client/src/lib/navigation.ts`: a settings card page goes to `/settings`; `/settings/integrations/meta` goes to `/settings/integrations`, and only when the person can open that card. It is a real link, so unsaved-changes guards see the click.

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
| Interactive states | Search `InputGroup` `h-9 min-w-0 flex-1 max-md:h-11 sm:w-72 sm:flex-none`; refresh is shadcn `Button variant="outline" size="icon-sm"` (`max-md:size-11`, 2026-12-22), spins while refreshing |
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

**Pattern notes:** Right-side sheet for create and edit (developer decision, 2026-12-14/15). Width override is the only change to the shadcn sheet; do not edit `components/ui`. A wider right-side sheet must put its width on `data-[side=right]:` classes (as `LeadFormSheet` and `OnboardingWizard` do), because the base sheet's own right-side rules outrank a plain `sm:max-w-*`; the header needs `pe-12` to clear the close button. It stays mounted and is driven by `open`, with `useExitableDialog` (`session` keys the form so it starts fresh each time). Edit waits for data fetched after `openedAt` (latched, so a refetch never resets the open form). Core fields are first, optional details are under "More details". Edit sends only the changed fields (PATCH). Create navigates to the detail page; edit closes with a toast.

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
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | react-phone-input-2 with `containerClass="phone-input"`; styled by `phone-input.css` to match shadcn `Input`; country list is `position: fixed` and kept inside the viewport |
| Primary text | Input text (inherited) |
| Secondary text | None |
| Spacing | Set by `phone-input.css` |
| Interactive states | `disabled` passes through; `enableSearch` country search (placeholder "Search country", "No results"); `autoFormat`; default country AE, with `PREFERRED_COUNTRIES` listed first |
| Feedback | `aria-invalid` and `aria-describedby` on the input |
| Accent | None |

**Pattern notes:** Use it for every phone field: company, contact, lead and convert forms (2026-12-17). Pair with `<Label htmlFor={id}>`. `onChange` gives E.164 (`+` plus digits), or an empty string when only the dial code is typed. Validation is google-libphonenumber on both sides; the server stores E.164. Do not add a second country dropdown here; use `CountrySelect` for the address country. The `react-phone-input-2` CSS import stays in this file.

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
Last updated: 2026-12-26

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Link `inline-flex w-fit self-start rounded-full`; circle `flex size-8 items-center justify-center rounded-full border bg-card` |
| Primary text | None |
| Secondary text | `text-sm font-medium text-muted-foreground` (hover `text-foreground`) |
| Spacing | Gap `gap-2`; icon `size-4` |
| Interactive states | Hover fills the circle with `bg-muted`; focus ring `focus-visible:ring-3 focus-visible:ring-ring/50`; `aria-label="Back to <label>"` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Sits above the title card on a detail page. `showBackTo` (feature 28f) makes the visible text "Back to <label>" instead of the label alone; the default is the label only. The `aria-label` is always "Back to <label>". `useListReturnUrl(basePath)` returns the last list URL (path and query) for that list, so Back restores the filters and page. The URL is remembered in sessionStorage (`vista:list-url:`) by `useUrlQuery`; only same-path URLs are accepted. `clearListReturnUrls()` must run on sign-out, because the stored search text belongs to the last user.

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

### Record detail page layout (companies, contacts, deals, leads)

Files: `client/src/components/accounts/AccountDetailView.tsx`, `client/src/components/contacts/ContactDetailView.tsx`, `client/src/components/deals/DealDetailView.tsx`, `client/src/components/deals/DealOverview.tsx`, `client/src/components/leads/LeadDetailView.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Header and main panel are `ContentSurface`s; the summary is a sibling `aside`, not nested |
| Primary text | Name `h2` `text-2xl font-semibold tracking-tight break-words`, the page's record heading (the header title stays "Accounts"/"Companies" via `PAGE_META`) |
| Secondary text | Header meta `text-sm text-muted-foreground`; field labels `dt text-xs text-muted-foreground`; "Not set" `text-muted-foreground` |
| Spacing | Tab row `flex flex-wrap items-center justify-between gap-3`: `BackButton` left, `TabsList` right; Overview grid `grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]` (details and summary left; follow-ups, notes and files right); field grid `grid gap-4 sm:grid-cols-2` |
| Interactive states | Actions `outline` (Edit, Archive, Unarchive), shown per `actions`; `TabsList` in the default pill style (as leads and deals), `aria-label` "Company details", "Contact details", "Deal details" or "Lead details"; tabs scroll sideways inside their own box on phones |
| Feedback | "Archived" `Badge variant="outline"`; load error or 404 in `Alert variant="destructive"` with a link back to the list (secondary button); loading `Skeleton` with `aria-label="Loading company"` |
| Accent | Tags are `TagBadge` (coloured when the tag has a colour); status uses `AccountStatusBadge` |

**Pattern notes:** The header card stays visible on every tab. Tabs by record (feature 14): Companies are Overview, Activity, Contacts, Deals and Lead records; Contacts are Overview, Activity and Lead records; Deals are Overview and Activity; Leads are Overview and Activity. Contacts, Deals and Lead records are shown only when the reader can use them, and a tab that disappears falls back to Overview. Overview: the details (a definition list) on the left, then, on a company or contact, the Summary (owner, created by and date, tags, parent, shown as "outside your scope" when hidden, and child companies as links). The right column is 24rem: `RecordFollowUps` (when shown), `RecordNotes`, then `RecordFiles`. The whole Overview is one `RecordFileDrop`. Activity is `RecordActivity`, the timeline only, with no composer. On a deal, the Overview also has the Lead card (`DealLead`) and the stage history. On a lead, the left column is `LeadNeeds`. The Back link (`BackButton`) sits left of the tabs and uses `useListReturnUrl` for the list it came from ("/companies" on a company). Do not add empty tabs or a second note box.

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
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `MultiFilterSelect` trigger (see `MultiFilterSelect`) |
| Primary text | Selected label: "Anyone", one name, or first name " +N" |
| Secondary text | Inactive owners suffixed "(inactive)"; search label "Search people" |
| Spacing | Set by `MultiFilterSelect` |
| Interactive states | Options: "All owners", "Me", then owners in scope for `module`, with server search (300 ms debounce, `FILTER_OPTIONS_LIMIT`). Several owners can be ticked. The search box shows when there are more than `SEARCH_THRESHOLD` owners |
| Feedback | `nameOf` labels a chosen owner that is not in the loaded options (fallback "Selected owner"). `onToggle(id, on, label)` reports one tick; the caller keeps the label for chips |
| Accent | None |

**Pattern notes:** Props: `module`, `selected` (string[]), `myId`, `nameOf`, `onToggle`, `onClear`. The `onPick` prop is gone. An optional `label` prop (added 2026-12-23) sets the field name; see the file for the default. The owner filter for list pages, used by the Companies and Contacts filters. It reads `GET /users/owner-options`, so roles without `USERS.view` can still filter by owner. The list hides it for Own scope (`showOwnerFilter`). Do not write a second owner filter. The assign picker (`OwnerSelect`, feature 08) is a separate component.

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

### Ownership dialogs

Files: `client/src/components/ownership/ReassignDialog.tsx`, `client/src/components/ownership/HandOverDialog.tsx`
Last updated: 2026-12-17

Use the reassignment dialog for a selection of companies or contacts. Use the handover dialog for all visible records of one user, optionally after deactivation. The change rows of a record's history are no longer a separate list: they are rows of the Activity timeline, drawn by `HistoryEntry` (see the entry below). `RecordHistory` is removed.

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
Last updated: 2026-12-26

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Each page is `PermissionGate module="LEADS" action="configure"` with `AccessDenied` as the fallback, around one `ContentSurface`. Nothing nested |
| Primary text | Table rows (inherited). No `h1`; the title comes from `PAGE_META` |
| Secondary text | Table footnote `text-sm text-muted-foreground` (Tags: "Numbers include archived records." with merge rights, otherwise "Numbers include only records you can see."); empty state `rounded-xl bg-muted/40 p-6` |
| Spacing | Stack `flex flex-col gap-4`: `ListToolbar`, notices, table, pagination |
| Interactive states | Toolbar refresh (`icon-sm`, outline) and the solid `Button size="sm" className="max-md:h-9"` ("Add source" or "Add tag") in `actions`. Tags also has a search box (URL `q`, 300 ms debounce), a `SortHead` on the name, and `ListPagination` (50 per page, `page` in the URL; a page past the end steps back) |
| Feedback | Loading: 8 `Skeleton h-11` with `aria-busy` and `aria-label`. Error with no data: destructive `Alert` ("... could not be loaded") with a secondary Retry. Error after data: see the "could not be refreshed" alert below |
| Accent | None |

**Pattern notes:** The settings layout's back link (`SettingsBackLink`) sits above; the settings overview replaced the tabs in feature 28f. Each page renders only its component inside one `ContentSurface`. Do not wrap these in `ListPageLayout`, which cancels the shell padding under the tabs. Dialogs stay mounted and use `useExitableDialog`, and every dialog is hidden in an effect cleanup, so a page that stays mounted but hidden never shows an old dialog. `listTags` uses `refetchOnMountOrArgChange`, because counts change when records are tagged elsewhere. Lead sources have no search or pagination; the list is at most 50 rows and returned whole.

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

### RecordFiles (Files card)

Files: `client/src/components/files/RecordFiles.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` with `min-w-0` |
| Primary text | Heading "Files" `text-lg font-semibold tracking-tight` (focusable, for focus return) |
| Secondary text | "No files yet" and "Drop files here or use Upload" `text-sm text-muted-foreground` (the second only with a mouse); "Page n of m" `text-sm text-muted-foreground` |
| Spacing | Rows in `divide-y divide-border/60`; heading row `flex items-center justify-between gap-2` |
| Interactive states | Outline "Upload" `sm` when `canUpload` (on a touch screen, a menu with "Take photo" and "Choose files"); "Show more" ghost; "Newer" and "Older" outline when there is more than one page |
| Feedback | "Files could not be loaded" with Retry; `Skeleton` while loading; `role="status"` regions for upload progress and for "File renamed" or "File deleted" |
| Accent | Type icon colour from `fileKind` |

**Pattern notes:** The Files card on each record's Overview, in the right column below the notes. It must sit inside a `RecordFileDrop` (it reads `useFilePicker` and renders nothing outside it). It shows the record's own files and, on a company or contact, those of the records that belong to it. Rename and Delete follow each file's `actions`. Do not add a Files tab. Files of another record show "on the deal …" or "from the lead …" as links. Work (service cycles, feature 24 Part B) is a fifth files home: a work file shows no record link, because it sits on the work itself. The card's buttons are 44 px on phones for every home.

### RecordFileDrop

Files: `client/src/components/files/RecordFileDrop.tsx` (exports `RecordFileDrop`, `useFilePicker`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrapper `relative min-w-0` plus the caller's class; drop cover `border-2 border-dashed border-primary rounded-2xl` with a `bg-background` label |
| Primary text | Cover label "Drop to attach" `text-lg font-semibold` |
| Secondary text | None |
| Spacing | The caller sets the grid; the cover is `fixed inset-4` |
| Interactive states | No drop and no cover without `files.canUpload`. Hidden file inputs (`aria-hidden`, not tabbable): several files, and a photo input with `accept="image/jpeg"` and `capture="environment"` |
| Feedback | The cover shows while files are dragged over the record and ends 400 ms after the last `dragover`, or on drop. Other drags (text, links) never show it |
| Accent | Primary (dashed border) |

**Pattern notes:** Wraps a record's whole Overview (company, contact, deal and lead). It gives `useFilePicker()` to the card and to the note box's paperclip (`ActivityComposer`), so each record has one set of inputs. Accepted types come from `ACCEPT_ATTRIBUTE` in `lib/attachments.ts`. Do not add a second drop area inside it.

### FileRow

Files: `client/src/components/files/FileRow.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; the card divides the rows |
| Primary text | File name as a `Button variant="link"` `text-sm font-medium wrap-anywhere`, the row's first control |
| Secondary text | "size · uploader · time" `text-xs text-muted-foreground`, the time `whitespace-nowrap`; "on the deal …" or "from the lead …" `text-xs` |
| Spacing | `flex items-start gap-2 py-2.5`; menu button `-my-1 -me-1.5` |
| Interactive states | The name opens a preview or downloads (`aria-label` "Preview" or "Download" plus the name). Menu (`icon-sm` ghost, "Actions for <name>"): Download; Rename if `actions.rename`; Delete if `actions.delete` (`destructive`) |
| Feedback | `aria-busy` while the file is being opened |
| Accent | Coloured type icon from `fileKind` |

**Pattern notes:** One stored file in the card. The link to its home record appears only when the file was added to another record. The menu follows `actions`, never the role name.

### UploadRow

Files: `client/src/components/files/UploadRow.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a `li` in the card's list |
| Primary text | File name `text-sm font-medium wrap-anywhere` |
| Secondary text | "Waiting", "42%" or "Saving…" `text-xs text-muted-foreground tabular-nums`; the error `text-xs text-destructive` with `role="alert"` |
| Spacing | `flex items-start gap-2`; the bar sits below with `mt-1.5` |
| Interactive states | Cancel while queued or sending (not once saving). After a failure, Retry (only when the file passes `checkFile`) and Dismiss; ghost `sm` buttons with labels that name the file |
| Feedback | `Progress` bar (track height `h-1`) while sending. The percent is shown, not announced |
| Accent | Coloured type icon |

**Pattern notes:** One upload from choosing until saved. Files go one after another, so a row waits its turn, and one failure does not stop the rest. A stopped upload may still have been saved by the server, so the list reloads after a cancel.

### RenameFileDialog and DeleteFileDialog

Files: `client/src/components/files/RenameFileDialog.tsx`, `client/src/components/files/DeleteFileDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Rename: `Dialog` `sm:max-w-md`. Delete: `AlertDialog` default |
| Primary text | "Rename file"; "Delete this file?" (`AlertDialogTitle`) |
| Secondary text | Delete names the file, `wrap-anywhere`: "… will be permanently deleted. This cannot be undone." Rename's "file type stays the same" is screen-reader only |
| Spacing | Rename form `grid gap-4`, field `grid gap-2` |
| Interactive states | Rename: one field, the extension shown as fixed text in an `InputGroup`; Cancel (outline) and a solid **Save**. Delete: Cancel and a destructive "Delete file" ("Deleting…" while saving) |
| Feedback | `role="alert"` under the field (rename) or the text (delete). Closing is blocked while saving |
| Accent | Destructive button, Delete only |

**Pattern notes:** Rename keeps the stored extension and sends only the base name; the same name just closes. Delete is permanent (there is no bin) and says so. Both keep the file in state until the dialog has closed, so the text does not go blank. `RecordFiles` moves focus back to the row, or to the heading, when they close.

### FilePreviewDialog

Files: `client/src/components/files/FilePreviewDialog.tsx` (moved from `components/leads`)
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `DialogContent` `gap-0 overflow-hidden p-0` with `showCloseButton={false}`. A PDF: `flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col sm:max-w-none md:max-w-4xl` (near full screen below `md`, capped at `max-w-4xl` from `md`). An image: `sm:max-w-3xl` |
| Primary text | File name as `DialogTitle`, `min-w-0 flex-1 truncate` |
| Secondary text | Screen-reader description "File preview" (`sr-only`) |
| Spacing | Header `shrink-0 px-4 py-3`, one aligned row (`flex items-center gap-2`): title, Download, close |
| Interactive states | Outline "Download" `sm` with the download icon; it reuses the same object URL. Its own close button: `ghost` `icon`, `aria-label="Close"`, through `DialogClose` |
| Feedback | PDF: an edge-to-edge `iframe` (`min-h-0 w-full flex-1`, no padding) with `#view=FitH` added to the URL. Image: `max-h-[70dvh] object-contain p-4 pt-0 sm:p-6 sm:pt-0` |
| Accent | None |

**Pattern notes:** Shows PDFs and images from an object URL that `useRecordFiles.open` makes. The caller revokes that URL when `onClose` runs. For a PDF, `useRecordFiles.open` downloads it instead of previewing when the window is below `md` or the pointer is coarse (touch). The dialog keeps the last preview until it has closed. It is also used by `useTemplatePreview` and `useQuotationActions`, which pass their own object URLs; the callers revoke them.

### useRecordFiles

Files: `client/src/hooks/useRecordFiles.ts` (exports `useRecordFiles`, type `RecordFiles`, `UploadItem`, `FILES_PAGE`)
Last updated: 2026-12-17

A hook, not a visual pattern; the look is in `RecordFiles`, `UploadRow` and `FileRow`.

**Pattern notes:** Held by the record page (lead, company, contact, deal) and passed to `RecordFileDrop` and `RecordFiles`, so uploads keep going while the Activity tab is open. The queue runs one file at a time, and each file is sent to the record it was chosen for. The first 10 files show; "Show more" adds 10 up to 100; beyond 100, "Newer" and "Older" page the list. When the page is left for good, the running upload stops and the rest are marked "Try again", because their `File` objects are still held. Uploads are React state, not RTK Query state.

### lib/upload-fetch.ts

Files: `client/src/lib/upload-fetch.ts` (exports `uploadAwareFetch`, `registerUploadProgress`, `UPLOAD_PROGRESS_HEADER`)
Last updated: 2026-12-17

A helper, not a visual pattern.

**Pattern notes:** `fetch` cannot report upload progress. `baseApi` passes `uploadAwareFetch` as `fetchFn` for every request, but only a request with the progress header (`x-upload-progress-key`) goes through `XMLHttpRequest`; it is answered with a normal `Response`, so token refresh and error handling stay the same. The header is never sent to the network. The body is read again on each send, so a retry after a token refresh sends the whole file. Only the upload path registers a key; no component calls the function directly.

### lib/download.ts

Files: `client/src/lib/download.ts` (exports `clickDownload`, `downloadObjectUrl`)
Last updated: 2026-12-17

A helper, not a visual pattern.

**Pattern notes:** `downloadObjectUrl` starts a download from an object URL and keeps the URL for 60 seconds, because iPhones ask before saving and read the file only after the answer. `clickDownload` does not revoke the URL; the caller does. Downloads and previews both use the authenticated object URL made by `useRecordFiles.open`.

### Progress (shadcn)

Files: `client/src/components/ui/progress.tsx` (added with the shadcn CLI; not edited)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Track `bg-muted rounded-4xl`, height set by the caller; indicator `bg-primary` |
| Primary text | None |
| Secondary text | None |
| Spacing | `flex flex-wrap gap-3` on the root (`UploadRow` sets `gap-0`) |
| Interactive states | None (read only). `UploadRow` gives the root an `aria-label` |
| Feedback | Value 0 to 100 |
| Accent | Primary |

**Pattern notes:** Used for an upload in progress in `UploadRow`, with the track set to `h-1` through `[&_[data-slot=progress-track]]:h-1`. Do not edit `components/ui`.

### LeadStatusBadge

Files: `client/src/components/leads/LeadStatusBadge.tsx` (exports `LeadStatusBadge`, `LEAD_STATUS_DOT`, `LEAD_STATUS_ICON`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `border-0`, solid fill `bg-lead-<status>` (one `--lead-*` token per status, one set for both themes) |
| Primary text | `LEAD_STATUS_LABEL`, `text-lead-foreground` (white) |
| Secondary text | None |
| Spacing | `h-6 gap-1.5 px-3` |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: New `CircleIcon`, Attempted `CallOutgoing01Icon`, Contacted `Message01Icon`, Qualified `CheckmarkCircle02Icon`, Unqualified `CancelCircleIcon`, Junk `SpamIcon` (new 2026-12-17), Converted `UserCheck01Icon`; icons `aria-hidden` |
| Accent | Status colour from `globals.css` `--lead-*` tokens; Junk is `bg-lead-junk` |

**Pattern notes:** Use for a lead's status. `LEAD_STATUS_DOT` is the same colour as a small dot, used in board column headers and the status menu. Keep one colour per status, and keep the label, because colour is never the only signal. Junk is a closed status with its own reasons (see `UnqualifyLeadDialog`); its badge and dot follow the same rule as the others.

### LeadStatusPath

Files: `client/src/components/leads/LeadStatusPath.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Container `min-w-0`; no surface. The steps are `StepPath` (`layout="grid"`) |
| Primary text | Current step as `StepPath` (`font-semibold text-primary-foreground` on `bg-primary`); closed reason `font-semibold` |
| Secondary text | Passed and ahead steps as `StepPath`; closed note `whitespace-pre-wrap text-muted-foreground`; hint `text-sm text-muted-foreground` |
| Spacing | Row `flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6`; closing buttons `flex shrink-0 flex-wrap gap-2` beside the path from `sm` up; closed status block `mt-3 text-sm` |
| Interactive states | Steps are `StepPath` buttons, disabled while busy or without `actions.edit`. "Mark unqualified" and "Mark as junk" are `outline sm` buttons, shown with `actions.edit`; on the current closed status the label is "Change reason"; the Junk button has a spam icon |
| Feedback | `aria-busy` on the wrapper; sr-only `role="status"` "Saving status" or "Status: <label>"; a closed lead shows `LeadStatusBadge` with its reason |
| Accent | Current step blue, from `StepPath`, only |

**Pattern notes:** Status path on the lead detail page (in `LeadHeader`). Props: `lead`, `busy`, `hint`, `onChange(status)`, `onUnqualify(to)`, where `to` is `UNQUALIFIED` or `JUNK` (`LeadClosedStatus`). Steps come from `LEAD_PATH_STATUSES` in `lib/leads.ts` (New, Attempted, Contacted, Qualified). Converted shows only `LeadStatusBadge`. Unqualified and Junk are not steps: they are set through the buttons and `UnqualifyLeadDialog`, so an unqualified or junk lead has no current step.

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
| Feedback | Choosing Unqualified or Junk calls `onUnqualify(to)` (opens the reason dialog) instead of saving |
| Accent | Status dot (`LEAD_STATUS_DOT`, `size-2`, `aria-hidden`) |

**Pattern notes:** Render inside `DropdownMenuContent`. It is used by `LeadActionsMenu`, so it appears in the list row and the board card. Keep the reason step in the dialog, not here.

### UnqualifyLeadDialog

Files: `client/src/components/leads/UnqualifyLeadDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` with `DialogContent`; the close action is blocked while saving |
| Primary text | Title "Mark <lead> unqualified" or "Mark <lead> as junk"; "Change the reason" when the lead already has that status |
| Secondary text | Description: "Choose why this lead is not a fit." (Unqualified) or "Junk is for leads that were never real customers." (Junk), then "You can reopen it later by choosing another status."; note hint "(optional)" `text-muted-foreground`, or a required `*` for Other |
| Spacing | Form `grid gap-4`; `DialogFooter` for Cancel and the submit |
| Interactive states | Reason is a shadcn `Select` over `LEAD_CLOSED_REASONS[to]`; Note is a `Textarea` (`LEAD_UNQUALIFIED_NOTE_MAX_LENGTH`); "Other" needs a note; submit reads "Mark unqualified", "Mark as junk" or "Save reason" (when editing), and "Saving…" while saving |
| Feedback | Field errors `FieldError role="alert"` with `aria-invalid` and `aria-describedby`; form error in `Alert variant="destructive"` inside `aria-live="polite"`; server field errors map to the reason and note |
| Accent | None |

**Pattern notes:** One dialog for both closed statuses. `to` (`LeadClosedStatus`: `UNQUALIFIED` or `JUNK`) picks the title, the text and the reason list. Reasons come from `LEAD_CLOSED_REASONS` in `lib/leads.ts`, which matches the server. An older reason no longer offered for that status stays selectable on its own lead. Junk reasons are Spam, Wrong or fake details, Job seeker, Competitor, Affiliate and Other. Stays mounted and is driven by `open`; keep `lead` set until `onExited`. The form is keyed by `session`, so each opening starts fresh. Used by `LeadsManagement` for the row menu and for a drop on the board (the card waits in its new column until the dialog saves; closing puts it back).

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

Files: `client/src/components/leads/LeadBoard.tsx`, `LeadBoardColumn.tsx`, `LeadBoardCard.tsx`, `client/src/hooks/useLeadBoard.ts` (move state in `client/src/hooks/useBoardMoves.ts`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Board scroller `flex gap-3 p-3 lg:p-4`; column `rounded-xl bg-muted/50`; drop highlight `bg-accent ring-2 ring-ring/60 ring-inset`; card `rounded-lg bg-card shadow-xs ring-1 ring-border/60` |
| Primary text | Column heading `h2 text-sm font-medium`; card name `font-medium` |
| Secondary text | Count `text-xs tabular-nums text-muted-foreground`; company, source, owner and age `text-xs text-muted-foreground`; "No leads" and "Show more" `text-muted-foreground` |
| Spacing | Column `w-[min(18rem,85vw)]` below `md`, then `md:flex-1 md:basis-0 md:min-w-52 md:max-w-96`; header `px-3 py-2.5`; body `gap-2 px-2 pb-2`; card `p-3` |
| Interactive states | Mouse drags after 6 px, touch after a 250 ms hold, only when `actions.edit`, not Converted, not archived and not moving. The name link stretches over the card; the menu sits above it and stops press propagation. Dragged card `opacity-40`. Converted column never takes a drop. A drop on Junk, or a menu move to it, opens the reason dialog first (`UnqualifyLeadDialog` with `to="JUNK"`); the card waits in the Junk column until the dialog saves, and closing the dialog puts it back. Below `md` columns snap sideways |
| Feedback | `DragOverlay` shows the card preview; announcements use names and column labels, never ids; loading 3 `Skeleton h-24`; column error `role="alert"` with Retry; "Could not load more" `role="alert"` with Retry; past 100 loaded, "Showing the first 100 of N" |
| Accent | Column dot `LEAD_STATUS_DOT` |

**Pattern notes:** The board view for leads (plan 10 section 10). `LeadBoard` owns the `DndContext` and overlay. The page owns the data, the dialogs and `onMove`. `useLeadBoard` runs one query per status (`statuses=<one>`, 25 first, doubling up to 100). A move is held in state with its own token and drawn in its new column until the target column is fresh (a finished request that started at or after the save's `savedAt`) and every other column is fresh or no longer lists the lead. It ends after 1.5 s with no column fetching, or after 10 s at most. Only the move with that token can save, discard or time out, so a late answer never touches a newer move. Undo starts a reverse move through `observeLeadUndo`. The drop target is `pointerWithin` only (the column under the pointer), so a drop on Converted or outside the board takes no column and the card flies back. After a card's menu moves it, `restoreActionsFocus` in `LeadsManagement` focuses the new menu button, or the board region if the card left the board, but only while focus is nowhere else. Since 2026-12-17 the move state (tokens, `begin`, `saved`, `discard`, timers) is in `useBoardMoves`, shared with the deals board; `useLeadBoard` keeps the queries and column drawing. **The Deals board (`DealBoard`, `useDealBoard`) uses the same shape:** one `DndContext` with a `DragOverlay`, one query per column, a pending move with its own token, and no drop on a column that cannot take it. Do not add drag to the archived view.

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

### LayoutToggle and useStoredLayout

Files: `client/src/components/common/LayoutToggle.tsx`, `client/src/hooks/useStoredLayout.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Group `rounded-lg bg-muted p-0.5`; chosen button `bg-background shadow-xs` |
| Primary text | Icon only |
| Secondary text | Unchosen icon `text-muted-foreground` |
| Spacing | Buttons `size-7` (`max-md:size-8`), `gap-0.5` |
| Interactive states | Two `Button variant="ghost" size="icon-sm"` with `aria-pressed`, `aria-label` "List" and "Board", and a tooltip each; the pressed one does nothing; group `aria-label="Layout"` |
| Feedback | `value` is null until the stored choice is known, so nothing is pressed during hydration |
| Accent | None |

**Pattern notes:** Segmented List and Board switch (Hugeicons `LeftToRightListBulletIcon` and `KanbanIcon`). The choice lives in the URL key `layout=board|list` (`view` is taken by Archived) and is remembered in localStorage under a page key: `LEADS_LAYOUT_KEY` (`vista.leads.layout`) or `DEALS_LAYOUT_KEY` (`vista.deals.layout`); the URL wins. `useStoredLayout(key)` uses `useSyncExternalStore` and returns "unknown" on the server and during hydration, so server and first client render match. `storeLayout(key, layout)` writes and notifies. Used by `LeadsManagement` and `DealsManagement`. Give any new list-and-board page its own key.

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
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent` (the page scrolls, not the card, with `showCloseButton={!saving}`); sections have no frame |
| Primary text | Title "Convert lead"; section legends "Company", "Contact", "Deal" (`SectionHeading`: a tinted icon circle, blue, teal and green as in the sidebar, then `text-base font-semibold`); heading "Already in your contacts" `font-semibold` |
| Secondary text | Description "New records go to <owner>." plus "Locked details come from the lead. Edit the lead to change them." when some details are locked; hints `text-xs text-muted-foreground` ("Choose a company first.", "No matching contacts.") |
| Spacing | Form `grid min-w-0 gap-8`; section legends `mb-3`; the deal's `DealValueFields` uses `gridClassName="grid-cols-2 sm:grid-cols-3"` |
| Interactive states | Each section's legend has a "Use existing" or "Create new" `outline sm` button (`canSwitchAccount` and the contact equivalent), which swaps between an existing record and a new one. Known lead data is locked: the matching fields are read-only and send the lead's own values. Known contacts get "Use", or "Selected" with `aria-pressed`. Submit "Convert lead" / "Converting…". The Deal section is always created when the person may create deals; there is no checkbox |
| Feedback | Field errors `role="alert"` with `aria-invalid` and `aria-describedby`; focus goes to the first error in screen order; form error in `Alert variant="destructive"`; success toast "Lead converted"; cancel returns focus to the lead's convert button |
| Accent | Primary submit button only |

**Pattern notes:** The convert dialog for a lead (plan 11). Suggests existing companies from the duplicate check (company name and email) and existing contacts with the lead's exact email or phone. Server field paths (`newAccount.*`, `newContact.*`, `newDeal.*`) map to the form fields. Converting always creates a deal (developer decision, 2026-12-17), so there is no checkbox. The **Deal** section holds Title (preset from the company or lead name), Service or package (`CatalogItemPicker`, feature 18, with its link state from `useDealCatalogLink`), `DealValueFields` (`idPrefix`, `value`, `errors`, `onChange`, `gridClassName`) and Expected close date (`DatePicker`). A person without DEALS view and create, or without DEALS assign for someone else's lead, gets the refusal dialog "You can't convert this lead" instead of the form. The converted lead's header shows "View deal" (`LeadHeader`). Keep the field order, because focus follows it. Feature 18 placed Service or package between Title and the value fields on purpose (plan 18 section 6.7); do not move it below the value fields.

### ConvertedLeadRecords

Files: `client/src/components/leads/ConvertedLeadRecords.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; sits in the company or contact detail tab |
| Primary text | Lead name `h3 font-semibold wrap-anywhere` (one lead) |
| Secondary text | "No converted leads are visible." `text-sm text-muted-foreground` |
| Spacing | Stack `grid gap-5`; header row `flex flex-wrap gap-2` |
| Interactive states | "Open lead" `Button variant="outline" size="sm"` links to `/leads/<id>`; `OptionSelect` appears with more than one converted lead; `ListPagination` when `total > limit` |
| Feedback | Loading `Skeleton h-16`; error `Alert variant="destructive"` "Could not load the converted leads." with Retry |
| Accent | None |

**Pattern notes:** Used by `AccountDetailView` (`entity="ACCOUNTS"`) and `ContactDetailView` (`entity="CONTACTS"`), on the "Lead records" tab. Each lead shows its name and **Open lead**. Its files are in the Files card (`RecordFiles`) on the company's or contact's Overview, with a link back to the lead (feature 16). The lead's notes and calls are in the lead's Activity tab, so they are not repeated here (feature 14). Do not add a write action here.

### UndoConversionDialog

Files: `client/src/components/leads/UndoConversionDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent className="gap-4 sm:max-w-md"`; sections have no frame |
| Primary text | Title "Undo conversion?"; section headings "Delete permanently" and "These stay as they are" `h3 font-semibold`; record names `font-medium wrap-anywhere` |
| Secondary text | Description "<lead> goes back to Qualified with its notes and files. You can convert it again."; kind labels "Company", "Contact", "Deal" `text-muted-foreground`; reasons and "Changed since the conversion." `text-sm text-muted-foreground`; "Nothing will be deleted." when no record can be |
| Spacing | Form `grid min-w-0 gap-5`; sections `grid gap-3` |
| Interactive states | One shadcn `Checkbox` per deletable record, all ticked by default (untick to keep). A record whose parent stays is disabled and says "Stays, because its ... stays." Footer: Cancel (`outline`) and the submit, which reads "Undo conversion" (default) or "Undo and delete" (`destructive`) when a record is ticked, and "Undoing…" while saving. Retry (`outline sm`) when the preview fails |
| Feedback | "This can't be reversed. Untick anything you want to keep." in `text-destructive`; a blocked conversion (won or lost deal) shows `role="status"` text and only Close; errors in `Alert variant="destructive"`; a 404 or 409 on the preview closes the dialog with a toast and refreshes the lead; success toast names what was deleted and what was kept |
| Accent | Destructive submit when something is ticked |

**Pattern notes:** Undo for a converted lead (feature 11a, `context/plans/11a-undo-conversion.md`). Opened from the Undo conversion item in `LeadHeader`, which shows only when `actions.undoConversion` is true. `LeadDetailView` mounts it only while open (`{undoing && …}`), so it is not a stay-mounted dialog. It reads the preview with `useGetUndoPreviewQuery` (refetched on open) and sends `convertedAt` from that preview as the precondition. Records are deleted permanently, never archived. Deleted kinds go to the record's timeline as kinds, never names. After it closes, focus goes to `#lead-heading`. A kept company or contact that is archived is shown with the reason; unarchive it before reusing its details.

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

### useBoardMoves

Files: `client/src/hooks/useBoardMoves.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (state only) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a; the board's cards are the controls |
| Feedback | A moved card is drawn in its new column until the lists show it. It ends when the lists catch up, after 1.5 s with nothing fetching, or after 10 s at most. A failed move is dropped at once |
| Accent | n/a |

**Pattern notes:** `useBoardMoves<Card, Column>({ isDone, fetching })` holds the pending moves of a board. It is shared by `useLeadBoard` and `useDealBoard`. Each move has its own token, so saving, discarding and the timers act only on that move and a late answer never touches a newer one. It returns `begin`, `saved`, `discard`, `cancelUnsaved` and `isMoving`, and clears everything when the page is hidden. It knows nothing about queries: the board says when a saved move `isDone` and whether a column is `fetching`. Keep query logic out of it.

### MoneyValue and formatMoney

Files: `client/src/components/common/MoneyValue.tsx`, `client/src/lib/money.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (text only) |
| Primary text | Amount `whitespace-nowrap tabular-nums`, inheriting the text colour, for example `AED 12,500.50` |
| Secondary text | Empty value "No value yet" in `text-muted-foreground` (the caller can change it); period suffix `/m`, `/q` or `/y` |
| Spacing | None; the caller right-aligns in tables (`text-end`) |
| Interactive states | None |
| Feedback | The suffix is `aria-hidden`; screen readers hear "per month", "per quarter" or "per year". One-time work has no suffix |
| Accent | None |

**Pattern notes:** Use for every price. `formatMoney(amount, currency)` takes the API's decimal string and formats it with `Intl.NumberFormat("en-AE")`: the currency code is shown and whole amounts drop the zeros (`AED 1,000`). Never turn an amount into a number. `PERIOD_SUFFIX` and `PERIOD_SPOKEN` hold the period labels. `formatAmount` gives a grouped number with no currency (History). `currencyLabel` gives "AED · UAE Dirham" for pickers, from `Intl.DisplayNames`. The Intl type widening lives in `lib/money.ts` only.

### DealBoard, DealBoardColumn, DealBoardCard, useDealBoard and observeDealUndo

Files: `client/src/components/deals/DealBoard.tsx`, `DealBoardColumn.tsx`, `DealBoardCard.tsx`, `client/src/hooks/useDealBoard.ts`, `client/src/hooks/useMoveDealStage.ts` (`observeDealUndo`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Column `rounded-xl bg-muted/50`; card `rounded-lg bg-card p-3 shadow-xs ring-1 ring-border/60`; drop highlight `bg-accent ring-2 ring-ring/60 ring-inset`; the Won column fades while dragging (`opacity-60`) |
| Primary text | Card title is a link `font-medium` that stretches over the card; column heading `h2 text-sm font-medium` |
| Secondary text | Company `text-xs text-muted-foreground`, italic "A company you can't see" when hidden, "(archived)" suffix; due date `text-xs text-muted-foreground`; "Overdue" in `font-medium text-destructive` with an icon; count `text-xs tabular-nums`; "No deals" in an empty column |
| Spacing | Column `w-[min(18rem,85vw)]` below `md`, then `md:flex-1 md:basis-0 md:min-w-40 md:max-w-80`; header `px-3 py-2.5`; body `gap-2 px-2 pb-2` |
| Interactive states | Mouse drag after a few pixels, touch after a press and hold; the dragged card is `opacity-40`; the menu sits above the link and stops press propagation; a click within 300 ms after a drag is ignored. Won never takes a drop. "Show more" raises the limit for the whole board (25, 50, 100) |
| Feedback | Drag overlay (`DealBoardCardPreview`); "Showing the first 100 of N" at the maximum; skeleton columns while loading |
| Accent | Column dot `STAGE_DOT` (colour by stage type) |

**Pattern notes:** The deals board, adapted from the leads board. `DealBoard` owns the `DndContext` (`pointerWithin` only); the page owns the data, dialogs and `onMove`. `useDealBoard` makes one `GET /deals/board` query for every column and holds moves through `useBoardMoves`. While the board is mounted, `observeDealUndo` (the deal counterpart of `observeLeadUndo`) starts the reverse move at once when Undo is pressed. The archived view cannot drag. `deal-board.css` copies `lead-board.css` (`deal-board-column-scroll`). Keep the no-drop rule for Won.

### DealStagePath

Files: `client/src/components/deals/DealStagePath.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Container `min-w-0`; no surface. The steps are `StepPath` (`layout="scroll"`) |
| Primary text | Current step as `StepPath`; the lost reason `font-semibold` |
| Secondary text | Won's note "Set when the first payment is recorded" `text-xs` under the path (until Won is reached); lost note `whitespace-pre-wrap text-muted-foreground`; "Choose a stage to reopen this deal." `text-muted-foreground` |
| Spacing | Row `flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6`; "Mark as lost" / "Change reason" (`outline sm`) beside the path from `sm` up; the path scrolls sideways inside itself |
| Interactive states | Open stages and Won are `StepPath` buttons. Open stages are disabled while busy, without `actions.move`, or when current; Won is always disabled. "Mark as lost" or "Change reason" (`actions.edit`, not Won) opens `LoseDealDialog`; it is disabled without a Lost stage |
| Feedback | `aria-busy` on the wrapper; sr-only `role="status"` "Saving stage" or "Stage: <name>"; a lost deal shows `StageBadge` with its reason |
| Accent | Current step blue, from `StepPath`, only |

**Pattern notes:** The stage path on the deal page. Props: `deal`, `stages`, `busy`, `onChange(stage)`, `onLose()`. Open stages in order, Won last and disabled. Lost is never a step; it is set through the dialog. Awaiting Payment is an ordinary open step (plan 13 Q2). Do not add a Won control.

### DealValueFields

Files: `client/src/components/deals/DealValueFields.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; sits in the form |
| Primary text | Field labels "Value", "Currency", "Billing period" |
| Secondary text | Hint `text-xs text-muted-foreground`, linked with `aria-describedby` |
| Spacing | Grid `gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_minmax(0,9rem)]`; Value is `max-sm:col-span-2` |
| Interactive states | Value is an `Input` (`tabular-nums`, placeholder "12500"); Currency and Billing period are `Select`s, `w-full`; `disabled` passes through |
| Feedback | Field errors through `FieldError`; load failure "Currencies could not be loaded." with Retry (`variant="secondary"`) in `text-destructive`; a turned-off currency shows as "(turned off)" |
| Accent | None |

**Pattern notes:** Shared by the deal sheet and the convert dialog. Props: `idPrefix` (ids `<prefix>-amount`, `-currency`, `-billingInterval`), `value`, `errors` (`DealValueErrors`), `disabled`, `keepCurrency`, `onChange(patch)`, `className` (on the wrapper, which is `grid gap-3`, so a parent grid can place it) and `gridClassName` (replaces the three-column row; the convert dialog passes `grid-cols-2 sm:grid-cols-3`). `DealValueState` is `{ amount, currency, billingInterval }`, with the amount as typed decimal text. Currency is `""` until the active currencies load; then the default is filled in, so the caller keeps Save disabled until then. `keepCurrency` keeps a turned-off currency visible on an existing deal. Options come from `useListCurrencyOptionsQuery`, labels from `currencyLabel`. Do not convert `amount` to a number.

Feature 18 (2026-12-19): the field also takes `vatMode`. A `VatModeField` sits beside Value ("VAT added" by default, or "VAT included"), and a `VatSplitLine` shows the server's net, VAT and total under the row. Both are fed by `useVatPreview` in `deal` mode (`previewDealVat`, first line only). The client sends `amount`, `currency`, `billingInterval` and `vatMode`, and never a net, VAT or total. Deals show net and VAT through `DealOverview`, and the amount as typed with its VAT suffix elsewhere.

### DealContactSelect

Files: `client/src/components/deals/DealContactSelect.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` (`ComboboxInput`, `ComboboxContent`, `ComboboxList`); no surface of its own |
| Primary text | Contact name (`ComboboxItem`) |
| Secondary text | "Searching…" while fetching; "No contacts for this company." when there are none |
| Spacing | Options stacked as in the other pickers |
| Interactive states | Disabled until a company is chosen (`accountId` null); server search through `useListContactsQuery` filtered by `accountIds`; placeholder "Search contacts"; `invalid` and `describedBy` pass through |
| Feedback | `ComboboxEmpty` shows the text above |
| Accent | None |

**Pattern notes:** The single contact picker for a deal, limited to one company. Needs CONTACTS view; without it the caller does not draw it. It is the contact counterpart of `AccountSelect`. The deal sheet clears the contact when the company changes. Do not add client-side filtering.

### LoseDealDialog

Files: `client/src/components/deals/LoseDealDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog`; the close button is hidden while saving (`showCloseButton={!busy}`) |
| Primary text | Title "Mark <title> as lost" (`wrap-anywhere`) |
| Secondary text | "You can reopen it later by choosing another stage."; "Reason" marked `text-destructive` (`aria-hidden`); Note label `text-muted-foreground` |
| Spacing | `DialogHeader` and `DialogFooter`; form `grid gap-4` |
| Interactive states | Reason is a `Select` over the fixed `DEAL_LOST_REASONS` list; Note is a `Textarea` (max 500, required for "Other"); Cancel is `secondary`; both disabled while saving |
| Feedback | Field errors `FieldError role="alert"` with ids (`-reason-error`, `-note-error`); form error in `Alert variant="destructive"` inside `aria-live="polite"` |
| Accent | None |

**Pattern notes:** Reason and note for a move to Lost, and for "Change reason" on a lost deal. Uses `useMoveDealStage`. Cancelling leaves the card where it was (the drop is not applied). Labels come from `lib/deals.ts`. Do not add a reason outside the fixed list.

### AccountDealsTab

Files: `client/src/components/deals/AccountDealsTab.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the tab; shadcn `Table` |
| Primary text | Deal title `font-medium` |
| Secondary text | Empty state "No deals for this company yet."; "Archived" badge on archived deals |
| Spacing | Stack `flex flex-col gap-4`, as in `AccountContactsTab` |
| Interactive states | "Add deal" is inside `PermissionGate module="DEALS" action="create"` and hidden when the company is archived; row menu is `DealActionsMenu` without "Change stage"; Retry is `secondary` |
| Feedback | Loading: `Skeleton h-11` rows with `aria-busy` and `aria-label="Loading deals"`; error "Deals could not be loaded" with Retry; table `aria-label="Deals of <company>"` |
| Accent | None |

**Pattern notes:** The Deals tab on the company page, copied from `AccountContactsTab`. Mounted only while the tab is open. It queries `-createdAt` with `ListPagination`. Add opens `DealFormSheet` with the company preset; archive opens `ArchiveDealDialog`. The menu leaves out "Change stage", which lives on the Deals page and the deal page.

### CurrenciesManagement

Files: `client/src/components/settings/currencies/CurrenciesManagement.tsx`, `AddCurrencyDialog.tsx`, `TurnOffCurrencyDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inside the settings `ContentSurface`; the table has no frame of its own |
| Primary text | Currency code `font-medium`; name in the row |
| Secondary text | Intro `text-sm text-muted-foreground`; status line `role="status"`; "Default" badge is solid `bg-primary text-primary-foreground` (`h-6 border-0 px-3`) |
| Spacing | Stack `flex flex-col gap-4`; header `h-10 text-xs font-medium text-muted-foreground`; rows `h-12 border-border/60 hover:bg-muted/40` |
| Interactive states | Solid "Add currency" button (`max-md:h-9`) opens `AddCurrencyDialog` (a searchable `Combobox` over the available codes, matching code and name). Row menu `aria-label="Actions for <code>"`, `w-60`: Make default, and Turn off (disabled on the default, "Make another currency the default first") |
| Feedback | "Currencies could not be refreshed" alert with Retry, above the last rows; "Currencies could not be loaded" with Retry when there is no data; skeleton rows `h-11` with `aria-label="Loading currencies"`; Turn off is an `AlertDialog` "Turn off <code>?" with a destructive confirm |
| Accent | Default badge uses `bg-primary`; the destructive colour only on Turn off |

**Pattern notes:** Settings > Currencies, a dense list of active currencies with the default first. Codes come from the API (`CurrencySettings`) and names from `currencyName`, so no list is copied into the client. Make default changes new deals only. Turn off changes no deal; a turned-off currency is added back with Add currency. Both dialogs use `useExitableDialog`. The page is gated by `SETTINGS configure` as in plan 6.3.

### STAGE_DOT

Files: `client/src/components/pipelines/StageBadge.tsx` (export `STAGE_DOT`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Solid dot, `rounded-full`; the caller sets the size (`size-2 shrink-0`) |
| Primary text | None |
| Secondary text | None |
| Spacing | Set by the caller |
| Interactive states | None |
| Feedback | `aria-hidden` dot; the stage name is always shown beside it |
| Accent | `bg-stage-open` (blue), `bg-stage-won` (green), `bg-stage-lost` (red) |

**Pattern notes:** The stage colour as a dot, by stage type, with the same tokens as `StageBadge`. Used in the board column headers (`DealBoardColumn`), the stage menu (`DealStageMenu`) and the stage history (`DealStageHistory`). Do not add a colour per stage.

### StepPath

Files: `client/src/components/common/StepPath.tsx` (exports `StepPath`, type `PathStep`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Arrow shapes made with `clip-path` on an absolutely positioned inner span, `rounded-lg` on the ends; no surface around them. Only that span takes the pointer, so an arrow's point belongs to its own step; each arrow's point is `--p` (0.75rem) wide and the next step overlaps it by 3px |
| Primary text | Current step `font-semibold text-primary-foreground` on `bg-primary` |
| Secondary text | Passed steps `font-medium text-foreground` on `bg-foreground/15`; steps ahead `font-medium text-foreground/70` on `bg-foreground/5` (darker than muted, for contrast) |
| Spacing | Each step `h-11`, as wide as its text (`max-w-56` in `scroll`); arrow point `--p: 0.75rem`; `grid` is two columns on phones and one row from `sm`; `scroll` is `flex w-max` inside an `overflow-x-auto` wrapper |
| Interactive states | Each step is a `button` with `disabled` from the step; `aria-current="step"` on the current one; hover tint only when enabled; focus ring `focus-visible:ring-[3px] focus-visible:ring-ring` |
| Feedback | Icon and label on every step except steps ahead, which have no icon. A passed step shows a check and an sr-only "(completed)"; `note` adds sr-only text; `title` is the full label |
| Accent | `bg-primary` on the current step only |

**Pattern notes:** Used by the lead status path (`LeadStatusPath`, `layout="grid"`, four steps) and the deal stage path (`DealStagePath`, `layout="scroll"`, any number of steps, which scroll sideways inside the path). Pass `steps` (`PathStep[]`: `key`, `label`, `state` of `passed`, `current` or `ahead`, `icon`, `disabled`, `onClick`, optional `note`) and `ariaLabel`. Only the current step is blue; do not colour the others. Keep the icon and label on every step, because colour is never the only signal. Steps ahead use `text-foreground/70` for contrast, not `text-muted-foreground`.

### DatePicker

Files: `client/src/components/common/DatePicker.tsx` (exports `DatePicker`, `parseDay`, `formatDayValue`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Desktop trigger is a `button` styled like shadcn `Input` (`h-10 rounded-4xl border-input bg-input/30`, 2026-12-22) with a calendar icon; popover content is shadcn `PopoverContent` `w-auto gap-0 p-0` |
| Primary text | Chosen date as "d MMM yyyy"; placeholder "Choose a date" in `text-muted-foreground` |
| Secondary text | Caption buttons; "Today" and "Clear" (`ghost sm`); Clear is hidden when `required` |
| Spacing | Calendar weeks start on Monday (`weekStartsOn={1}`); month and year grids `grid w-62 grid-cols-3 gap-2 p-3`; footer `p-3 pt-0` |
| Interactive states | Desktop: calendar day view, a month view and a year view (12 years a page) through the caption; previous and next step by month, month or 12 years; `min` and `max` disable days, months and years; arrow keys move between months and years. Below `md` (`useIsMobile`): the browser's own `input type="date"` with the same value, `min` and `max` |
| Feedback | `data-invalid` on the desktop trigger and `aria-invalid` on the native input; desktop trigger `aria-label` is "<label>, <date>" when `label` is set; `onBlur` fires after a day is chosen and when the popover closes; the native input reports blur too |
| Accent | None (the calendar is the shadcn `Calendar`, react-day-picker v10) |

**Pattern notes:** The date field for the deal form and the convert dialog. `value` and `onChange` are "YYYY-MM-DD" or "" (never a `Date` or an ISO string). Convert with `parseDay` and `formatDayValue`; never `new Date("YYYY-MM-DD")`, which is UTC and shifts the day. Pass `label` so the desktop button's name includes the date. `ref` goes to the focusable element, so react-hook-form can focus it on error. "Today" is the firm's day from `useCompanyToday`, not the browser's. The file has no `dark:` classes: invalid and focus states come from the shared tokens. Dependencies: `react-day-picker`, `date-fns`. The shadcn `calendar` and `popover` are in `components/ui`; do not edit them.

### useCompanyToday

Files: `client/src/hooks/useCompanyToday.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | Returns "YYYY-MM-DD" for today in the company's time zone (`useGetMeQuery`, `company.timezone`; `Asia/Dubai` until the user loads) |
| Accent | n/a |

**Pattern notes:** Use it for every "today" the firm sees: the `DatePicker` today and Today button, the deal board and list, the deal page and the company's Deals tab (Overdue). Never `new Date()` for the firm's today, because the browser's day can differ from the firm's. `isOverdue(day, stageType, archived, today)` in `lib/deals.ts` takes this value as its last argument. Keep the day as a string; compare "YYYY-MM-DD" strings, never `Date` objects.

### ScrollDialogContent

Files: `client/src/components/common/ScrollDialogContent.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Card `rounded-4xl bg-popover text-popover-foreground ring-1 ring-foreground/5`, `gap-6 p-6`, `sm:max-w-md` by default (override with `className`) |
| Primary text | Inherits `text-sm text-popover-foreground` |
| Secondary text | Inherits |
| Spacing | Viewport `fixed inset-0 overflow-y-auto overscroll-contain`; wrapper `min-h-full p-4 sm:p-6` centres the card when it fits and starts at the top when it does not |
| Interactive states | Close button `ghost icon-sm` at `top-4 end-4`, shown unless `showCloseButton={false}` (hide it while a save runs); pressing outside the card closes it |
| Feedback | The whole page behind the dialog scrolls, not a bar inside the card |
| Accent | None |

**Pattern notes:** The `DialogContent` for long forms (Base UI's outside-scroll dialog). Same props and look as `DialogContent`; compose it with `Dialog`, `DialogHeader`, `DialogFooter` and the rest. Used by `ConvertLeadDialog` and `UndoConversionDialog`. Do not put a scroll area inside it.

### ActivityTimeline

Files: `client/src/components/activities/ActivityTimeline.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; no frame of its own, the page scrolls and the caller supplies the surface |
| Primary text | Entry heading `text-sm` with the author and subject in `font-medium` (`ActivityEntry`); change rows as `HistoryEntry` |
| Secondary text | Day headings (`section aria-label` is the day); "Nothing here yet." `text-sm text-muted-foreground` |
| Spacing | One `section` per day; rows from `TimelineRow` |
| Interactive states | "Show older" button under the list; the next page also loads as the end comes near. Entry menus come from `ActivityEntry`, drawn from the server's `actions` |
| Feedback | Loading skeleton with `aria-busy` and `aria-label="Loading activity"`; a first-load failure shows "Could not load activity." with Retry; a later failure shows "Could not load more activity." with Retry and keeps the rows |
| Accent | Marker icon by activity type (`ACTIVITY_ICON`); change rows use their own marker icon |

**Pattern notes:** The one timeline for any record (`GET /<entity>/:id/timeline` through `useGetTimelineInfiniteQuery`, cursor paging). Props: `entity`, `id`, `show` (`ALL` by default, or `ACTIVITIES`), `onEdit` and `onDelete` (`ActivityHandlers`). Times and days use the company's time zone (`useCompanyTimeZone`). Repeats across pages are dropped by `kind` and `id`. Used by `RecordActivity`. Do not put a second timeline on a page.

### ActivityEntry and ActivityCompactEntry

Files: `client/src/components/activities/ActivityEntry.tsx` (exports `ActivityEntry`, `ActivityCompactEntry`, type `ActivityHandlers`); helpers in `client/src/lib/activities.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a timeline row (`ActivityEntry`) or a `li` in the Overview list (`ActivityCompactEntry`) |
| Primary text | "<author> logged a call: <subject>" with the author and subject in `font-medium`; body `text-sm leading-relaxed whitespace-pre-wrap` |
| Secondary text | "on the deal <name>" as a link when logged on another record; "edited" with the full date in `title`; the compact row shows relative time `text-xs text-muted-foreground` |
| Spacing | Timeline rows through `TimelineRow`; compact row `py-3`, body indented `ps-6` |
| Interactive states | Menu trigger `Button variant="ghost" size="icon-sm"` with `aria-label="Actions for <noun> by <author>"`; Edit and Delete only when the server allows them (no menu when neither) |
| Feedback | The trigger is passed back to `onEdit` and `onDelete`, so focus can return to it after the dialog |
| Accent | Icon by type (`ACTIVITY_ICON`) |

**Pattern notes:** Wording comes from `ACTIVITY_VERB` and `ACTIVITY_NOUN` in `lib/activities.ts` ("logged a meeting: VAT review"). The origin shows only when the entry was logged on another record (a contact's call on the company page). Do not show the `actions` flags as text. Known nit left open after the review: two components in one file (`ActivityEntry` and `ActivityCompactEntry`); split them when the file is next touched.

### ActivityComposer

Files: `client/src/components/activities/ActivityComposer.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Textarea in the caller's panel; no own frame |
| Primary text | Note field, `aria-label="Write a note"` |
| Secondary text | Status text while the note saves |
| Spacing | Stack; the log buttons sit in a row under the note |
| Interactive states | "Add note" is the default (primary) button, "Saving…" while busy; "Log call", "Log meeting" and "Log email" are outline buttons with `aria-label` "Log call" and so on; Ctrl or Cmd plus Enter adds the note; the attach-files button shows when the record's file drop area gives the picker and the person may add files (`useFilePicker`) |
| Feedback | The draft stays when saving fails |
| Accent | Primary button only |

**Pattern notes:** Props: `entity`, `recordId`, `noteRef?`, `onLog(type)`. A note is saved at once (`ActivityType` `NOTE`). A call, meeting or email goes to `onLog`, which opens `ActivityDialog`. Used by `RecordNotes` only: the Activity tab has no composer, so each record has one note box.

### ActivityDialog

Files: `client/src/components/activities/ActivityDialog.tsx` (exports `ActivityDialog`, type `ActivityDialogValue`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog`; close is refused while saving |
| Primary text | "Log a call", "Log a meeting", "Log an email", or "Edit call" and so on |
| Secondary text | The record as a read-only field labelled Lead, Company, Contact or Deal; field labels "What was discussed?" (call, meeting), "What was it about?" (email) and "Note" (note); Subject shown for meetings and emails only |
| Spacing | One column; Date and Time side by side |
| Interactive states | Date is `DatePicker` (required, no later than today in the company's time zone); Time is `Input type="time"`; Subject is optional; "Save call", "Save meeting" or "Save email" (default button), "Saving…" while busy |
| Feedback | Field errors beside the field with `role="alert"`; "Choose a time that has already passed" when the time is more than a minute ahead; a success toast "<Call> saved" |
| Accent | Primary save button |

**Pattern notes:** Props: `open`, `session`, `value` (`ActivityDialogValue`: entity, record id and name, type, and the activity when editing), `onClose`, `onExited`. Stays mounted and is driven by `open` through `useActivityDialogs`; keep `value` set until `onExited`. Date and time start at now in the company's zone, or at the saved time when editing. Editing sends only the changed fields, and date and time together. Editing a note shows only the record and the text. Use it for an older call, which may land further down the list.

### DeleteActivityDialog

Files: `client/src/components/activities/DeleteActivityDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` |
| Primary text | "Delete this call?" (or "note", "meeting", "email") |
| Secondary text | "It will be permanently deleted." |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel, and a destructive confirm |
| Feedback | Success toast "<Noun> deleted"; the body is keyed by `session`, so an old error never shows |
| Accent | Destructive confirm only |

**Pattern notes:** Props: `open`, `session`, `activity`, `onClose`, `onDeleted`, `onExited`. Deleting is permanent (no archive). `onDeleted` moves focus because the entry's menu goes with it. The server allows it for the author, or for someone with Delete on the record's module. Used through `useActivityDialogs`.

### useActivityDialogs (with fallbackRef)

Files: `client/src/components/activities/useActivityDialogs.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual; renders `dialogs` for the caller to place) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | When a dialog closes, focus returns to the entry's menu button, or to `fallbackRef` when that button has gone (for example after a delete) |
| Accent | n/a |

**Pattern notes:** `useActivityDialogs({ entity, id, name })` returns `log(type)`, `edit(activity, trigger)`, `remove(activity, trigger)`, `dialogs` (render it once) and `fallbackRef`. Put `fallbackRef` on an element with `tabIndex={-1}`: the Notes heading in `RecordNotes`, or the section in `RecordActivity`. An entry logged on another record is edited against that record. Both dialogs close when the page is hidden or unmounted. Used by `RecordNotes` and `RecordActivity`.

### RecordNotes

Files: `client/src/components/activities/RecordNotes.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` with `min-w-0`, its own panel in the right column |
| Primary text | "Notes and calls" `text-lg font-semibold tracking-tight` as an `h2` (`tabIndex={-1}`) |
| Secondary text | "Nothing here yet." `text-sm text-muted-foreground`; list rows are `ActivityCompactEntry` |
| Spacing | Composer `mt-3`; dense list rows |
| Interactive states | `ActivityComposer` when `canAdd`; "Show older" pages the activities; each entry has its menu |
| Feedback | Error alert "Could not load notes and calls." with Retry; a later page's failure reads "Could not load more." and keeps the rows |
| Accent | None |

**Pattern notes:** The Overview panel on each record (feature 14). Props: `entity`, `recordId`, `recordName`, `canAdd`, `noteRef?`. Reads activities only (`show: "ACTIVITIES"`), with `refetchOnMountOrArgChange`. Changes stay on the Activity tab. Callers pass `canAdd` from the record's rule: `ACTIVITIES` create and `actions.edit` on a company, contact or deal; `showNote` on a lead. Keep one `RecordNotes` per page.

### RecordActivity

Files: `client/src/components/activities/RecordActivity.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; sits in the tab's `TabsContent` (`min-w-0`) |
| Primary text | The timeline (inherited) |
| Secondary text | None |
| Spacing | `grid min-w-0 gap-6` |
| Interactive states | None of its own; entries come from `ActivityTimeline` |
| Feedback | `section aria-label="Activity"` with `tabIndex={-1}` as the focus fallback |
| Accent | None |

**Pattern notes:** The Activity tab of every record (feature 14): the timeline only, with no composer, so the composer is never on the tab. Props: `entity`, `id`, `recordName`. On every record it blocks a dropped file from making the browser open it (`dragover` and `drop` on `window`).

### HistoryEntry

Files: `client/src/components/common/HistoryEntry.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a `TimelineRow` |
| Primary text | "<who> <verb>" from the change action |
| Secondary text | Detail in `text-xs`; changed values shown on expand |
| Spacing | Inside `TimelineRow` |
| Interactive states | Expands and collapses the changed values |
| Feedback | "System" when no actor is recorded |
| Accent | Marker passed in by `ActivityTimeline` |

**Pattern notes:** Props: `row` (`HistoryItem`), `entity`, `clock`, `marker`. One change row in the timeline. Edits and deletes of activities read "edited a call", "deleted a note" and so on, from `activityType` (`ACTIVITY_EDITED` and `ACTIVITY_DELETED`); stored `lead.note_*` rows show as notes. `CONVERSION_UNDONE` reads "undid the conversion and deleted the company, contact and deal" from `deletedKinds` (kinds only, never names), or "undid the conversion" when nothing was deleted. Names resolve within the reader's scope. A deal's stage history stays in `DealStageHistory`.

### TimelineRow

Files: `client/src/components/activities/TimelineRow.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a `li` |
| Primary text | The `title` node |
| Secondary text | Clock time as a `time` element, shown from `sm`; below `sm` the clock sits beside the title |
| Spacing | `grid-cols-[2rem_minmax(0,1fr)]`, from `sm` `[4.5rem_2rem_minmax(0,1fr)]`; `gap-x-2.5 py-3`, `sm:gap-x-3` |
| Interactive states | None; the `actions` slot holds a menu |
| Feedback | None |
| Accent | Round marker (the caller's icon) |

**Pattern notes:** The row shape of every timeline. Props: `at` (ISO), `clock` (text), `marker`, `title`, `actions?`, `children?`. Used by `ActivityEntry` and `HistoryEntry`. Do not change the column sizes without checking the phone layout.

### DealLead

Files: `client/src/components/deals/DealLead.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` (its own panel in the deal's Overview column) |
| Primary text | The lead's name |
| Secondary text | Labelled details: phone, assigned to, added on and converted on (dates in the company's time zone) |
| Spacing | Details in a grid |
| Interactive states | "Open lead" button to `/leads/<id>` |
| Feedback | shadcn `Skeleton` while loading; shadcn `Alert` on failure |
| Accent | None |

**Pattern notes:** Props: `dealId`. The lead the deal came from (plan 14, developer change). Shown only to readers with `LEADS` view (`DealOverview` checks it). Nothing shows for a deal added by hand, or for a lead the reader cannot see. The lead is found through `useListLeadConversionsQuery({ entity: "DEALS", id })`, which returns at most one lead.

### useCompanyTimeZone

Files: `client/src/hooks/useCompanyTimeZone.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | Returns `company.timezone` from `useGetMeQuery`, or `DEFAULT_TIME_ZONE` ("Asia/Dubai") until the user loads |
| Accent | n/a |

**Pattern notes:** The firm's IANA time zone for every clock time and activity day. Use it with `dateFormatters` and `companyParts`. Never use the browser's zone for firm times. Its day counterpart is `useCompanyToday`.

### lib/company-time

Files: `client/src/lib/company-time.ts`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | n/a |
| Feedback | n/a |
| Accent | n/a |

**Pattern notes:** Exports `DEFAULT_TIME_ZONE` ("Asia/Dubai"), `dateFormatters(timeZone)` (`{ day, clock }` formatters) and `companyParts(at, timeZone)` (`{ date: "YYYY-MM-DD", time: "HH:mm" }`). The dialog and the API use these values. The server turns the date and time into the stored instant; the browser never does that conversion itself.

### ChoiceButtons

Files: `client/src/components/common/ChoiceButtons.tsx` (exports `ChoiceButtons`, `Choice`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button variant="outline"`; the chosen one adds `border-foreground/50 bg-muted font-semibold` |
| Primary text | Button label (inherited) |
| Secondary text | None |
| Spacing | Group `flex flex-wrap gap-1.5`; `size` `sm` (default) or `xs`; icon `data-icon="inline-start"` |
| Interactive states | `role="group"` with `aria-label`; each button has `aria-pressed`; `disabled` passes through; `firstFieldMarker` sets `data-first-field` on the chosen button (or the first one when none is chosen) |
| Feedback | The chosen button has a heavier border, a muted fill and bold text, so it is not told by colour alone |
| Accent | None |

**Pattern notes:** A short row of buttons where exactly one is chosen: a type, a quick date, a view. Takes `options` of `{ value, label, icon? }`. Use it for a few visible choices; use a select for longer lists. Used by `FinishFollowUpDialog` for the quick dates of the next follow-up.

### PersonSelect

Files: `client/src/components/common/PersonSelect.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` from `components/ui/combobox`; no surface of its own |
| Primary text | Person name (`ComboboxItem`), truncated |
| Secondary text | Role name and " · Invited", `text-xs text-muted-foreground`; empty text "Searching…", "People could not be loaded.", "No one found." or the caller's `emptyText` |
| Spacing | Option stacked in `flex min-w-0 flex-col` |
| Interactive states | `ComboboxInput` with placeholder "Search people" and `showClear` when a value is set; `disabled`, `invalid` (`aria-invalid`) and `describedBy` pass through |
| Feedback | The empty text says why nothing shows; typed text goes to `onSearchChange` |
| Accent | None |

**Pattern notes:** The single-person picker with server search (`filter={null}`). The caller debounces the text, asks the server and passes the answer as `items`. Built on by `OwnerSelect` and `FollowUpAssigneeSelect`. Filters use `OwnerFilterSelect` instead. Do not add client-side filtering. From 28d each option row shows the picture (`UserAvatar` at `sm`, `PersonChip` style) before the name; the closed field shows the name only.

### FollowUpDateBadge

Files: `client/src/components/follow-ups/FollowUpDateBadge.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Overdue, Today, Done and Cancelled: shadcn `Badge` with `border-0` and `bg-due-overdue`, `bg-due-today`, `bg-due-done` or `bg-due-cancelled`. Later dates: `Badge variant="secondary"` |
| Primary text | Solid badges `text-due-foreground` (white in both themes); text from `describeDue` in `lib/follow-ups` |
| Secondary text | Later dates in the standard `secondary` badge text ("Tomorrow", "18 Dec", "18 Dec, 2:30 PM") |
| Spacing | `h-6 px-2.5`; solid badges add `gap-1.5` for the icon |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: `Alert02Icon` (Overdue), `Clock01Icon` (Today), `CheckmarkCircle02Icon` (Done), `CancelCircleIcon` (Cancelled); icons `aria-hidden` |
| Accent | `--due-*` tokens in `globals.css`: `due-overdue` = `lead-unqualified`, `due-today` = `lead-atc`, `due-done` = `lead-converted`, `due-cancelled` = `lead-junk`, plus `due-foreground`. Used only through this badge. Note: the `due-*` tokens are badge backgrounds, not text colours; late or overdue figures in text use `text-destructive` (`LATE_TEXT_CLASS` in `lib/dashboard.ts`) |

**Pattern notes:** Use it wherever a follow-up's due date shows. Dates and "today" use the company time zone (`useCompanyTimeZone`, `useCompanyToday`). Pass `allDay` so a timed follow-up shows its time. Do not colour a date anywhere else.

### RecordFollowUps (follow-ups card)

Files: `client/src/components/follow-ups/RecordFollowUps.tsx` (uses `FollowUpRow`, `useFollowUpDialogs`, `useRecordFollowUps`, `useStartFollowUpPlan`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` (`min-w-0`); the plan and the other follow-ups are split by `border-t border-border/60` |
| Primary text | Heading `h2` `text-lg font-semibold tracking-tight` "Next follow-ups" with `tabIndex={-1}`, so focus can fall back to it |
| Secondary text | "Step N of M" `text-xs text-muted-foreground`; "Nothing planned." `text-sm text-muted-foreground`; "Show finished" / "Hide finished" |
| Spacing | Header `flex items-center justify-between gap-2`; lists `divide-y divide-border/60`; "Show more" and "Show finished" are ghost `sm` |
| Interactive states | "Add" is `outline sm` with an icon and `aria-label="Add follow-up"`, shown with the record's edit right and `TASKS` create. The plan menu (`ghost icon-sm`, "Follow-up plan options") holds **Stop plan** (destructive). "Show finished" has `aria-expanded`. "Show more" loads `RECORD_FOLLOW_UPS_PAGE` more |
| Feedback | Loading `Skeleton` labelled "Loading follow-ups"; error `Alert variant="destructive"` "Follow-ups could not be loaded" with Retry; after the last plan step without an answer, "No answer after N follow-ups." with **Mark as unqualified** (`outline sm`) |
| Accent | None; the ticks come from `FollowUpRow` |

**Pattern notes:** The card at the top of the right column on the four record Overviews, above "Notes and calls". On a lead the automatic plan comes first, in order, and only the current step can be ticked; then the follow-ups people added. The card only reads. Every change goes through `useFollowUpDialogs`, which also renders the dialogs (`handlers.dialogs`). `canEdit` is the record's own edit right. The empty state offers **Start follow-up plan** only when the plan allows it. Do not add a second follow-up list to a record.

### FinishFollowUpDialog

Files: `client/src/components/follow-ups/FinishFollowUpDialog.tsx`
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` inside `ScrollDialogContent`; the close button is hidden while saving |
| Primary text | Title from `finishHeading` ("Finish call" and so on); description: record name and the step's title, `wrap-anywhere` |
| Secondary text | "What happened?" label with "(optional)" `text-muted-foreground`; "Next:" `text-muted-foreground` |
| Spacing | Form `grid gap-4`; footer is `DialogFooter` |
| Interactive states | Textarea when `actions.log`. For a next step already in the plan, a "Change" ghost `sm` button opens its fields; otherwise `ChoiceButtons` (None, Tomorrow, In 3 days, In a week, Pick a date) when `actions.planNext`. Footer with `actions.outcome`: outline **No answer** and solid **Reached them** (save at once). Otherwise outline **Cancel** and solid **Mark as done** |
| Feedback | `aria-live="polite"` wrapper with a destructive `Alert` for server errors; field errors through `FollowUpFields`; success toast "Call logged. Next one Fri 18 Dec." (the wording follows the type, "Follow-up done" when nothing is logged); a second click while saving does nothing |
| Accent | Solid primary buttons (`data-finish-primary`) |

**Pattern notes:** Opened by the tick of a follow-up. Keep `item` set until `onExited`. The form is keyed by `session`, so each opening starts fresh. Initial focus goes to the first field, or to the primary button. For a call or message on a lead, the two outcome buttons are the usual exit; other types use **Mark as done**.

### Settings row (SettingRow)

Files: `client/src/components/common/SettingRow.tsx` (exports `SettingRow`; moved from `components/settings/follow-ups/FollowUpPlanForm.tsx` on 2026-12-18)
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; the rows sit in a `divide-y` list, and the form footer has `border-t pt-6` |
| Primary text | Setting name `h3 text-sm font-medium` |
| Secondary text | Hint `text-sm text-muted-foreground`, linked with `aria-describedby` |
| Spacing | Row `grid gap-x-12 gap-y-4 py-6 first:pt-0 md:grid-cols-[18rem_minmax(0,1fr)]`, stacked below `md`; controls `min-w-0` on the right |
| Interactive states | Set by the controls (`Switch`, `Checkbox`, `Input`, `Button`); the row is a `role="group"` labelled by its name |
| Feedback | Step errors sit under their step with `role="alert"`; a 409 offers Reload |
| Accent | None |

**Pattern notes:** One setting per row: its name and hint on the left, its controls on the right, stacked on a phone. Props: `id` (names the group and its hint, so it must be unique on the page), `title`, `hint` and `children`. Used by Settings > Follow-ups and Settings > Reminders. Put several in a `divide-y` parent. Use it for a new settings page rather than making a new layout. The footer keeps Save at the bottom right, disabled until something changed.

### Switch (shadcn, installed)

Files: `client/src/components/ui/switch.tsx` (added with the shadcn CLI; not edited)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Switch` defaults |
| Primary text | None |
| Secondary text | None |
| Spacing | shadcn default |
| Interactive states | `aria-labelledby` points at the setting's name in `SettingRow`; `disabled` while saving |
| Feedback | On and off shown by the track; the setting's hint says what each state does |
| Accent | shadcn default (primary when on) |

**Pattern notes:** The on and off control for a setting. First used for "Start follow-ups automatically" in `FollowUpPlanForm`. Always give it a visible name. Do not edit `components/ui`.

### Show view select in a filter panel

Files: `client/src/components/follow-ups/FollowUpFilters.tsx` (`FollowUpFilterPanel`, `FollowUpFilterChips`, `chooseFollowUpView`)
Last updated: 2026-12-17

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inside `FilterPanel`; trigger is `FilterSelect` (outline) |
| Primary text | Selected view: "Due", "Upcoming" or "Done" |
| Secondary text | Field label "Show" `text-xs text-muted-foreground` |
| Spacing | First field of the panel grid |
| Interactive states | Single choice, applied at once. Not the default (Due): the trigger takes the `emphasized` look, and the URL key `view` is dropped for Due |
| Feedback | A chip "Show: Upcoming" (or "Show: Done") in `ActiveFilterChips` when not Due; removing it returns to Due. A change of view clears the sort |
| Accent | None |

**Pattern notes:** When a list has views (which rows are shown), the view is a "Show" select, the first field of the filter panel. It is not a button row above the search (developer decision, 2026-12-17). Use `FilterSelect` with `defaultValue`, and a chip for any non-default value. Changing the view resets the sort.

### NotificationBell

Files: `client/src/components/notifications/NotificationBell.tsx` (mounted in `client/src/components/layout/AppHeader.tsx`)
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Trigger shadcn `Button variant="ghost" size="icon"` with `relative`; popover `PopoverContent` `align="end"` with `w-[calc(100vw-2rem)] gap-0 p-0 sm:w-96` |
| Primary text | Popover heading "Notifications" as `h2 text-sm font-semibold` |
| Secondary text | None |
| Spacing | Popover header `flex items-center justify-between gap-2 px-4 py-2`; the list sits under `border-t border-border/60` |
| Interactive states | Trigger `aria-label` is "Notifications" or "Notifications, N unread"; "Mark all as read" is `ghost sm`, disabled at 0 unread or while saving |
| Feedback | Count `Badge` on the corner (`absolute -end-0.5 -top-0.5 h-4 min-w-4 px-1 text-[0.625rem] tabular-nums`, `aria-hidden`), "9+" above 9. The count arrives live over Socket.IO (feature 28c, via `LiveNotifications`); as a fallback it is polled every 5 min while the socket is connected and every 60 s while not (`skipPollingIfUnfocused`), and refetched on focus. A sonner toast with an "Open" action when a new one arrives while the popover is closed; nothing on the first answer, so a reload replays nothing |
| Accent | Solid `Badge` (primary) on the count |

**Pattern notes:** The header bell, mounted once in `AppHeader`. The count comes from `useGetUnreadNotificationsQuery`; the list is `NotificationList`. Opening one notification marks it read and follows its link. Do not add a second bell or a second count.

### NotificationList

Files: `client/src/components/notifications/NotificationList.tsx`
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; the list is `max-h-[70svh] divide-y divide-border/60 overflow-y-auto` |
| Primary text | Rows inherit from `NotificationRow` |
| Secondary text | Empty "No notifications yet." `text-sm text-muted-foreground`; error "Notifications could not be loaded" (`role="alert"`) in the same style |
| Spacing | Error and empty rows `px-4`; loading `grid gap-2 p-4`; "Show more" row `flex justify-center p-2` |
| Interactive states | "Show more" is `ghost sm`, disabled while fetching; the error has a `secondary sm` Retry |
| Feedback | Three `Skeleton h-12` rows while loading, with `aria-busy` and `aria-label="Loading notifications"` |
| Accent | None |

**Pattern notes:** The notifications inside the bell's popover, newest first, 20 per page. Each page is its own query; Show more adds one. A page that already has data stays on screen if a later refresh fails. Used only by `NotificationBell`.

### NotificationRow

Files: `client/src/components/notifications/NotificationRow.tsx`
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; the whole row is a `button` with `flex w-full items-start gap-3 px-4 py-3 text-start`, hover and focus `bg-muted` |
| Primary text | Title `text-sm`; an unread title is `font-medium` |
| Secondary text | Body `line-clamp-2 text-sm text-muted-foreground`; time `text-xs text-muted-foreground` (a `time` element with the full date in `title`) |
| Spacing | Dot column `mt-1.5 flex size-2 shrink-0`; text `grid min-w-0 flex-1 gap-0.5` |
| Interactive states | Focus ring `ring-2 ring-ring/50 ring-inset`; a click calls `onOpen` |
| Feedback | Unread: a `bg-primary` dot (`aria-hidden`) and sr-only "Unread". The time is `formatNotificationTime` |
| Accent | Unread dot `bg-primary` |

**Pattern notes:** One notification. The title and body are the words it was sent with. The row does not check access; the page the link opens checks it again (plan 17, section 5.5).

### ReminderRuleRow

Files: `client/src/components/settings/reminders/ReminderRuleRow.tsx`
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a `li` (`flex items-center gap-3 py-3 first:pt-0`) in the list inside `SettingRow` (`divide-y divide-border/60`) |
| Primary text | The rule line `text-sm font-medium` from `describeRule`; an inactive rule uses `text-muted-foreground` |
| Secondary text | The audience line `text-sm text-muted-foreground` from `describeAudience` |
| Spacing | Text `grid min-w-0 flex-1 gap-0.5` |
| Interactive states | `Switch` labelled "Reminder on: <rule line>", disabled without `actions.edit` or while busy. Menu `Button variant="ghost" size="icon-sm"` labelled "Actions for <rule line>", `DropdownMenuContent align="end" className="w-40"`: **Edit**, then after a separator **Delete** (`variant="destructive"`). The menu renders only when edit or delete is allowed |
| Feedback | None in the row; the parent reports a failed switch (a 409 shows a toast with Reload) |
| Accent | Switch on primary (shadcn default) |

**Pattern notes:** One reminder in Settings > Reminders. Its wording comes from `lib/reminders.ts`, so do not word it here. Without configure, the parent passes no actions: the switch is disabled and there is no menu. Keep the `aria-label`s, which include the rule line.

### ReminderRuleDialog

Files: `client/src/components/settings/reminders/ReminderRuleDialog.tsx`
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent` (shared dialog content); fields in a `grid gap-5` form |
| Primary text | `DialogTitle` "Add reminder" or "Edit reminder" |
| Secondary text | `DialogDescription` "Follow-ups". Hints `text-sm text-muted-foreground`: "Only for follow-ups with a time.", "Sent to their login email.", "Everything due at this time goes in one message." |
| Spacing | "Day" and "At" in `grid grid-cols-2 items-start gap-4`; "When", "Send to" and "How" are `FieldSet`s with a `FieldLegend variant="label"`; checkboxes in `flex flex-wrap gap-x-8 gap-y-3`; footer `DialogFooter` |
| Interactive states | "When" is `ChoiceButtons`; day and minutes are `OptionSelect`; time is `Input type="time"`; "Send to" and "How" are `Checkbox`es, at least one of each; "One message per person" is a `Switch`, on a set day only. Cancel is `outline`; Save is solid, disabled while saving and, when editing, until something changed |
| Feedback | Field errors are `text-sm text-destructive` with `role="alert"`, linked by `aria-invalid` and `aria-describedby`. Server field errors go to their field. Other errors show in an `Alert variant="destructive"` inside `aria-live="polite"`; a 409 offers Reload; a 404 closes with the toast "This reminder no longer exists." |
| Accent | Solid Save button |

**Pattern notes:** Adds or edits one follow-up reminder. It stays mounted and is driven by `open`, with the form keyed by `session` (`useExitableDialog`). An edit sends only the changed fields plus `version`; changing "When" sends all the fields of the new kind. "Before its time" is never grouped. A rule from the server with a day or minutes not in the lists shows that value as an extra option. The subject is fixed to `FOLLOW_UP_DUE` for now.

### DeleteReminderRuleDialog

Files: `client/src/components/settings/reminders/DeleteReminderRuleDialog.tsx`
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` default |
| Primary text | `AlertDialogTitle` "Delete this reminder?" |
| Secondary text | Description: the rule line, then "Reminders not sent yet are cancelled. Ones already sent stay." |
| Spacing | `AlertDialogHeader` and `AlertDialogFooter` defaults |
| Interactive states | Cancel (`AlertDialogCancel`) is disabled while deleting. Delete is `variant="destructive"`, reads "Deleting…" while saving. Closing is blocked while saving |
| Feedback | Error in an `aria-live="polite"` region as a destructive `Alert`, keyed by `session` so an old error never shows. A 409 offers Reload; a 404 closes with the toast "This reminder no longer exists." |
| Accent | Destructive confirm button only |

**Pattern notes:** Confirms the delete of a snapshot rule taken when the dialog opened; keep `rule` set until `onExited`. Follows the "Irreversible-action dialogs" pattern in this file (`DeleteTagDialog`).

### RemindersManagement

Files: `client/src/components/settings/reminders/RemindersManagement.tsx` (used by `client/src/app/(protected)/settings/reminders/page.tsx`, inside `PermissionGate module="REMINDERS" action="view"` with `AccessDenied` as the fallback)
Last updated: 2026-12-18

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the component; the page puts it in one `ContentSurface`. Rows are separated by `divide-y` |
| Primary text | Setting title from `SettingRow` (`h3 text-sm font-medium`): "Follow-ups" |
| Secondary text | Hint from `SettingRow`. Empty: "No reminders. Nobody is reminded about follow-ups." (`text-sm text-muted-foreground`). Read-only note: "You can see these reminders. Ask an admin to change them." Footnote under the list in `text-sm text-muted-foreground` |
| Spacing | Wrapper `flex max-w-4xl flex-col gap-4`; rule list `mb-3 divide-y divide-border/60` |
| Interactive states | "Add reminder" is `outline sm` with the Add icon, shown only with configure. Each row's switch and menu come from `ReminderRuleRow` |
| Feedback | Loading: three `Skeleton h-11` rows with `aria-busy` and `aria-label="Loading reminders"`. Error with no data: destructive `Alert` "Reminders could not be loaded" with Retry. Error after data: "Reminders could not be refreshed" with Retry. A 409 on a switch shows the toast "This reminder was just changed" with a Reload action |
| Accent | None |

**Pattern notes:** The body of Settings > Reminders. One `SettingRow` per subject (`REMINDER_SUBJECTS`; today only follow-ups). The list is read once and filtered for each row. Dialogs stay mounted with `useExitableDialog` and are closed when the component unmounts or is hidden. Permission comes from `usePermission("REMINDERS", "configure")`; the server enforces it.

### lib/reminders.ts (describeRule)

Files: `client/src/lib/reminders.ts` (exports `describeRule`, `describeAudience`, `describeOffset`, `formatSendTime`, `formatMinutes`, `DAY_OPTIONS`, `MINUTE_OPTIONS`, the label maps and `REMINDER_SUBJECTS`)
Last updated: 2026-12-18

A helper, not a visual pattern.

**Pattern notes:** `describeRule` gives the rule line: "On the day at 8:30 AM", "1 day after, at 8:30 AM", "15 minutes before its time". `describeAudience` gives the muted line, for example "In the app and by email · to the assigned person · one message per person". `formatSendTime` turns "08:30" into "8:30 AM". `MINUTES_BEFORE_VALUES` mirrors the server's `REMINDER_MINUTES_BEFORE`, so change it there too. Change the wording here, not in the components.

### ServiceTable

Files: `client/src/components/catalog/ServiceTable.tsx` (renders the shared `CatalogTable` in `client/src/components/catalog/CatalogTable.tsx`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | From `CatalogTable`: full width, no frame, no radius; shadcn `Table` with `aria-label` "Services" or "Archived services"; rows `h-11 border-border/60 hover:bg-muted/40`; a dragged row adds `relative z-10 bg-muted shadow-md` |
| Primary text | Name `block max-w-72 truncate font-medium`, with a `title`; the code after it `text-xs text-muted-foreground` |
| Secondary text | "Work done" `text-muted-foreground` (`FREQUENCY_LABEL`, hidden below `md`); "In use" `text-muted-foreground` (`md` and up); the prices repeat under the name below `md` |
| Spacing | Header `h-10`; handle column `w-10 py-0 pe-0`; actions column `w-12`; body cells `py-1.5` |
| Interactive states | Handle (`icon-sm` ghost, `aria-label="Reorder <name>"`, `touch-none`, `cursor-grab`, `cursor-not-allowed` while reordering is off) only when `actions.edit`. Row menu (`icon-sm` ghost, `aria-label="Actions for <name>"`, `w-52`): Edit, Move up, Move down, Archive. Delete is destructive and shown only with `actions.delete`; otherwise a disabled "Delete" with "In use. Archive it instead". The archived list has no handle; its menu has Unarchive and Delete |
| Feedback | Prices come from `CatalogPrices`, which shows "Price on request" when there are none |
| Accent | None |

**Pattern notes:** The Services list on `/settings/services`. The columns are the only part `ServiceTable` owns; drag, keyboard, Move up and Move down, announcements (by name and position) and focus return come from `CatalogTable`, shared with `PackageTable`. Ids are `service-handle-<id>` and `service-actions-<id>`, so focus can return. The menu follows `actions`, never the role. Do not show the `actions` flags as text.

### PackageTable

Files: `client/src/components/catalog/PackageTable.tsx` (renders `CatalogTable`; exports `SeparatePrices` and `PACKAGE_ID_PREFIX`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | As `ServiceTable` (`CatalogTable`): full width, no frame, no radius, `h-11` rows; aria label "Packages" or "Archived packages" |
| Primary text | Name `block max-w-72 truncate font-medium`; tagline `block max-w-72 truncate text-xs text-muted-foreground` |
| Secondary text | "Includes": "N services" with " · M not included" when any, `text-muted-foreground` (`md` and up); "Separately …, excl. VAT" `text-xs text-muted-foreground` under the price (`SeparatePrices`); "In use": "N deals" or empty, `md` and up |
| Spacing | As `ServiceTable`; the Price cell is a `grid gap-0.5` |
| Interactive states | As `ServiceTable`: handle only with `actions.edit`; row menu Edit, Move up, Move down, Archive; Delete only with `actions.delete`; archived list gets Unarchive and Delete |
| Feedback | Prices from `CatalogPrices`; the "Separately" line appears only when the server sent a sum for a period the package has a price for |
| Accent | None |

**Pattern notes:** The Packages list on `/settings/packages`. `SeparatePrices` shows the server's `separatePrices` (net sums of the included services) and adds nothing itself; it is shared with `PackageFormSheet`. Keep the "excl. VAT" wording, because the sums are net.

### ServiceFormDialog

Files: `client/src/components/catalog/ServiceFormDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` with `ScrollDialogContent` at `sm:max-w-lg`; no surface of its own |
| Primary text | `DialogTitle` "Add service" or "Edit service"; section heading "Prices" `h3 text-sm font-medium` |
| Secondary text | `DialogDescription` "Deals and quotations pick from your services."; hints `text-xs text-muted-foreground` ("Used when you add this service…", "Optional. Short code, for example VAT-Q", "Shown on quotations") |
| Spacing | `FieldGroup`; footer `mt-6`; the "More details" section is a `Collapsible` with `ghost sm` trigger `group/more -ms-2.5` and a chevron that rotates on expand |
| Interactive states | Name `Input` (`aria-required`; the only required field, marked with a red asterisk). How often: `ChoiceButtons` (One time, Monthly, Quarterly, Yearly). Prices: `CatalogPriceFields`. Code `Input` (`uppercase sm:max-w-48`, max 20). Description `Textarea` (3 rows). Cancel `outline`; Save is disabled until something changed, until the currency is ready, and while saving. The close button is hidden while saving |
| Feedback | A form error in `Alert variant="destructive"` in `aria-live="polite"`. A stale version shows "This service was just changed." with a `secondary sm` Reload. Field errors are `FieldError role="alert"` with ids; a code or description error opens "More details". Toasts: "Service added", "Service saved" |
| Accent | Primary Save button only |

**Pattern notes:** Add and edit a service (plan 18 section 6.3). Stays mounted and is driven by `open`; the form is keyed by `session`, and the page uses `useExitableDialog`. Edit sends only changed fields plus `version`; `prices` is sent whole when any price or VAT option changed. A save with nothing changed except `version` closes without calling the server (the server would answer 400). A 409 for the name or code goes to that field. The archive and delete confirmations live in `CatalogConfirmDialogs.tsx`, not here.

### PackageFormSheet

Files: `client/src/components/catalog/PackageFormSheet.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sheet` from the right; `SheetContent` `w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl motion-reduce:transition-none motion-reduce:duration-0`; footer `flex-row justify-end border-t`. Same shell as `AccountFormSheet` |
| Primary text | `SheetTitle` "Add package" or "Edit package"; three section headings `h3 text-base font-semibold`: Details, Prices, What's included |
| Secondary text | `SheetDescription` ("A package bundles services at one price. Staff can change the price on a deal."); tagline hint `text-xs text-muted-foreground`; "If bought separately: …, excl. VAT" `text-sm text-muted-foreground` (saved packages only) |
| Spacing | Body `flex-1 overflow-y-auto px-6 pb-6`; stack `flex flex-col gap-8`; each section `grid gap-4` |
| Interactive states | Name (required, focused on open) and Tagline `Input`s. Services list: Retry (`secondary sm`) when the services query fails and nothing is cached. Cancel `outline`; Save is disabled until changed, until the currency is ready, and while saving |
| Feedback | Form error in `Alert variant="destructive"` in `aria-live="polite"`; a stale version shows "This package was just changed." with Reload. Field errors `FieldError role="alert"`. Toasts "Package added" and "Package saved" |
| Accent | Primary Save button only |

**Pattern notes:** Add and edit a package (plan 18 section 6.4). The three sections keep this order: Details, Prices, What's included. The sheet sends `prices` when they changed and `services` whole when any line changed. The client checks "Include at least one service" and the 40-service limit the same way as the server. Keep the sheet mounted and driven by `open` with `session`, as for the service dialog.

### PackageServiceLines

Files: `client/src/components/catalog/PackageServiceLines.tsx` (exports `PackageServiceLines` and the type `PackageLineState`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None: plain rows in a `ul` divided by `divide-y divide-border/60`, no boxes |
| Primary text | Service name `truncate text-sm font-medium`; muted when the line is not included |
| Secondary text | "Archived" `text-xs font-normal text-muted-foreground` after the name; "Shown as not included" `text-xs text-muted-foreground`; empty state "No services yet. Add the services this package includes." `text-sm text-muted-foreground` |
| Spacing | Row `grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2 gap-y-1 py-2`, widening to `md:grid-cols-[auto_minmax(0,14rem)_auto_minmax(0,1fr)_auto]`; the note goes under the name below `md`; the picker is `sm:max-w-md` |
| Interactive states | Handle (`icon-sm` ghost, `aria-label="Reorder <name>"`, `touch-none`); "Included" `Switch size="sm"` labelled "<name> included"; note `Input h-8` (max 120, placeholder "Optional, for example 'Up to 50 invoices a month'"); row menu with Move up and Move down; Remove (`icon-sm` ghost, "Remove <name>"); "Add a service" `Combobox` over the active services not yet in the package, searched by name and code, each option showing its `CatalogPrices` |
| Feedback | `role="status"` announcements ("<name> moved to position N", "<name> added", "<name> removed"); an error line `role="alert"` `text-sm text-destructive`; picker placeholder "Loading…" while services load; "No services in the catalog yet." when there are none |
| Accent | The switch's own on state |

**Pattern notes:** The lines of one package (plan 18 section 6.4). Controlled: the parent holds `lines` and gets the whole next array from `onChange`. Array order is the display order and is sent as is. Pointer drags start after 5 px, and the keyboard path (drag with `KeyboardSensor`, and Move up and Move down in the menu) must stay. Removing a line moves focus to the picker; a menu move moves focus to the row's actions button. A switched-off line stays in the package; it shows as "not included" when packages are compared.

### CatalogPriceFields

Files: `client/src/components/catalog/CatalogPriceFields.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; sits inside the service dialog or the package sheet |
| Primary text | Currency `FieldLabel`; one label per billing period from `PRICE_LABEL` ("Monthly price" and so on) |
| Secondary text | Hint "Leave empty if you don't sell it this way." `text-xs text-muted-foreground`; the VAT split line (see `VatSplitLine`); "(turned off)" on a stored currency that is no longer active |
| Spacing | Outer `grid gap-4`; each period `grid gap-1.5`; the amount row `grid gap-2 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-center`; the currency field `sm:max-w-64` |
| Interactive states | Currency `Select` (shown only when more than one currency is available). Amount: `InputGroup h-9` with the currency code as the prefix, `inputMode="decimal"`, `tabular-nums`, placeholder "Not offered". The `VatModeField` (compact) shows once a row has an amount. `disabled` passes through |
| Feedback | `FieldError role="alert"` for currency and prices. When the currencies fail to load: "Currencies could not be loaded." `text-destructive` with a `secondary sm` Retry. Split lines dim while a new figure is worked out, and show "VAT could not be worked out" on failure |
| Accent | None |

**Pattern notes:** The currency and one price per billing period, each with its VAT option (plan 18 section 6.5). Used by `ServiceFormDialog` and `PackageFormSheet`. The currency starts as "" and is filled with the default once it loads, so the caller keeps Save disabled while `currency === ""`. Amounts stay strings and are never turned into numbers. The split under each row comes from `useVatPreview` (the server); a saved row that is unchanged shows its stored split with no request. Do not add a second VAT control here.

### CatalogPrices

Files: `client/src/components/catalog/CatalogPrices.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Each price is a `MoneyValue` (inherits) |
| Secondary text | The "·" separator `text-muted-foreground`; "Price on request" `text-muted-foreground` when there are no prices |
| Spacing | `inline-flex flex-wrap gap-x-1.5` |
| Interactive states | None (read only) |
| Feedback | None |
| Accent | None |

**Pattern notes:** The read-only price list of a service or package, for example `AED 1,500/m + VAT · AED 4,200/q incl. VAT`. Used by `ServiceTable`, `PackageTable` and the option rows of `PackageServiceLines`. Use `MoneyValue` for a single figure. Do not write a second price formatter.

### VatModeField

Files: `client/src/components/catalog/VatModeField.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Compact: shadcn `Select` trigger `size="sm"`, `w-full sm:w-36`. Otherwise `ChoiceButtons` |
| Primary text | "VAT added" or "VAT included" (`VAT_MODE_LABEL`) |
| Secondary text | None |
| Spacing | As above |
| Interactive states | Exactly two options (`VAT_MODES`). Compact: `aria-label="VAT for <label>"`. Buttons: `ChoiceButtons` with `label="VAT for <label>"`. `disabled` passes through |
| Feedback | The selected option is shown as its text |
| Accent | The selected choice button (from `ChoiceButtons`) |

**Pattern notes:** Chooses between `ADDED` (the figure is net, VAT goes on top) and `INCLUDED` (the figure is the total, VAT is inside it). The default is "VAT added". Use `compact` inside a price row; the deal value uses it beside the amount. There is no "no VAT" option in 18 (plan 18 section 9). The label names the figure it belongs to, for assistive technology.

### VatSplitLine

Files: `client/src/components/catalog/VatSplitLine.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | None |
| Secondary text | `text-xs text-muted-foreground tabular-nums`, one line: "Net AED 476.19 · VAT 5% AED 23.81 · Total AED 500.00" |
| Spacing | `min-h-4`, so the line keeps its height while empty |
| Interactive states | None |
| Feedback | `aria-live="polite"` (off when `live={false}`). While pending, `opacity-60` with `motion-safe:transition-opacity`. "VAT could not be worked out" on failure. Nothing when there is no split and no failure |
| Accent | None |

**Pattern notes:** The net, VAT and total of a figure, as the server gave them. `formatMoneyExact` and `formatRate` format the strings; nothing is worked out in the browser. Use it under each catalog price and each deal value.

### useVatPreview

Files: `client/src/hooks/useVatPreview.ts`
Last updated: 2026-12-19

A hook, not a visual pattern. The look is in `CatalogPriceFields`, `DealValueFields` and `VatSplitLine`.

**Pattern notes:** Takes `mode` (`"catalog"` or `"deal"`), `currency` and `lines` (each with `key`, `amount`, `vatMode` and an optional `saved` price). It waits 300 ms after typing, skips empty amounts and amounts that fail `AMOUNT_PATTERN`, and sends at most four lines in catalog mode or the first line in deal mode (`previewCatalogVat` or `previewDealVat`). A saved, unchanged price uses its stored `split` and sends nothing. It keeps the last answer while the next one is worked out. Returns `rate` and `get(key)`, which gives `{ split, pending, failed }`. It never computes a split itself.

### CatalogItemPicker

Files: `client/src/components/catalog/CatalogItemPicker.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Picking: shadcn `Combobox` over `ComboboxInput`. Chosen: a read-only `InputGroupInput` with a clear `InputGroupButton` (`ghost icon-xs`) |
| Primary text | The chosen item's name in the read-only input; group labels "Services" and "Packages" (`ComboboxLabel`) |
| Secondary text | Option code `text-xs text-muted-foreground`; option price `text-xs text-muted-foreground` (`MoneyValue` for the deal's period, else the first price, else "Price on request"); "(archived)" `text-muted-foreground` on a linked archived item; "No results."; "No services in the catalog yet." with an "Add services in Settings" link (only `CATALOG.create`) |
| Spacing | `Field gap-1.5`; each option stacked `flex min-w-0 flex-col` |
| Interactive states | Searches the loaded options by name and code (`filter={null}`, the match is local). Disabled while loading or when the catalog is empty. A linked item can only be cleared, not retyped |
| Feedback | "Loading…" or "Not available" as the placeholder; "Services could not be loaded." with a `secondary sm` Retry; `FieldError role="alert"` for a server message; a `role="status"` note from the link hook |
| Accent | None |

**Pattern notes:** The "Service or package" field on the deal sheet (`DealFormSheet`) and in the Deal section of `ConvertLeadDialog`. Without `CATALOG.view` it shows only the linked name (archived marked), or nothing. The link state and the fill rules come from `useDealCatalogLink`, not from this component. The chosen item shows its catalog name and cannot be typed over, so a deal never carries its own name for the item. Do not add a free-text name field here.

### useCatalogReorder

Files: `client/src/hooks/useCatalogReorder.ts`
Last updated: 2026-12-19

A hook, not a visual pattern. The look is in `CatalogTable`.

**Pattern notes:** The reorder logic of the Services and Packages lists, the same as the lead sources list. `usePendingOrder` shows the new order at once. One save at a time (`busy`), and no move while a fetch runs (`reorderDisabled = busy || isFetching`). The whole order is sent through `save(ids)`. On error the pending order is settled as failed and an error toast shows. Focus goes back to the handle after a drag, or to the row's actions button after a menu move, once the frame has rendered. Returns `items`, `busy`, `announcement`, `reorderDisabled`, `onReorder` and `onMove`. Used by `ServicesManagement` and `PackagesManagement`.

### DocumentStatusBadge

Files: `client/src/components/quotations/DocumentStatusBadge.tsx` (statuses in `client/src/lib/quotations.ts`: `STATUS_BADGE`, `STATUS_LABEL`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`; variant per status: Draft `outline`, Sent `secondary`, Accepted `default`, Rejected `destructive`, Expired `outline`, Replaced `outline`; `w-fit` |
| Primary text | Badge label from `STATUS_LABEL`: Draft, Sent, Accepted, Rejected, Expired, Replaced |
| Secondary text | Replaced adds `text-muted-foreground` (`muted` in `STATUS_BADGE`) |
| Spacing | Icon `data-icon="inline-start"` (Badge spacing) |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: Edit02Icon (Draft), Mail01Icon (Sent), CheckmarkCircle02Icon (Accepted), CancelCircleIcon (Rejected), Clock01Icon (Expired), RepeatIcon (Replaced); icons `aria-hidden` |
| Accent | Colour comes from the badge variant only |

**Pattern notes:** Use for every quotation status. Proformas (feature 20) are meant to reuse it. Takes `status` and `className`. The label, variant and icon for each status live in `lib/quotations.ts`; change them there, not here.

### QuotationTable

Files: `client/src/components/quotations/QuotationTable.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Scroll region `role="region" aria-label="Quotations table"`, `min-h-0 overflow-auto md:flex-1`; shadcn `Table`; rows `h-12 border-border/60`, hover `bg-muted/40`; no radius (full-bleed inside `QuotationsManagement`) |
| Primary text | Number is a link, `font-medium whitespace-nowrap tabular-nums`, from `versionLabel` (for example "QT-2026-0001 v2"); deal title `block max-w-64 truncate`, linked only when `deal.canOpen` |
| Secondary text | Company name `max-w-64 truncate text-xs text-muted-foreground`; "Not sent" `text-muted-foreground`; assigned owner `max-w-40 truncate` |
| Spacing | Cells `py-0`; edge cells `EDGE_START` and `EDGE_END`; headers `HEAD` |
| Interactive states | Sortable headers through `SortHead` (plan 19: Number, Valid until, Sent, Created); the number link has an underline on hover |
| Feedback | Valid until for a SENT quotation within 7 days: muted clock icon (`Clock01Icon`) with "in N days"; an expired one: destructive text with the clock icon. Dates are read in the company time zone through `useInstantDay` |
| Accent | Status column uses `DocumentStatusBadge`; total uses `MoneyValue` (right-aligned) |

**Pattern notes:** Columns are Number, Status, Deal, Total, Valid until, Sent and Assigned to (plan 19, 6.3). The total is shown as the server gave it, with its billing period; there is no sort by total, because it would mix currencies. Use the same edge and header classes as the other list tables.

### QuotationFilters

Files: `client/src/components/quotations/QuotationFilters.tsx` (exports `QuotationFilterPanel`, `QuotationFilterChips`, `readQuotationFilters`, `countActiveQuotationFilters`, `quotationFilterApiParams`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inherits `FilterPanel` (see the `FilterPanel` entry) |
| Primary text | Inherits from the filter controls |
| Secondary text | Inherits |
| Spacing | Inherits `FilterPanel` |
| Interactive states | Status is `MultiFilterSelect`; Assigned to is `OwnerFilterSelect`; Expiring (any, within 7 days, within 30 days) is a single-choice filter; Versions switches Latest and All (plan 19 6.3) |
| Feedback | Active filters as chips through `listFilterChips` and `ActiveFilterChips` |
| Accent | None |

**Pattern notes:** The filter panel and its chips for `/quotations`. The module exports the helpers the page uses to read the URL, build the API query (`quotationFilterApiParams`) and count the active filters (`countActiveQuotationFilters`). Do not write a second owner or status filter.

### QuotationsManagement

Files: `client/src/components/quotations/QuotationsManagement.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ListPageLayout` (full-bleed, see its entry) |
| Primary text | Table rows (inherited from `QuotationTable`) |
| Secondary text | Empty state `text-sm text-muted-foreground` ("No quotations yet..." or "No quotations match these filters") |
| Spacing | Toolbar and filter padding `px-4 py-2.5 lg:px-6`; footer `border-t border-border/60 px-4 py-2 lg:px-6` |
| Interactive states | `ListToolbar` (search "Search number, deal or company", refresh); `FilterPanelTrigger` in the toolbar; `ListPagination` in the footer; no primary action, because quotations start from a deal |
| Feedback | Loading: `Skeleton h-10` rows with `aria-busy` and `aria-label="Loading quotations"`; error with no data: destructive `Alert` with secondary Retry; a refresh error keeps the stale rows under an alert above the table |
| Accent | None |

**Pattern notes:** The `/quotations` page body (the route applies `PermissionGate` for `QUOTATIONS view`, plan 19 6.2). It follows the Companies list pattern. Quotations are not created here; use a deal's Quotations tab.

### QuotationDetailView and QuotationReadOnly

Files: `client/src/components/quotations/QuotationDetailView.tsx`, `client/src/components/quotations/QuotationReadOnly.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Header and main body are `ContentSurface`s (`min-w-0`); the lines table sits inside the body |
| Primary text | Version label as the `h2`: `text-2xl font-semibold tracking-tight break-words tabular-nums` |
| Secondary text | Deal and company line `text-sm text-muted-foreground`; field labels `dt text-xs text-muted-foreground` (Total, Valid until, Created by); terms "No terms" muted |
| Spacing | Header `flex flex-wrap items-start justify-between gap-3`; totals `dl grid gap-4 sm:grid-cols-3`; body `grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]` |
| Interactive states | Download PDF `outline`; a "More actions" menu (`outline` icon button, `DropdownMenuContent w-52`) with Mark as sent, Accept, Reject, Revise and a destructive Delete draft; every item follows the server's `actions` |
| Feedback | "Sending…" `Badge variant="secondary"` while a send lease is active; an info notice for an older version with a link to the latest; a `role="status"` line; read-only lines table with included and not-included marks (Tick02Icon and Cancel01Icon, `size-3`) |
| Accent | Status through `DocumentStatusBadge` |

**Pattern notes:** One page per quotation at `/quotations/[id]`. `QuotationDetailView` shows `QuotationEditor` for a draft the reader may edit, and `QuotationReadOnly` otherwise. `QuotationReadOnly` adds a Status list (Created by, Sent, Accepted or Rejected, Expired, Replaced). All actions come from `useQuotationActions`, which the deal's tab also uses. Do not add a second action set.

### QuotationEditor

Files: `client/src/components/quotations/QuotationEditor.tsx` (uses `LineItemsTable`, `QuotationTotals`, `AddServiceCombobox`, `PackagePickerDialog`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inside the page's `ContentSurface`; the footer sits on `bg-card` with `border-t border-border/60` |
| Primary text | Section headings `h3 text-sm font-medium` (Details, Lines, Terms) |
| Secondary text | "Up to 50 lines" `text-sm text-muted-foreground`; hints in each field |
| Spacing | Form `grid min-w-0 gap-8`; Details `grid gap-4 sm:grid-cols-2 lg:grid-cols-4`; Terms and totals `grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]`; Terms `Textarea min-h-32` |
| Interactive states | Currency (`OptionSelect`), Billing period (`ChoiceButtons`: One time, Monthly, Quarterly, Yearly), Valid until (`DatePicker`, not before today), Attention (`Input`); Add service, Add package and Add custom line `outline`, the two catalog buttons only inside `PermissionGate module="CATALOG" action="view"`; footer Discard changes (outline, only when dirty) and Save draft; on phones the footer is sticky above the bottom navigation (`max-md:sticky max-md:bottom-[4.5rem]`) |
| Feedback | Save error in `role="alert"`; a conflict (412) shows "This quotation was just changed" with Reload (plan 19 6.4); leaving with unsaved changes opens `UnsavedChangesDialog` (roles) through `useUnsavedChangesGuard`; a screen-reader `role="status"` line |
| Accent | Primary Save button |

**Pattern notes:** Only for a DRAFT the reader may edit. Lines are reordered by drag (dnd-kit) and by Move up and Move down in the row menu. Totals come only from `useQuotationTotals` (server figures); the form never adds up money. Client departure from plan 19 6.4 (recorded 2026-12-19): the editor uses plain React state, not react-hook-form and zod. Browser Back is not guarded for unsaved changes.

### LineItemsTable

Files: `client/src/components/quotations/LineItemsTable.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Below `md`: a `ul` of stacked line blocks (`grid gap-3`); from `md`: shadcn `Table` with rows `border-border/60` |
| Primary text | Linked line name `text-sm font-medium break-words` (text only); custom line name is an `Input` labelled "Name of <line>" |
| Secondary text | "Service" or "Package" label `text-xs font-normal text-muted-foreground`; included list `text-xs text-muted-foreground`; price hint `text-xs text-muted-foreground`; net and VAT under the total `text-xs whitespace-nowrap text-muted-foreground tabular-nums` |
| Spacing | Column widths: handle `w-10`, Qty `w-24`, Unit price `w-44`, VAT `w-40`, Discount `w-36`, Total `w-44 text-end`, menu `w-12`; mobile blocks `grid grid-cols-2 gap-3` with a `border-t border-border/60 pt-3` total row |
| Interactive states | Drag handle `Button variant="ghost" size="icon-sm"` with `aria-label="Reorder <line>"`; row menu (`ghost`, "Actions for <line>", `DropdownMenuContent w-44`): Move up, Move down, Remove (destructive); Qty `Input w-20 tabular-nums` labelled "Quantity for <line>"; "Add description" is a `link` button (`h-auto w-fit p-0 text-xs`) that opens a `Textarea` |
| Feedback | Field errors `role="alert" text-xs text-destructive`; "Not worked out yet" is screen-reader text when a line has no server figure |
| Accent | None |

**Pattern notes:** The line grid of the quotation editor. Drag, keyboard and the menu all reorder lines; the menu is the keyboard path with no drag. Linked lines (service or package) cannot be renamed; their name comes from the catalog copy. Amounts shown are the server's figures passed in from `QuotationEditor`.

### QuotationTotals

Files: `client/src/components/quotations/QuotationTotals.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; `grid gap-2 text-sm` |
| Primary text | Total `dd text-2xl font-semibold tabular-nums`, with its label "Total" `font-medium` |
| Secondary text | Subtotal, Discounts and VAT labels `dt text-muted-foreground`; billing period note `text-end text-xs text-muted-foreground`; status notes `text-xs text-muted-foreground` |
| Spacing | Rows `flex items-baseline justify-between gap-6`; total row `border-t border-border/60 pt-2` |
| Interactive states | None |
| Feedback | `aria-label="Totals"` and `aria-live="polite"`; a status line when the preview fails (saving stays allowed; plan 19 6.4); the Discounts row only when the component decides it applies |
| Accent | None |

**Pattern notes:** Shows the figures from `useQuotationTotals` and nothing else. Pass the server figures in; do not compute them here. On phones it sits under the lines, on desktop beside them.

### useQuotationTotals

Files: `client/src/hooks/useQuotationTotals.ts`
Last updated: 2026-12-19

A hook, not a visual pattern; the look is in `QuotationTotals` and `LineItemsTable`.

**Pattern notes:** Calls `POST /quotations/preview-totals` for the lines being edited. It waits 300 ms after the last change (`useDebouncedValue`), asks only when every line is fit to ask about, and keeps the last figures while the next are worked out. It returns `totals`, `line(key)`, `pending`, `failed` and `incomplete`. The saved quotation's own totals are shown while nothing has changed. It never adds up money itself.

### AddServiceCombobox

Files: `client/src/components/quotations/AddServiceCombobox.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Combobox` (`components/ui/combobox`); wrapper `grid gap-1.5` |
| Primary text | Service name `truncate` in each option |
| Secondary text | Service code `ms-2 text-xs text-muted-foreground`; the price for the quotation's billing period `text-xs text-muted-foreground` (`MoneyValue`) |
| Spacing | Option stacked in `flex min-w-0 flex-col` |
| Interactive states | Search by name and code over `catalogOptions().services` (plan 19 6.4) |
| Feedback | Error in `role="alert"` `text-xs text-destructive` with a `link` button (`h-auto p-0 text-xs`) |
| Accent | None |

**Pattern notes:** Picks a catalog service for a new line. The fill rule is the editor's: the price for the billing period in the quotation's currency, or an empty price with the hint "No catalog price for this period. Enter the price". Shown only inside `PermissionGate module="CATALOG" action="view"`.

### PackagePickerDialog

Files: `client/src/components/quotations/PackagePickerDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent` with `sm:max-w-5xl` |
| Primary text | Inherits from `PackageComparison` |
| Secondary text | Inherits |
| Spacing | Loading grid `grid gap-4 md:grid-cols-2 xl:grid-cols-3` |
| Interactive states | Each package's "Add to quotation" button (in `PackageCard`) |
| Feedback | Loading: `Skeleton h-64` cards with `aria-label="Loading packages"`; error: destructive `Alert` with secondary Retry |
| Accent | None |

**Pattern notes:** The Add package dialog in the quotation editor. It shows `PackageComparison` and adds the chosen package as a line with its contents copied. Picking a package needs `CATALOG view`, as with services.

### PackageComparison

Files: `client/src/components/quotations/PackageComparison.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; grid of cards |
| Primary text | Inherits from `PackageCard` |
| Secondary text | Empty state `text-sm text-muted-foreground`; link to Settings > Packages `underline underline-offset-4 hover:text-foreground` |
| Spacing | Grid `gap-4 md:grid-cols-2 xl:grid-cols-3` |
| Interactive states | Inherits from `PackageCard` |
| Feedback | "No packages yet" when the catalog has none |
| Accent | None |

**Pattern notes:** One card per active package, in catalog order. Use it inside `PackagePickerDialog`, not on its own. The Settings link is shown only to people with `CATALOG create` (plan 19 6.4).

### PackageCard

Files: `client/src/components/quotations/PackageCard.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Card size="sm" className="h-full"` |
| Primary text | `CardTitle className="text-base"` with the package name |
| Secondary text | Package description `text-sm text-muted-foreground`; not-included services `text-muted-foreground`; service notes `block text-xs text-muted-foreground` |
| Spacing | `CardContent className="flex-1"`; included list `grid gap-1.5 text-sm`; icons `mt-0.5 size-4 shrink-0` |
| Interactive states | "Add to quotation" `Button variant="outline" className="w-full"` |
| Feedback | Included services show Tick02Icon and not-included services Cancel01Icon, each with screen-reader text; list has `aria-label="What <name> includes"` |
| Accent | None |

**Pattern notes:** Price is `MoneyValue` for the current billing period, or "Price on request" muted when the package has none. The contents come from the catalog options; once added, the line keeps its own copy.

### SendQuotationDialog

Files: `client/src/components/quotations/SendQuotationDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent` with `sm:max-w-xl`; close button hidden while sending |
| Primary text | Dialog title; contact names `font-medium` |
| Secondary text | Contact email `text-xs break-all text-muted-foreground`; hints `text-xs text-muted-foreground`; "Send me a copy (<sender email>)" in a `Label font-normal` |
| Spacing | Form `grid gap-5`; recipients `FieldSet` with `ul grid gap-2`; attachment row `flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm` |
| Interactive states | Contacts as checkboxes (up to 5); Subject `Input`; Message `Textarea min-h-40`; Send me a copy `Checkbox`; footer Cancel (outline) and solid Send |
| Feedback | Field errors `role="alert" text-sm text-destructive`; send errors in an `aria-live="polite"` region as a destructive `Alert` (the dialog stays open); loading `Skeleton` rows with `aria-label="Loading send options"`; when email is not set up, an info `Alert` with Download PDF (outline) in place of Send |
| Accent | None |

**Pattern notes:** Recipients are only contacts of the company the sender may see (no typed addresses); with none, the dialog says so. Replies go to the sender. The PDF is shown as a fixed row, not removable.

### MarkSentDialog

Files: `client/src/components/quotations/MarkSentDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` |
| Primary text | Title "Mark <version> as sent?" |
| Secondary text | Description: use this when you sent the PDF yourself; the quotation can't be changed afterwards |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel (outline) and solid "Mark as sent" |
| Feedback | Errors in an `aria-live="polite"` region as a destructive `Alert`, with a secondary Retry; the errors stay inside the dialog |
| Accent | None |

**Pattern notes:** Confirms that a draft was sent by hand (`sentByEmail = false`), with no email and no activity written. Use an `AlertDialog` for a yes or no, as here.

### DecideQuotationDialog

Files: `client/src/components/quotations/DecideQuotationDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog`; form `grid gap-5` |
| Primary text | Title "Mark as accepted?" or "Mark as rejected?" |
| Secondary text | Accept: the deal moves to Awaiting Payment and the other versions can no longer be accepted; "Optional." `text-xs text-muted-foreground` under the note |
| Spacing | `grid gap-1.5` for the note field |
| Interactive states | Note `Textarea` (reject only, optional, "What did the client say?"); Cancel (outline); confirm: Accept is the default (solid) button, Reject is `destructive` |
| Feedback | Field error `role="alert" text-sm text-destructive`; errors in an `aria-live="polite"` region as a destructive `Alert` with a secondary Retry |
| Accent | Destructive confirm for Reject only |

**Pattern notes:** One dialog for both answers (`mode` Accept or Reject). Accepting cannot be undone in feature 19. The version label is read by screen readers through `sr-only` text.

### DeleteQuotationDialog

Files: `client/src/components/quotations/DeleteQuotationDialog.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` |
| Primary text | Title "Delete this draft?" |
| Secondary text | "This can't be undone. The number is not reused." |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel and destructive Delete |
| Feedback | Errors in an `aria-live="polite"` region as a destructive `Alert` |
| Accent | Destructive confirm button |

**Pattern notes:** Only for a DRAFT. The server deletes drafts only; the button shows for the reader through `actions.delete`. Its number is never reused (gaps are allowed).

### DealQuotationsTab

Files: `client/src/components/quotations/DealQuotationsTab.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | One `ContentSurface` (the Quotations tab of the deal page, plan 19 6.5); empty state `rounded-xl bg-muted/40 p-6` |
| Primary text | Version link `font-medium whitespace-nowrap tabular-nums` |
| Secondary text | Empty text "No quotation yet." `text-sm text-muted-foreground`; reason text (closed deal, archived deal) `text-sm text-muted-foreground`; "Not sent" muted |
| Spacing | Table `aria-label="Quotations of <deal title>"`; rows `h-12`; Valid until and Sent hidden below `sm` |
| Interactive states | Desktop: Send, Revise and Download PDF as `outline` buttons (`max-md:hidden`); phones: one ghost icon menu "Actions for <version>" (`DropdownMenuContent w-44`) |
| Feedback | Loading: `Skeleton h-11` rows with `aria-label="Loading quotations"`; error: destructive `Alert` with secondary Retry |
| Accent | Status through `DocumentStatusBadge`; total through `MoneyValue` (`text-end`) |

**Pattern notes:** The Quotations tab on a deal (between Overview and Activity). It lists every version, newest first, and uses `useQuotationActions`, the same as the quotation page. Shown only with `QUOTATIONS view`. When the deal has no quotation, the reader sees the create button only with `canCreate`; otherwise the reason is written out.

### QuotationSettingsForm

Files: `client/src/components/settings/quotations/QuotationSettingsForm.tsx` (page body: `QuotationSettingsManagement.tsx`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Form `flex max-w-4xl flex-col gap-4` inside the page's `ContentSurface` |
| Primary text | Inherits from the `SettingRow` labels |
| Secondary text | Hints `text-sm text-muted-foreground`; "Next number: <number>" `text-sm text-muted-foreground` with the number `tabular-nums` |
| Spacing | Rows in `divide-y` through `SettingRow`; fields `grid max-w-xs gap-1.5` (number and prefix) or `grid gap-1.5` (texts) |
| Interactive states | Number prefix `Input` (upper case, `uppercase`); Valid for (`Input` number, "days"); Default terms `Textarea min-h-32`; Email subject `Input`; Email message `Textarea min-h-40`; Save row `flex flex-wrap justify-end gap-2` with an outline and a solid button |
| Feedback | Field errors `role="alert" text-sm text-destructive`; a 409 shows "These settings were just changed" in a destructive `Alert` with a secondary Reload button |
| Accent | None |

**Pattern notes:** Settings > Quotations (needs `QUOTATIONS configure`). Each setting is one `SettingRow` (name and hint on the left, control on the right). Placeholders for the email text are listed in the hint: `{number}`, `{company}`, `{name}`, `{validUntil}`, `{sender}`. The page's loading state is `Skeleton` rows with an `aria-label`.

### CompanySettingsForm

Files: `client/src/components/settings/company/CompanySettingsForm.tsx` (page body: `CompanySettingsManagement.tsx`)
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Form `flex flex-col gap-4` inside the page's `ContentSurface`; sections `divide-y` |
| Primary text | Inherits from `SettingRow` labels |
| Secondary text | Hints `text-xs text-muted-foreground` (the address limit, the VAT note "Used for new quotations and deal values. Sent quotations keep the rate they were sent with."); "Printed on quotations." muted |
| Spacing | Fields `grid max-w-xl gap-4` and `grid max-w-xs gap-1.5` (VAT rate, `tabular-nums`) |
| Interactive states | Legal name, address (up to 4 lines: inputs labelled "Address line N", ghost remove buttons labelled "Remove address line N", an outline "add" button), TRN, Phone (`PhoneInput`), Email, Website, VAT rate; save row `flex flex-wrap justify-end gap-2` |
| Feedback | Field errors `role="alert" text-sm text-destructive`, with `aria-describedby` on the address fieldset; a 409 shows a destructive `Alert` with a secondary Reload button |
| Accent | None |

**Pattern notes:** Settings > Company (`SETTINGS configure`, Super Admin by default). It holds the firm's details printed on quotations and the VAT rate. The logo is a separate row above it (`CompanyLogoField`) that saves on its own. The VAT rate is read at each draft save; sent quotations keep their rate.

### CompanyLogoField

Files: `client/src/components/settings/company/CompanyLogoField.tsx`
Last updated: 2026-12-19

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `SettingRow` "Logo"; preview box `flex h-16 w-40 items-center justify-center rounded-md border bg-muted/40`; the image is `object-contain` |
| Primary text | Setting name from `SettingRow` |
| Secondary text | "No logo" `text-sm text-muted-foreground`; hint "PNG or JPEG, up to 1 MB" (`text-xs text-muted-foreground`) |
| Spacing | Preview and actions `grid gap-3`; buttons `flex flex-wrap items-center gap-2` |
| Interactive states | Upload logo, or Replace when a logo exists (outline, over a visually hidden `input type="file" accept="image/png,image/jpeg"`); Remove (ghost, `text-destructive`) opens an `AlertDialog`; while uploading the buttons are disabled |
| Feedback | `Progress` with `ProgressLabel` and `ProgressValue` while uploading; errors in `role="alert" text-sm text-destructive`; the preview's failure message with a secondary Retry; loading `Skeleton h-16 w-40` with `aria-label="Loading logo"`; the server decides on type and size, and the client checks them only for a quick message |
| Accent | Destructive confirm in the remove dialog |

**Pattern notes:** The logo for quotation PDFs (plan 19 5.12). Saves on its own, not with the form's Save. Removing a logo leaves sent quotations with theirs. The preview image has `alt="Company logo"`.

### useInstantDay

Files: `client/src/hooks/useInstantDay.ts`
Last updated: 2026-12-19

A hook, not a visual pattern.

**Pattern notes:** Returns a function that formats an instant (ISO text) as a calendar day ("17 Dec 2026") in the company's time zone. Used by the quotation list, the deal tab and the read-only page. Use it for every date that comes from the server as an instant; plain dates (YYYY-MM-DD) are already calendar days.

### useUnsavedChangesGuard

Files: `client/src/hooks/useUnsavedChangesGuard.ts`
Last updated: 2026-12-19

A hook, not a visual pattern; the dialog is `UnsavedChangesDialog` (see its entry).

**Pattern notes:** While `dirty` is true, closing the tab asks the browser to confirm, and an in-app link click is held back. It returns `open`, `keepEditing` and `discard` for `UnsavedChangesDialog`. The browser Back button is not held back (a known gap, recorded 2026-12-19). UX only; nothing here protects data.

### useQuotationActions

Files: `client/src/components/quotations/useQuotationActions.tsx` (a hook in the component folder, not in `client/src/hooks/`)
Last updated: 2026-12-19

A hook, not a visual pattern.

**Pattern notes:** The one set of actions for a quotation: Send, Mark as sent, Accept, Reject and Delete (each opens its dialog through `useExitableDialog`), Revise and Download PDF. It returns the handlers, `revising` and `downloading`, and `dialogs`, which the page renders once. Used by `QuotationDetailView` and `DealQuotationsTab`. Buttons follow the quotation's `actions` from the server.

### RichBlocksEditor

Files: `client/src/components/documents/RichBlocksEditor.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Each block is a `div role="group"` `grid gap-3 rounded-md border p-3`; the editor draws no surface of its own |
| Primary text | Block label `text-xs font-medium text-muted-foreground`, for example "1. Heading" |
| Secondary text | Empty state "No content yet. Add a block below." `text-sm text-muted-foreground`; counter "n of max blocks" `text-xs tabular-nums text-muted-foreground`; hints such as "One item per line" |
| Spacing | Blocks `gap-3`; the Add row `flex flex-wrap items-center gap-3`; a heading's level select beside its text `sm:grid-cols-[10rem_minmax(0,1fr)]` |
| Interactive states | Per block: a `ghost icon-sm` menu, "Actions for <label>, block n, <type>", with Move up, Move down (each off at the ends) and Remove (`destructive`). "Add block" (`outline sm`) lists the block types and is disabled when the section is full. Labelled lists: "Add row" (capped) and a per-row remove that stops at one row. Tables: "Add row", "Add column" and a "Numbered rows" `Switch` |
| Feedback | Block errors in `ul role="alert"` `text-sm text-destructive`, keyed as `checkBlocks` keys them ("2", "2.items.0") |
| Accent | None |

**Pattern notes:** Edits the structured content of a document section as an ordered list of blocks: heading, paragraph, bulleted list, numbered list (with a start number), labelled list (label and text rows), table, and page break. Each text uses `MarkedTextField`, so **bold**, ==highlight== and {placeholder} marks work. Every block has a keyboard path through its menu; there is no drag and drop. Pass a `label` (for example "Scope"), because it names every control. Limits and labels come from `lib/constants` and `lib/document-blocks`. Used by `TemplateSectionRow` and `QuotationDocumentFields`. Its read-only counterpart is `RichBlocksView`.

### InlineMarksToolbar

Files: `client/src/components/documents/InlineMarksToolbar.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; it sits in the label row of its field |
| Primary text | None |
| Secondary text | None |
| Spacing | `flex flex-wrap items-center gap-1`, a `role="group"` labelled "Formatting for <label>" |
| Interactive states | Bold (`ghost icon-sm`, Hugeicons `TextBoldIcon`) wraps the selection in `**`. Highlight (`ghost icon-sm`, `HighlighterIcon`) wraps it in `==`. Insert (`ghost sm` with a down chevron) lists the placeholders with their label and `{name}`. Each control is disabled with its field |
| Feedback | After a mark, the field is focused again with the selection kept (`requestAnimationFrame`) |
| Accent | None |

**Pattern notes:** Plain text marks only: `**bold**`, `==highlight==` and `{placeholder}`. Edits go through `wrapSelection` and `insertPlaceholder` in `lib/document-blocks`, and the component never writes HTML. Used by `MarkedTextField`. The stored text keeps the same marks, which `RichBlocksView` reads back.

### MarkedTextField

Files: `client/src/components/documents/MarkedTextField.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inherits shadcn `Input`, or `Textarea` (`min-h-24`) when `multiline` |
| Primary text | Input text (inherited) |
| Secondary text | Visible `Label` (`sr-only` when `labelHidden`); counter `text-xs tabular-nums text-muted-foreground` from `counterText`, shown near the limit |
| Spacing | Grid `gap-1.5`; label row `flex flex-wrap items-center justify-between gap-1` |
| Interactive states | `disabled` passes through to the field and the toolbar. The marks toolbar shows unless `marks={false}` |
| Feedback | `aria-invalid` when `invalid` |
| Accent | None |

**Pattern notes:** One text with its label, the marks toolbar and a counter. `multiline` gives a textarea (default 4 rows), otherwise a single-line input. Use `labelHidden` only when the block already shows a heading for the text; screen readers still read the label. Use `marks={false}` for text that takes plain text only. Keep the `maxLength` passed in, so the counter stays right.

### RichBlocksView and MarkedText

Files: `client/src/components/documents/RichBlocksView.tsx` (exports `RichBlocksView` and `MarkedText`)
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a table block is shadcn `Table` inside `overflow-x-auto` |
| Primary text | Heading level 1 `text-base font-semibold` (as `h4`); level 2 `font-semibold` (as `h4`); level 3 `font-medium` (as `h5`); labelled-list labels `font-semibold text-primary` |
| Secondary text | Page break `border-t border-dashed pt-1 text-xs text-muted-foreground`, text "Page break"; a "#" column for numbered table rows |
| Spacing | Stack `grid min-w-0 gap-3 text-sm break-words`; lists `gap-1 ps-5`; labelled rows `gap-2` |
| Interactive states | None; read-only |
| Feedback | Placeholders as a muted pill `rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground` showing `{name}` |
| Accent | Bold as `strong font-semibold`; highlight as `span font-semibold text-primary` |

**Pattern notes:** The read-only view of the same blocks `RichBlocksEditor` edits. It builds React elements from the parsed marks (`tokenizeLine`), so no HTML is ever injected: do not use `dangerouslySetInnerHTML` for template text. `MarkedText` renders one marked string with its line breaks kept, for example a table cell or a labelled item. Use these for any new view of template text.

### QuotationTemplatesManagement

Files: `client/src/components/settings/quotation-templates/QuotationTemplatesManagement.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the component itself; the table and empty states sit in the page |
| Primary text | Table rows (inherited from `QuotationTemplateTable`); intro paragraph `text-sm text-muted-foreground` |
| Secondary text | Empty states "No templates yet", "No archived templates" and "No templates match this search" `text-sm text-muted-foreground` |
| Spacing | Stack `grid gap-4`; toolbar is `ListToolbar` |
| Interactive states | Search (`id="template-search"`, URL `q`, 300 ms debounce, 100 characters at most). "Refresh templates". "New template" (primary), in the toolbar and in the empty state. Active / Archived `ChoiceButtons` (URL `view=archived`). Sort on Name and Updated (URL `sort`). `ListPagination` with 50 per page by default and `PAGE_SIZE_OPTIONS` (URL `size`), and `page` in the URL |
| Feedback | Loading: 5 `Skeleton h-10` rows with `aria-busy` and `aria-label="Loading templates"`. Error with no data: destructive `Alert` "The templates could not be loaded" with Retry. Error after data: "The templates could not be refreshed" with Retry, and the list stays. Actions report with a toast |
| Accent | None |

**Pattern notes:** The Settings > Quotation templates list. Search, view, sort and page live in the URL through `useUrlQuery`. The three dialogs (`TemplateDialogs`) are mounted once here and driven by `useExitableDialog`. The server adds the two standard templates the first time a company creates one, so an empty list offers New template. A row opens `/settings/quotation-templates/[id]`. Make default and Unarchive send the row's `updatedAt` as the version.

### QuotationTemplateTable

Files: `client/src/components/settings/quotation-templates/QuotationTemplateTable.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table` (`aria-label="Quotation templates"`); rows `border-border/60`; no radius |
| Primary text | Name as a `Link` `font-medium underline-offset-4 hover:underline` |
| Secondary text | Description `mt-0.5 text-xs text-muted-foreground`; "Sections on" and "Used on" `text-end tabular-nums` ("n quotations" or "1 quotation"); header `h-10 text-xs font-medium text-muted-foreground` |
| Spacing | Rows `align-top`, cells `py-3`; name cell `min-w-56 whitespace-normal` |
| Interactive states | Name and Updated headers are `SortHead` (`md:static md:bg-transparent`). Row menu: `ghost icon-sm` "Actions for <name>", `w-48`: Edit (View when archived), Duplicate, Make default (not archived, not the default), then Archive (`destructive`, not for the default or an archived one) and Unarchive (archived only). Items are disabled while `busy` |
| Feedback | `Badge variant="secondary"` "Default"; `Badge variant="outline"` "Archived". The date is a `<time>` through `useInstantDay` |
| Accent | None |

**Pattern notes:** Dense one-line rows for the templates list. The menu follows what a template allows: the default cannot be archived, and an archived template cannot be made the default. The state is written out in a badge, never shown by colour alone. Keep the per-row action label. Used only by `QuotationTemplatesManagement`.

### QuotationTemplateEditor

Files: `client/src/components/settings/quotation-templates/QuotationTemplateEditor.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Header and form are two `ContentSurface`s, not nested. The save bar is `bg-card` with `border-t border-border/60` |
| Primary text | Template name `h2 truncate text-lg font-semibold`; `Badge` "Default" (secondary) and "Archived" (outline) |
| Secondary text | `SettingRow` hints; the pricing hint; the logo note "The logo comes from Settings > Company" |
| Spacing | Form `divide-y` between the `SettingRow`s (Details, Brand, Images, Cover and defaults, Sections). Fields `max-w-xl gap-4`. Save bar `sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 pt-4 pb-1` (`max-md:bottom-[4.5rem]`) |
| Interactive states | "Preview PDF" (`outline`, "Making…" while busy). A `More actions` `outline icon` menu: Duplicate, Make default, Archive (`destructive`) and Unarchive, all off while the form is dirty, with the label "Save or discard your changes first". "Discard changes" (`outline`, only when dirty). "Save" (`default`, off unless dirty, "Saving…"). Pricing is a `ChoiceButtons` (Simple, Detailed) |
| Feedback | Field errors `text-sm text-destructive` with `role="alert"`, `aria-invalid` and `aria-describedby`. A general `role="alert"` list. A failure `Alert` with Reload after a stale version (412, 409, 404). "This template is archived" makes the form read-only. `UnsavedChangesDialog` guards leaving. Loading: `Skeleton h-11` rows with `aria-busy` |
| Accent | Primary and accent colours through `ColorField` |

**Pattern notes:** `/settings/quotation-templates/[id]`. The page loads the template, and the form remounts with `key={template.updatedAt}`, so it always starts from the saved version. The form is plain React state, not react-hook-form. Save sends only the changed fields (`changesFor`). Preview PDF runs `useTemplatePreview`, which uses the form's current values, saved or not. An archived template is read-only until unarchived. Image slots are `BrandImageField`; sections are `TemplateSectionList`.

### TemplateDialogs

Files: `client/src/components/settings/quotation-templates/TemplateDialogs.tsx` (exports `NewTemplateDialog`, `DuplicateTemplateDialog` and `ArchiveTemplateDialog`)
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | New and Duplicate: shadcn `Dialog` `sm:max-w-md`. Archive: `AlertDialog` |
| Primary text | Titles "New template", "Duplicate template" and "Archive this template?" |
| Secondary text | Descriptions: New says it starts with the standard sections and text; Duplicate names the source template; Archive says it can't be chosen for new quotations and that quotations keep their content |
| Spacing | Form `grid gap-4`; field `grid gap-1.5`; default `DialogFooter` |
| Interactive states | Name (required, collapsed spaces, length limit); optional description on New only. Submit: "Create template" (Creating…), "Duplicate" (Duplicating…), or "Archive" (`destructive`, Archiving…). Cancel is `outline` and disabled while saving |
| Feedback | Field errors `role="alert"` with `aria-invalid`. A taken name (409) lands on the name field. Other failures show in an `aria-live="polite"` destructive `Alert`. The archive dialog cannot be dismissed while it runs |
| Accent | Destructive confirm button only |

**Pattern notes:** The three dialogs for the list and the editor. Each stays mounted and is driven by `open`, `session` and `onExited` (`useExitableDialog`), and each form is keyed by `session` so it starts fresh. Duplicate starts from "Copy of <name>" and makes a copy that is not the default. Each one calls `onClose` before its navigation callback.

### ColorField

Files: `client/src/components/settings/quotation-templates/ColorField.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | The browser's own colour `Input type="color"` (`h-9 w-14 cursor-pointer p-1`, draws its own swatch) beside a hex `Input` (`w-28 uppercase tabular-nums`) |
| Primary text | Hex value in the text input |
| Secondary text | `Label` above the row |
| Spacing | Grid `gap-1.5`; row `flex items-center gap-2` |
| Interactive states | Picker (`aria-label="<label> picker"`) and hex input stay in step. Typing in the hex input is forced to uppercase, up to 7 characters. Both are `disabled` together |
| Feedback | Error `text-sm text-destructive` with `role="alert"`, `aria-invalid` and `aria-describedby`. A value that is not a valid hex colour shows the `COLOR_INPUT_FALLBACK` swatch in the picker |
| Accent | The app never paints the colour itself; the swatch is the browser's |

**Pattern notes:** The brand colour control for the template editor (primary and accent). The hex text carries the value for anyone who cannot use the picker. Use `COLOR_PATTERN` from `lib/quotation-templates` and `COLOR_INPUT_FALLBACK` from `lib/constants`; do not repeat them.

### BrandImageField

Files: `client/src/components/settings/quotation-templates/BrandImageField.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Preview box `h-28 w-full max-w-60 rounded-md border bg-muted/40`. The field itself is a `role="group"` with no surface |
| Primary text | Slot label `text-sm font-medium` |
| Secondary text | Where it is printed and the hint `text-xs text-muted-foreground`; "No image" `text-sm text-muted-foreground`; file name and size `text-xs tabular-nums`; errors `text-sm text-destructive` |
| Spacing | Grid `content-start gap-2`; buttons `flex flex-wrap items-center gap-2` |
| Interactive states | "Upload <slot label>" (`outline sm`, hidden PNG or JPEG file input). "Choose from library" (`outline sm`, opens `BrandImageLibraryDialog`). "Remove" (`ghost sm`, destructive text) clears the slot only; the image stays in the library. All are disabled while saving or uploading |
| Feedback | `Progress` with `ProgressLabel` "Uploading" and `ProgressValue` while uploading. Upload or field errors in `role="alert"` |
| Accent | None |

**Pattern notes:** One image slot of a template. The slot's label, where it prints and its limits come from `SLOT_INFO` in `lib/brand-images`; the slots come from `IMAGE_SLOTS`. The slot is part of the template form and is saved with the template's Save, not when a picture is chosen. The preview uses `BrandImageThumb`. The browser checks the file type and size first (`useBrandImageUpload`); the server has the final say.

### BrandImageThumb

Files: `client/src/components/settings/quotation-templates/BrandImageThumb.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `relative flex items-center justify-center overflow-hidden rounded-md border bg-muted/40`; the caller sets the size with `className` |
| Primary text | None |
| Secondary text | "The image could not be shown" `text-xs text-muted-foreground` |
| Spacing | Fills the box; the error stack `gap-1 px-2 text-center` |
| Interactive states | Retry (`secondary xs`, off while fetching) when the picture cannot be shown |
| Feedback | `Skeleton` with `aria-label="Loading image"` while loading |
| Accent | None |

**Pattern notes:** One library image in a fixed box, `object-contain` through `next/image` with `fill` and `unoptimized`. The picture is fetched with the user's session (`useBrandImageContentQuery`) and held by the store as an object URL, so this component never revokes it. Used by `BrandImageField` and `BrandImageLibraryDialog`.

### BrandImageLibraryDialog

Files: `client/src/components/settings/quotation-templates/BrandImageLibraryDialog.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent` `sm:max-w-3xl`; each image is a card `rounded-md border p-2` |
| Primary text | Title "<slot label> library"; card name `truncate text-sm font-medium` |
| Secondary text | Description: the slot hint and "An image can be deleted only while no template or quotation uses it." Size `text-xs tabular-nums`. The usage line under a card that cannot be deleted |
| Spacing | Body `grid gap-4`; grid `gap-3 sm:grid-cols-3`; card `gap-2` |
| Interactive states | "Upload new" (`outline sm`, PNG or JPEG). "Use this image" (`default sm`), or "In use here" (`secondary sm`) on the image the slot holds. "Delete" (`ghost sm`, destructive) only when `canDelete`, labelled "Delete <name>". `ListPagination` when there is more than one page of `BRAND_IMAGES_PAGE_SIZE` |
| Feedback | Loading: 6 `Skeleton h-40` with `aria-busy` and `aria-label="Loading images"`. Load error `Alert` with Retry. "No images yet". Upload progress and error. Delete asks in an `AlertDialog`, with its error in `aria-live="polite"` |
| Accent | None |

**Pattern notes:** The company's library for one image kind. The body mounts only while open (`LibraryBody`), so its page and messages start fresh each time. Choosing an image also closes the dialog. Upload here also chooses the image it adds.

### TemplateSectionList and TemplateSectionRow

Files: `client/src/components/settings/quotation-templates/TemplateSectionList.tsx`, `client/src/components/settings/quotation-templates/TemplateSectionRow.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Each section is an `li` `rounded-md border bg-card`; a dragged row adds `z-10 shadow-md` |
| Primary text | Cover line "Cover" with the note "The first page. It stays first."; the section title `Input` |
| Secondary text | Title label `text-xs text-muted-foreground` ("(needs attention)" on a problem); the pricing note "Every quotation shows its prices, so this section is always on."; "No heading" hint |
| Spacing | List `ol grid gap-2` (`aria-label="Template sections"`); row header `flex flex-wrap items-center gap-x-3 gap-y-2 p-3`; content `grid gap-4 border-t p-3`; title `min-w-48` |
| Interactive states | Drag handle (`ghost icon-sm`, `cursor-grab touch-none`, "Reorder <kind>: <title>"). Keyboard: space or Enter picks up, arrows move, space or Enter drops, Escape cancels; pointer drags after 5 px. "On" and "New page" `Switch`es ("On" is fixed on for the pricing section; the cover has no "New page"). Row menu: Move up, Move down, and Remove section for custom sections only. "Edit" or "Hide" (`outline sm`) opens the content. "No heading" checkbox. "Add section" (`outline sm`, up to 8 custom sections) |
| Feedback | A row with an error opens by itself. Moves are announced in a `role="status"` line and by dnd-kit ("Picked up …", "… moved to position n"). Remove asks first in an `AlertDialog` |
| Accent | None |

**Pattern notes:** The ordered sections of a template. The cover is always first and has no handle. Every move has a menu alternative (Move up, Move down), so drag is never the only way. Each section's content is a `RichBlocksEditor`. A Packages section also shows `PackageSectionFields` above its blocks. Do not add a drag-only action.

### PackageSectionFields

Files: `client/src/components/settings/quotation-templates/PackageSectionFields.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Each chosen package is a row `rounded-md border px-2 py-1` in an `ol` |
| Primary text | Package name `truncate text-sm`; heading "Packages shown (up to 4)" `text-sm font-medium` |
| Secondary text | "No packages chosen."; "A package that is no longer available"; "There are no active packages in the catalog yet." `text-xs`; without catalog access, a count sentence and "Choosing packages needs access to the service catalog." |
| Spacing | Grid `gap-2`; list `grid max-w-md gap-1` |
| Interactive states | Per row: Move up, Move down and Remove (`ghost icon-sm`, labelled "Move <name> up", and so on). "Add package" (`outline sm`) lists the active catalog packages not yet chosen; off at four packages or when none are left |
| Feedback | Loading `Skeleton` "Loading packages". Load error `role="alert"` with Retry (`secondary sm`). Field error `role="alert"` |
| Accent | None |

**Pattern notes:** Picks the packages of a Packages and plans section, in order. Prices are not set here: they come from the catalog when a quotation is made. Choosing needs `CATALOG view` (`usePermission`). Without it, the catalog is not queried (`skip`) and only the count shows. Used by `TemplateSectionRow`.

### useTemplatePreview

Files: `client/src/components/settings/quotation-templates/useTemplatePreview.tsx`
Last updated: 2026-12-20

A hook that also returns the dialogs it needs.

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | "Making the preview…" is a `Dialog` `sm:max-w-sm`. The PDF opens in `FilePreviewDialog` |
| Primary text | Dialog title "Making the preview…" or "Preview not ready" |
| Secondary text | "A sample quotation is being made with this template." or "Nothing was saved or changed." |
| Spacing | Default `DialogHeader` and `DialogFooter`; skeleton lines `h-4` |
| Interactive states | Cancel while making (`outline`). Close and Retry when it failed; Retry runs the last request again. Closing the dialog cancels the request |
| Feedback | `aria-busy` skeleton labelled "Making the preview". Failure in an `aria-live="polite"` destructive `Alert`. A busy renderer (503) says "The preview could not be made right now. Try again in a minute" |
| Accent | None |

**Pattern notes:** `start(request)` makes a sample PDF of the template as it is on screen, saved or not. The hook returns `start`, `making` and `dialogs`. Render `dialogs` once per page. Each request has a token, so a late answer after a cancel is dropped and its object URL is revoked. The URL is also revoked when the preview closes or the page goes away. Use it for any "preview this template" action rather than a second flow. Used by `QuotationTemplateEditor`.

### CreateQuotationDialog

Files: `client/src/components/quotations/CreateQuotationDialog.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` `sm:max-w-md` |
| Primary text | Title "Create quotation" (`DialogTitle`) |
| Secondary text | "Choose the template to start from. The draft copies its text, so changing the template later does not change this quotation." The chosen template's description `text-sm text-muted-foreground` |
| Spacing | Form `grid gap-4`; field `grid gap-1.5`; default `DialogFooter` |
| Interactive states | Template `OptionSelect`, with the default preselected (labelled "(default)"). Cancel (`outline`). "Create" (`default`), off while creating or with no template |
| Feedback | Error in an `aria-live="polite"` destructive `Alert`. A `templateId` field error from the server is shown instead of the general message |
| Accent | None |

**Pattern notes:** Picks the template for a new quotation from the `options` it is given (active templates). Stays mounted and is driven by `open`, `session` and `onExited`. On success it closes, then calls `onCreated` with the new quotation.

### ChangeTemplateDialog

Files: `client/src/components/quotations/ChangeTemplateDialog.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` `sm:max-w-md`; the warning is a plain `Alert` |
| Primary text | Title "Change template" |
| Secondary text | Description "<version label> uses <current template name>." The warning: the introduction, scope and terms are replaced; lines and prices stay; "Changes you have not saved will be lost." when the editor is dirty |
| Spacing | Form `grid gap-4`; default `DialogFooter` |
| Interactive states | Template `OptionSelect`, set to the quotation's own template first. "Change template" is off while loading or when the choice is unchanged. Retry when the template list fails to load |
| Feedback | `Skeleton` "Loading templates". An alert when the list fails or is empty. A failure in an `aria-live="polite"` region. A stale version (412), or a 404 or 409, shows "Reload", which reloads the quotation and closes the dialog |
| Accent | None |

**Pattern notes:** Switches a draft to another template. The body mounts with `session`, so each open starts fresh. Lines and prices stay, as the warning says; only the document text changes. Driven by `open`, `onExited` and `dirty` (the editor's unsaved state).

### QuotationDocumentFields

Files: `client/src/components/quotations/QuotationDocumentFields.tsx`
Last updated: 2026-12-20

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | A `section` `grid gap-4`. Each text section is a collapsible `rounded-md border`, its trigger `h-11 w-full justify-between rounded-md px-3` (`ghost`) |
| Primary text | "Document" `h3 text-sm font-medium`; section names (Introduction, Scope, Terms) `font-medium` |
| Secondary text | Field hints `text-xs text-muted-foreground`: "Printed on the cover after “Service”." and "Fills {contractPeriod} in the texts." |
| Spacing | Header row `flex flex-wrap items-center justify-between gap-2`; fields `grid gap-4 sm:grid-cols-2`; section body `grid gap-3 border-t p-3` |
| Interactive states | "Change template" (`outline sm`, shown when `canChangeTemplate`), which opens `ChangeTemplateDialog`. Text sections open and close; Terms opens by default |
| Feedback | `Badge variant="outline"` "Archived" when the template is archived. Field errors `role="alert"`. A section error or a block error opens its section so the message is in view |
| Accent | None |

**Pattern notes:** The Document group of the quotation editor: the template in use, the service title, the contract period, and the introduction, scope and terms. A text appears only when the template has that section on. Every value belongs to this quotation only, and the template is not changed by editing here. Each section uses `RichBlocksEditor`. Errors come in the `DocumentErrors` shape, with `NO_DOCUMENT_ERRORS` as the empty value.

### useBrandImageUpload

Files: `client/src/hooks/useBrandImageUpload.ts`
Last updated: 2026-12-20

A hook, not a visual pattern. The look is in `BrandImageField` and `BrandImageLibraryDialog` (a `Progress` bar).

**Pattern notes:** `useBrandImageUpload(kind)` returns `upload(file)`, `uploading`, `percent`, `error` and `clearError`. `upload` checks the file type and size in the browser first (`checkBrandImageFile`) for a quick message. It then sends the file to the library with a progress key (`registerUploadProgress`, from `lib/upload-fetch.ts`) and returns the new image, or null with `error` set. A second upload while one runs is refused. The server's field message is shown when it gives one.

### PublicNotice

Files: `client/src/components/public/PublicNotice.tsx` (moved from `public-quotation/` on 2026-12-22)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `section` `rounded-2xl bg-card text-card-foreground ring-1 ring-foreground/10`; `p-6 sm:p-8` |
| Primary text | `h1` `text-xl font-semibold tracking-tight` |
| Secondary text | Children, supplied by the caller |
| Spacing | `grid justify-items-start gap-3` |
| Interactive states | None |
| Feedback | `role="status"`; icon (default `InformationCircleIcon`) `size-7 text-muted-foreground`, `aria-hidden` |
| Accent | None |

**Pattern notes:** A full-width message for a public page that cannot be used: an invalid, expired, replaced or closed link, or a page that cannot load. It renders an `h1`, because public pages sit outside the app shell and have no `AppHeader` title. Pass `icon` to change the icon. Shared by `/q` and `/p` (`PublicQuotationView`, `PublicProformaView`, the return pages). Do not add a second alert inside it.

### SignaturePad

Files: `client/src/components/public-quotation/SignaturePad.tsx`
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Frame `relative aspect-[3/1] w-full overflow-hidden rounded-2xl bg-muted/60 ring-1 ring-border` (`ring-destructive` on error); baseline rule `border-b border-border` |
| Primary text | Ink is the canvas's `text-foreground` colour, read with `getComputedStyle` |
| Secondary text | "Sign here" placeholder `text-sm text-muted-foreground` (hidden once inked); the full-pad note `text-sm text-muted-foreground` |
| Spacing | Label row `flex items-center justify-between gap-3`; wrapper `grid gap-2` |
| Interactive states | Pointer events with `touch-none` (mouse, finger or pen; mouse uses the primary button only); Clear is `outline sm` with `EraserIcon`, disabled until there is ink or while `disabled` |
| Feedback | Canvas `role="img"` with `aria-labelledby` and `aria-describedby`; error `role="alert"` `text-sm text-destructive`; a full pad shows a `role="status"` note |
| Accent | Ink colour only, from `text-foreground` |

**Pattern notes:** The drawing area for the online signature (`AcceptQuotationForm`). It keeps the drawing as integer strokes in a 600 x 200 box (`SIGNATURE_WIDTH` and `SIGNATURE_HEIGHT` in `lib/constants`), the same numbers the server checks and prints. `onChange` sends a copy of the strokes when a stroke ends and when the pad is cleared. Points closer than 3 units are dropped. A stroke past `SIGNATURE_STROKES_MAX` or `SIGNATURE_NUMBERS_MAX` is refused, and the note says so. A drawing cannot be made with a keyboard, so the form must keep the "Download the PDF and sign it" route beside the pad. Do not change the aspect ratio without changing the box constants.

### SignedCopyField and useSignedCopyUpload

Files: `client/src/components/quotations/SignedCopyField.tsx`, `client/src/hooks/useSignedCopyUpload.ts`
Last updated: 2026-12-21

`SignedCopyField`:

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Input type="file"`; no own surface |
| Primary text | `Label` |
| Secondary text | Hint `text-xs text-muted-foreground`, default "PDF, JPG or PNG, up to 10 MB." |
| Spacing | `grid gap-1.5` |
| Interactive states | `disabled` passes through; `aria-invalid` with `aria-describedby` pointing at the error or the hint |
| Feedback | `Progress` bar (`aria-label="Upload progress"`) while `uploadPercent` is a number; error `role="alert"` `text-sm text-destructive` |
| Accent | None |

`useSignedCopyUpload` is a hook, not a visual pattern. `upload(id, dealId, file)` resolves to null on success, or to the message to show: 413 gives the size message, 400 gives the server's `file` field message or the type message, and a lost connection gives "Connection lost. Try again.". It returns `upload`, `sending` and `percent`, and the file is never kept in the store.

**Pattern notes:** The signed paper copy is PDF, JPG or PNG up to 10 MB (`SIGNED_COPY_ACCEPT` in `lib/attachments`). The parent checks the file and shows the error. Used by `DecideQuotationDialog` (Accept with a signed copy) and `SignedCopyDialog` (add or replace on an accepted quotation). Both steps share the same upload code, so do not write a second upload path.

### QuotationLinkDialog

Files: `client/src/components/quotations/QuotationLinkDialog.tsx`
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` (default content) |
| Primary text | `AlertDialogTitle`: "Make a new link?" or "Turn off the link?" |
| Secondary text | `AlertDialogDescription`: the old link stops working at once (new link), or the online link for this version stops working at once (turn off) |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel is `AlertDialogCancel`, disabled while saving; confirm is `default` ("Make new link") or `destructive` ("Turn off link"), reading "Saving…" while busy |
| Feedback | Errors in an `aria-live="polite"` region as a destructive `Alert`; a toast on success ("New link made" or "Link turned off") |
| Accent | Destructive confirm for turning off only |

**Pattern notes:** One confirm for both link changes. `mode` is `REPLACE` or `OFF`. It stays mounted and is driven by `open`, `session` and `value`. Keep `value` until `onExited`. Closing (Escape or the overlay) is refused while saving. The body is keyed by `session`, so each open starts fresh. It is opened from `useQuotationActions`, which owns the link actions.

### Public quotation token API (publicQuotationApi and quotation-token)

Files: `client/src/store/api/publicQuotationApi.ts`, `client/src/lib/quotation-token.ts`
Last updated: 2026-12-21

A non-visual API, not a visual pattern.

**Pattern notes (updated 2026-12-22):** `lib/quotation-token.ts` is now a thin wrapper: its store comes from `createLinkTokenStore("quotation-token")` (see its entry), and its exports are unchanged. The proforma page has its own store (`lib/proforma-token.ts`, key `proforma-token`), so a quotation token is never offered to `/p` and the other way round. `captureQuotationToken()` reads the token once from the address fragment (`#token=`), keeps it in memory and in `sessionStorage` (key `quotation-token`), and strips the fragment with `replaceState`. Storage may be blocked, so memory carries the page until it is left. `currentQuotationToken()` gives the value for the request header. The token goes only in the `X-Quotation-Token` header. It never goes into the Redux store (query arguments are stored), a URL, a body or a log. Every public endpoint is built by `publicRequest()`, which sets `credentials: "omit"`, `cache: "no-store"` and the header. The `getPublicQuotation` argument is a number used only as a cache key: the page bumps it when a different link is opened in the same tab. Public queries use `keepUnusedDataFor: 0`. The public API never answers 401 or 403, and `baseApi` does not refresh a login for `/public/` calls. Do not send a cookie or put the token in a query string.

### PublicDocumentFrame (was QuotationDocumentFrame)

Files: `client/src/components/public/PublicDocumentFrame.tsx` (shared). Thin wrappers: `client/src/components/public-quotation/QuotationDocumentFrame.tsx` and `client/src/components/public-proforma/ProformaDocumentFrame.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `iframe` `h-[75vh] w-full rounded-2xl bg-card ring-1 ring-border`; loading `Skeleton` of the same size |
| Primary text | Section heading `h2` from `texts.heading` ("Full quotation", "Full proforma invoice") `text-lg font-semibold` |
| Secondary text | None |
| Spacing | Section `grid gap-3`; heading row `flex flex-wrap items-center justify-between gap-3` |
| Interactive states | Below `md` (`useMinWidth(768)`) an `outline` button with `aria-expanded`, labelled from `texts.open` / `texts.close` ("View full quotation" / "Hide full quotation" on `/q`; "Show the document" / "Hide the document" on `/p`); the document is fetched only when it is wanted |
| Feedback | `Skeleton` with `aria-busy="true"` and `aria-label` from `texts.loading`; error in a destructive `Alert` with "Try again" (the server's message when it gives one) |
| Accent | None |

**Pattern notes:** Shows the stored quotation exactly as it was sent, in an `iframe` with `sandbox=""`, `srcDoc` and `referrerPolicy="no-referrer"`. The empty sandbox blocks scripts, forms, navigation and access to our page. The HTML is never put into this page's DOM. Do not add `allow-*` values to the sandbox. Since 2026-12-22 the frame is shared: it takes `linkVersion`, `texts` and a `useDocument` query hook, so `/q` and `/p` use the same code. Used by `QuotationDocumentFrame` (in `PublicQuotationView`) and `ProformaDocumentFrame` (in `PublicProformaView`).

### useMinWidth

Files: `client/src/hooks/useMinWidth.ts`
Last updated: 2026-12-21

A hook, not a visual pattern.

**Pattern notes:** `useMinWidth(px)` is true when the viewport is at least `px` wide. It uses `matchMedia` through `useSyncExternalStore`, and returns false on the server and before hydration, so a phone never starts a desktop-only action first. Use it for a behaviour switch (for example, whether a document loads). For layout, use the Tailwind breakpoints. Used by `PublicDocumentFrame` at 768 px.

### Public layout (app/(public))

Files: `client/src/app/(public)/layout.tsx`, `client/src/app/(public)/q/layout.tsx`, `client/src/app/(public)/p/layout.tsx`, `client/src/app/(public)/q/page.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Page `min-h-dvh bg-muted/40`; no app header, sidebar or navigation |
| Primary text | Each page owns its headings |
| Secondary text | None |
| Spacing | `main` `mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10` |
| Interactive states | None on the layout |
| Feedback | None |
| Accent | None |

**Pattern notes:** The layout for the pages a client opens from an email or WhatsApp, outside `(protected)`. Metadata: `robots` noindex and nofollow here. The title is set per section: "Quotation" under `/q` and "Proforma invoice" under `/p`, never with a number, client name or company. Keep it free of anything from `(protected)` and of `PermissionGate`. The page headers for `/q` and `/p` are set in `client/next.config.ts` (`publicPageHeaders`). The payment return page `/q/return` stays until migration B2 and the deletion of that route (see `build-plan.md`, feature 20), then goes. `/p/return` is its proforma counterpart.

### PaymentStatusBadge

Files: `client/src/components/quotations/PaymentStatusBadge.tsx`
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `w-fit`; Paid `bg-stage-won text-stage-foreground`, Payment processing `bg-lead-atc text-lead-foreground`; the Test badge is `Badge variant="outline"` |
| Primary text | Label "Paid" or "Payment processing" (inherits the badge text colour) |
| Secondary text | "Test" badge text, shown only for a test payment |
| Spacing | Badge defaults; icon `data-icon="inline-start"` |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together: CheckmarkCircle02Icon (Paid), Clock01Icon (processing); icons `aria-hidden`. Renders nothing without a payment |
| Accent | Solid fill: `--stage-won` for Paid, `--lead-atc` for processing |

**Pattern notes:** Shown beside a quotation's status in the list, on the deal's Quotations tab and on the quotation page. Anything other than PAID shows "Payment processing", so the label never says paid early. Keep the label and icon, because colour is never the only signal. Do not add a payment colour anywhere else.

### OnlinePaymentList

Files: `client/src/components/quotations/OnlinePaymentList.tsx` (used by `QuotationOnlineSection` and `ProformaOnlineSection`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; rows `divide-y divide-border/60` in a `ul` |
| Primary text | Status label with its icon (`PAYMENT_STATUS_LABEL`), `font-medium`; amount `font-medium tabular-nums` |
| Secondary text | Date and time `text-muted-foreground` (company time zone); reference `break-all text-muted-foreground`; refund footnote `text-xs text-muted-foreground` |
| Spacing | Rows `grid gap-2 py-2`; row line `flex flex-wrap items-center gap-x-3 gap-y-1 text-sm` |
| Interactive states | "Show earlier attempts (n)" is `ghost sm` with `aria-expanded`, shown for attempts that took no money (open, failed, not completed); the copy button for the reference is `ghost icon-xs` with `aria-label="Copy payment reference"` |
| Feedback | An issue shows as a destructive `Alert` with `PAYMENT_ISSUE_TEXT`; copy success and failure are toasts; the list is `aria-label="Online payments"` (earlier: "Earlier payment attempts") |
| Accent | Test badge `Badge variant="outline"` |

**Pattern notes:** The payment attempts of one quotation or one proforma, newest first, drawn under the online section. The `word` prop ("quotation" or "proforma", default "quotation") only changes the wording of an issue. It renders nothing with no payments. The amount shown for a paid row is the amount received when it differs from the quoted one, so the issue is visible. The footnote says refunds are made in the Stripe dashboard, which this list does not show. Do not add refund or retry actions here.

### PayPanel (proforma)

Files: `client/src/components/public-proforma/PayPanel.tsx` (moved from `public-quotation/` on 2026-12-22; `usePaymentCheck.ts` is deleted)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `section` `grid scroll-mt-4 gap-3 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6`, `id="pay"`, `aria-label="Payment"` |
| Primary text | Paid: "Paid on {date}. Thank you." (or "Paid. Thank you."); processing: "Your payment is being confirmed. You can close this page."; open: the Pay button |
| Secondary text | "You pay on a secure Stripe page. We never see your card details." `text-sm text-muted-foreground`; in test mode "No money is taken." beside a `Badge variant="outline"` "Test mode" |
| Spacing | `grid gap-3` (the open state too) |
| Interactive states | Pay button `size="lg"`, `h-auto min-h-11 w-full whitespace-normal`, label "Pay {amount}" (`formatMoneyExact`), "Opening the payment page…" while starting or leaving; disabled meanwhile. Renders nothing for `OFF` |
| Feedback | `role="status"` for paid, being confirmed, and "Nothing was paid. You can try again." after a cancelled Stripe page; a start failure in an `aria-live="polite"` destructive `Alert` |
| Accent | Paid check `text-stage-won` |

**Pattern notes:** The payment step of `/p`, rendered above the bank details. It renders nothing when payments are off (`OFF`; the bank details take its place). The button never says "paid": it only starts a Stripe Checkout through `startPublicProformaCheckout` (`track: false`) and sends the browser there, and only when the address is https. The server decides the state; the signed webhook settles the payment. A Back-button restore (`pageshow`) refreshes the page and clears "opening". The return page waits in `ProformaPaymentReturn` (every 3 seconds for one minute, through `usePollWhileVisible`); `PublicProformaView` watches a processing payment every 5 seconds for two minutes. Keep the amount from the server. The quotation's pay panel and `usePaymentCheck` were removed with payment on quotations (2026-12-22).

### View and icon-only download (signed copies)

Files: `client/src/components/quotations/QuotationOnlineSection.tsx` (the pair; preview through `FilePreviewDialog`, opened by `useQuotationActions.viewSigned`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button variant="outline"`; the icon-only button is `size="icon"` |
| Primary text | "View" (`Button`, with ViewIcon as `data-icon="inline-start"`) |
| Secondary text | "Opening…" while the preview is being made |
| Spacing | Group `flex flex-wrap gap-2`, the "Add signed copy" or "Replace signed copy" button beside them |
| Interactive states | View is disabled while either the view or the download is running. Icon-only button: `aria-label="Download signed copy"`, disabled while either is running, Download04Icon, with a `Tooltip` "Download signed copy" |
| Feedback | The pair shows only when there is a signature or a signed copy. The preview is `FilePreviewDialog` (PDF or image); a download is the signed PDF or the uploaded copy, with its file name |
| Accent | Outline only |

**Pattern notes:** The View button and the icon-only download are a pair for the signed copy of an accepted quotation. Keep the label on View and the `aria-label` and tooltip on the icon, so the icon has a name. Do not make the download a second text button, because the pair would stop fitting on a phone. The viewer is `FilePreviewDialog`, not a new dialog; the object URL is made and revoked by the caller.

### ProformaStatusBadge

Files: `client/src/components/proformas/ProformaStatusBadge.tsx` (states in `client/src/lib/proformas.ts`: `PROFORMA_STATE_BADGE`, `PROFORMA_STATE_LABEL`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `w-fit`; the tone comes from `PROFORMA_STATE_BADGE`: Draft and Cancelled muted, Due, Overdue, Payment processing and Paid solid |
| Primary text | Label from `PROFORMA_STATE_LABEL`; solid states use white text |
| Secondary text | "Test" badge (`Badge variant="outline"`), shown only with `testMode` |
| Spacing | Badge defaults; icon `data-icon="inline-start"` |
| Interactive states | None; the badge is not a control |
| Feedback | Label and icon together (Hugeicons, `aria-hidden`); colour is never the only signal |
| Accent | Solid fill per state, from `PROFORMA_STATE_BADGE` |

**Pattern notes:** Use for every proforma state: the proforma list, the deal's Proformas tab and the proforma page. It is separate from `DocumentStatusBadge`, which is for quotations. Change a state's label or tone in `lib/proformas.ts`, not here.

### SendDocumentForm and SendOptionsGate

Files: `client/src/components/documents/SendDocumentForm.tsx` (used by `SendProformaDialog` and `SendQuotationDialog`)
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Plain form on the dialog; notices are shadcn `Alert` |
| Primary text | Field labels; the contacts list is `ul aria-label="Contacts"` |
| Secondary text | "Send me a copy (sender email)" line; "Test mode" `Badge variant="outline"` |
| Spacing | Contacts `grid gap-2`; the form is laid out by the caller's dialog |
| Interactive states | Send is the primary `Button` ("Sending…" while pending); Cancel is outline; without email set up it offers Download PDF and Mark as sent instead; a stale record shows a Reload button in the error alert |
| Feedback | Field errors are linked with `aria-invalid` and `aria-describedby` and shown with `role="alert"`; other errors sit in an `aria-live="polite"` wrapper as a destructive `Alert`; `SendOptionsGate` shows `Skeleton`s with `aria-busy` and `aria-label="Loading send options"`, and a destructive `Alert` with Close when the options fail to load |
| Accent | Send is the primary button; Cancel, Download PDF and Mark as sent are outline |

**Pattern notes:** The shared body of every "Send" dialog. The caller makes the request in `onSend`, shows its own success toast, and wraps the form in `SendOptionsGate`. Keep one thin dialog per document type (`SendQuotationDialog`, `SendProformaDialog`), and do not copy the form. Feature 22 added two optional props, `offerCopy` (the "Send me a copy" line) and `markSentLabel` (the mark-as-sent label). From 28d the form shows `YourSignatureBlock` under the message; the signature itself is added by the server at send time.

### NumberingFields

Files: `client/src/components/settings/quotations/NumberingFields.tsx` (used by `QuotationSettingsForm` and `ProformaSettingsForm`; exports `checkNumbering`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; grid `max-w-xl gap-4`, each field group `max-w-xs gap-1.5` |
| Primary text | Field labels `text-sm font-medium`, e.g. "Restart numbering" |
| Secondary text | Helper text `text-sm text-muted-foreground` |
| Spacing | Groups `gap-1.5`; sections `gap-4` |
| Interactive states | Inputs are shadcn fields; the restart rule is a choice of the document's own settings |
| Feedback | Field errors are `text-sm text-destructive` with `role="alert"`, linked by `aria-invalid` and `aria-describedby`; the preview line is `aria-live="polite"` |
| Accent | None |

**Pattern notes:** The number format, prefix, digits and restart rule of any document. While the fields match the saved values, the server's "next number" is shown. After an edit, a local preview takes its place and is labelled as a preview. Use `checkNumbering` for the same rules on the client; the server still decides.

### QuotationLinesReadOnly (with hideHeading)

Files: `client/src/components/quotations/QuotationLinesReadOnly.tsx` (used by `QuotationReadOnly`, `ProformaReadOnly` and `ProformaEditor`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; shadcn `Table` inside a `section aria-label="Lines"` with `grid gap-3`; rows `border-border/60`, hover `bg-muted/40` |
| Primary text | Item name `text-sm font-medium`; the "Package" or "Service" tag `text-xs` (and "(archived)") |
| Secondary text | Description and the included list `text-xs text-muted-foreground`; the VAT mode under each unit price; net and VAT under each total |
| Spacing | Header cells `h-10`; body cells `py-3`, rows `align-top` |
| Interactive states | None; read only |
| Feedback | Included and not-included entries show a Tick or Cancel icon with `sr-only` text; a zero discount shows "None" |
| Accent | None |

**Pattern notes:** The lines of a saved quotation or proforma, with no inputs. Every figure comes from the server. `hideHeading` leaves out the "Lines" heading when the page around the table already has one. Do not add inputs here; use the editor for that.

### ProformaConfirmDialog

Files: `client/src/components/proformas/ProformaConfirmDialog.tsx`
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` |
| Primary text | Title from the mode, with the proforma number |
| Secondary text | `AlertDialogDescription` for the mode |
| Spacing | `AlertDialogHeader` and `AlertDialogFooter` defaults |
| Interactive states | Cancel (`AlertDialogCancel`) is disabled while pending; the confirm button is `variant="destructive"` for destructive modes and `default` otherwise |
| Feedback | Errors in an `aria-live="polite"` wrapper as a destructive `Alert`, with a small secondary button in it; success is `toast.success` |
| Accent | Destructive variant for Cancel proforma and Delete draft |

**Pattern notes:** One confirmation for Mark as sent, Cancel proforma, Clear the paid mark and Delete draft. It stays mounted and is driven by `open`; the body is keyed by `session`, so each opening starts fresh. It reads the live proforma, so a retry sends the fresh `updatedAt`. Open it through `useProformaActions`, not directly.

### CreateProformaButton

Files: `client/src/components/proformas/CreateProformaButton.tsx` (opens `CreateProformaDialog`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button`; `variant` is `default` or `outline` (default `outline`) |
| Primary text | "Create proforma" |
| Secondary text | None |
| Spacing | None; the caller places it |
| Interactive states | `disabled` prop; hidden without `PROFORMAS` create (`PermissionGate`) |
| Feedback | The dialog shows its own errors; on success it goes to `/proformas/<id>?from=deal` |
| Accent | The deal's Proformas tab uses `default`; the quotation page uses the default `outline` |

**Pattern notes:** UX only; the server decides. Use it wherever a proforma starts from a deal. Pass `variant="default"` only for the tab's main action.

### useProformaActions

Files: `client/src/components/proformas/useProformaActions.tsx` (used by `ProformaDetailView`)
Last updated: 2026-12-21

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | n/a (non-visual; the caller renders `dialogs`) |
| Primary text | n/a |
| Secondary text | n/a |
| Spacing | n/a |
| Interactive states | Returns `send`, `markSent`, `markPaid`, `clearPaid`, `cancel`, `remove`, `download` and `view`; `downloading` and `viewing` flags |
| Feedback | Each action opens its dialog; the hook returns `dialogs`, which the caller renders once |
| Accent | n/a |

**Pattern notes:** One place for what a person can do with one proforma. Buttons follow the proforma's `actions` from the server, so the UI only hides what the server refuses. Render `dialogs` once in the page. Do not open the confirm or send dialogs by hand.

### createLinkTokenStore

Files: `client/src/lib/link-token.ts`. Used by `client/src/lib/quotation-token.ts` (key `quotation-token`) and `client/src/lib/proforma-token.ts` (key `proforma-token`)
Last updated: 2026-12-22

A factory, not a visual pattern.

**Pattern notes:** `createLinkTokenStore(storageKey)` returns `capture()` (reads the token from the address fragment `#token=`, removes the fragment with `replaceState`, keeps the token in memory and in `sessionStorage` under the key) and `current()` (the value for the request header). The token is shape-checked, and it never goes into Redux, a URL, a log or a message. Each public link type makes its own store with its own key, so one kind of token is never sent to the other kind of page. `capture()` is safe to call twice (strict mode).

### SellerContact

Files: `client/src/components/public/SellerContact.tsx` (moved from `public-quotation/` on 2026-12-22)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | None; the links are the text |
| Secondary text | Link text `font-medium` |
| Spacing | List `flex flex-wrap gap-x-5 gap-y-2 text-sm` |
| Interactive states | Links `inline-flex min-h-8 items-center gap-1.5 underline-offset-4 hover:underline`: `mailto:` and `tel:` (dialable) |
| Feedback | Icons Mail01Icon and Call02Icon, `size-4`, `aria-hidden` |
| Accent | None |

**Pattern notes:** The firm's email and phone as plain links, the client's way to ask a question. Renders nothing when the company has neither. Used by `PublicQuotationView`, `ProformaStep` and `PublicProformaView`. Pass the server's `PublicSeller`.

### usePollWhileVisible

Files: `client/src/hooks/usePollWhileVisible.ts`
Last updated: 2026-12-22

A hook, not a visual pattern.

**Pattern notes:** `usePollWhileVisible({ active, intervalMs, limitMs, onTick })` calls `onTick` every `intervalMs` while `active`, for at most `limitMs` of visible time. It pauses while the tab is hidden and asks once when the tab is shown again. It returns `timedOut` (true only while `active` and the limit was reached) and `restart`. Current users and their windows: `ProformaStep` (3 s, 60 s), `ProformaPaymentReturn` (3 s, 60 s), `PublicProformaView` (5 s, 120 s), and the quotation and proforma detail views. Do not write a second polling loop.

### ProformaStep

Files: `client/src/components/public-quotation/ProformaStep.tsx` (inside the accepted banner of `PublicQuotationView`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; a `grid gap-3` block with `aria-live="polite"` inside the banner |
| Primary text | "Proforma invoice {number}" `font-medium tabular-nums` |
| Secondary text | "due {date}" `text-muted-foreground`; "We will send you the payment details." and "Your payment is being confirmed." `text-sm` |
| Spacing | `grid justify-items-start gap-3` (ready); `gap-2` (contact) |
| Interactive states | Button `size="lg"`, `h-auto min-h-11 w-full whitespace-normal sm:w-fit`: "Pay now" (with CreditCard icon) when `canPayOnline`, else "View payment details"; "Opening…" while busy; "Check again" `outline` after the wait times out |
| Feedback | "Your proforma invoice is being prepared." `role="status"` with a spinning `Loading03Icon`; after 60 s "This takes a little longer. We will send it to you by email."; a destructive `Alert` when the page cannot be opened; "Paid on {date}. Thank you." `role="status"` |
| Accent | Paid check `text-stage-won`; "Test mode" or "Test" `Badge variant="outline"` |

**Pattern notes:** The client's next step after an online acceptance, from `PublicNextStep`. It renders nothing for `NONE` and `AFTER_ACCEPT`. The button asks the server for the proforma address only on the click (`openPublicProforma`, `track: false`), accepts it only when `ownProformaAddress` confirms it is this site's `/p`, and goes there. The address is never stored or shown. It is the only place on `/q` that leads to payment.

### BankDetails and CopyButton

Files: `client/src/components/public-proforma/BankDetails.tsx`, `client/src/components/public-proforma/CopyButton.tsx`. Settings side: `client/src/components/settings/company/CompanyBankForm.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `section` `grid gap-4 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6` |
| Primary text | `h2` `text-lg font-semibold`: "Pay by bank transfer" |
| Secondary text | "Use {number} as the reference, so we know which proforma you paid." `text-sm text-muted-foreground`; labels `text-xs text-muted-foreground`; values `font-medium wrap-anywhere tabular-nums` |
| Spacing | `dl` `grid gap-3`; each row `flex flex-wrap items-center justify-between gap-x-4 gap-y-1` |
| Interactive states | `CopyButton`: shadcn `Button variant="outline" size="sm"`, `aria-label="Copy {label}"`, copy icon and "Copy". Copy is offered on account number, IBAN and the reference |
| Feedback | Toast "{label} copied", or "Could not copy. Select the text and copy it yourself." |
| Accent | None |

**Pattern notes:** The seller's bank account as frozen in the proforma: account name, bank, branch, account number, IBAN, SWIFT, and the reference. A row with no value is left out, so details saved before branch and account number were added still show. `CompanyBankForm` (Settings > Company) has Branch beside Bank name and an optional Account number; the bank details stay in their own setting, not in `COMPANY_PROFILE`.

### PublicProformaView

Files: `client/src/components/public-proforma/PublicProformaView.tsx` (page `client/src/app/(public)/p/page.tsx`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Column `grid gap-5 sm:gap-6`; the summary and frame are `rounded-2xl bg-card ring-1` |
| Primary text | `h1` `text-3xl font-semibold tracking-tight wrap-anywhere tabular-nums`: the number; the total `text-3xl font-semibold tabular-nums` |
| Secondary text | "Proforma invoice from {seller}"; "For {client}" with the period; "Due {date}" `text-muted-foreground`, and "Overdue" in `font-medium text-destructive` while not settled |
| Spacing | Header `grid gap-3`; footer `grid gap-2 pt-2` |
| Interactive states | "Download PDF" `outline` with `Download04Icon`, "Preparing…" while busy; the children (`PayPanel`, `BankDetails`, frame) carry their own |
| Feedback | `PageSkeleton` with `aria-busy` and `aria-label="Loading the proforma invoice"`; `PublicNotice` for a bad link, a load error (with Try again), a cancelled proforma or a closed one (`EndedNotice`) |
| Accent | Overdue text `text-destructive` |

**Pattern notes:** The client's page for one proforma. The order is fixed: header; then `PayPanel` and `BankDetails` (with payment `OFF`, the bank block takes the pay panel's place, and with no bank details "Contact us to pay" appears); `ProformaSummary`; the document (`ProformaDocumentFrame`); the contact. Bank details are hidden while the payment is paid or being confirmed. Ended proformas show the number and the contact only. It never says paid itself; the server's state decides. The address holds a token, so do not add links that repeat it.

### ProformaSummary

Files: `client/src/components/public-proforma/ProformaSummary.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `section` `grid gap-5 rounded-2xl bg-card p-5 text-card-foreground ring-1 ring-foreground/10 sm:p-6` |
| Primary text | `h2` `text-lg font-semibold`: "Summary"; line names `font-medium wrap-anywhere` |
| Secondary text | Descriptions `text-sm whitespace-pre-line text-muted-foreground`; "Quantity n" `text-sm text-muted-foreground` (only when not 1) |
| Spacing | Lines `grid gap-4`; totals `grid gap-2 rounded-xl bg-muted/60 p-4 text-sm` |
| Interactive states | None |
| Feedback | None |
| Accent | Total `text-2xl font-semibold tabular-nums` |

**Pattern notes:** The lines and totals of an open proforma in plain words, so the client sees what is asked without opening the document. Every amount is the server's string, shown with `formatMoneyExact` and `formatRate`; nothing is added up on the client.

### ProformaDocumentFrame

Files: `client/src/components/public-proforma/ProformaDocumentFrame.tsx`
Last updated: 2026-12-22

A thin wrapper, not a visual pattern. The frame's look is in `PublicDocumentFrame`.

**Pattern notes:** `PublicDocumentFrame` with the proforma texts ("Full proforma invoice", "Show the document" / "Hide the document", "Proforma invoice document") and `useGetPublicProformaDocumentQuery`. Use it on `/p` only.

### QuotationPaymentReturn

Files: `client/src/components/public-quotation/QuotationPaymentReturn.tsx` (page `client/src/app/(public)/q/return/page.tsx`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Through `PublicNotice` |
| Primary text | "Your payment is being confirmed" (the `PublicNotice` heading) |
| Secondary text | "This can take a few minutes. You can close this page." `text-muted-foreground` |
| Spacing | Through `PublicNotice` |
| Interactive states | "Back to the quotation" button, a link to `/q` |
| Feedback | None; it starts nothing and checks nothing |
| Accent | `Clock01Icon` |

**Pattern notes:** The return page for a checkout opened on a quotation before payment moved to proformas. It is kept only for those checkouts. Delete it with migration B2 (`build-plan.md`, feature 20), and only when no quotation checkout is open.

### ProformaPaymentReturn

Files: `client/src/components/public-proforma/ProformaPaymentReturn.tsx` (renamed from `PaymentReturn` in `public-quotation/` on 2026-12-22; page `client/src/app/(public)/p/return/page.tsx`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Through `PublicNotice`; while checking, `Skeleton` blocks (`h-8 w-56`, `h-24 w-full rounded-2xl`) |
| Primary text | "Thank you" (`PublicNotice`); "Checking your payment…" `text-sm` |
| Secondary text | "Nothing was paid. Open the link in your email again to try again." or "If you paid, we will confirm it shortly. You can close this page or open the link in your email again." `text-muted-foreground` |
| Spacing | `grid gap-4` |
| Interactive states | None |
| Feedback | `aria-busy="true"` with `aria-label="Checking your payment"` while checking; `role="status"` |
| Accent | `CheckmarkCircle02Icon` |

**Pattern notes:** Stripe sends the client here (`/p/return?result=done` or `cancelled`). It reads the token from this tab's store only, asks `GET /public/proforma` every 3 seconds for up to a minute, then goes back to `/p` (`/p?result=cancelled` after a cancelled page). Without the token in this tab it says thanks only. It never says "paid".

### AutoProformaNotice

Files: `client/src/components/proformas/AutoProformaNotice.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None while pending or done; shadcn `Alert` when a person is needed |
| Primary text | The alert text (`AlertDescription`) |
| Secondary text | Pending and done lines `text-sm text-muted-foreground` |
| Spacing | Pending line `flex items-center gap-2` |
| Interactive states | None |
| Feedback | Pending: `role="status"` with a spinning `Loading03Icon`, `size-4`, `aria-hidden`; needs attention: `AlertCircleIcon` |
| Accent | None |

**Pattern notes:** How the automatic first proforma went. It is shown on the quotation's Proforma block and on the proforma page. The words come from the server (`automatic.message`), never from the client; "Sent to the client automatically on {date}" is the one line the client side writes. It renders nothing when there is nothing to say. Dates use the company time zone through `useInstantDay`.

### ProformaOnlineSection

Files: `client/src/components/proformas/ProformaOnlineSection.tsx` (inside `ProformaDetailView`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; `section aria-label="Online link"` `grid gap-4` |
| Primary text | `h3` `text-sm font-medium`: "Online link", "Online payments" |
| Secondary text | "Opened by the client on {date}" or "Not opened yet"; "No active link."; "This amount can't be paid online." (all `text-sm text-muted-foreground`) |
| Spacing | Groups `grid gap-2`; row `flex flex-wrap items-center gap-2` |
| Interactive states | "Copy link" `outline`; icon-only "Link options" `outline` menu with "Make a new link" and "Turn off link" (`destructive`); "Create link" `outline` when there is none; "Client can pay online" `Switch` with its `Label`, disabled while sending, updating, not allowed or the amount cannot be paid online |
| Feedback | "Test mode" `Badge variant="outline"` for the test gateway; `OnlinePaymentList word="proforma"` under the section when there are payments |
| Accent | None |

**Pattern notes:** The online link of a sent proforma. Buttons follow the server's `actions`, and the link address is null unless the reader may send. Changing the link goes through `ProformaLinkDialog`, opened from `useProformaActions`. The switch shows only when there is a link, the gateway is not OFF, and the proforma is neither paid nor cancelled. Do not add refund actions here.

### ProformaLinkDialog

Files: `client/src/components/proformas/ProformaLinkDialog.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` (default content) |
| Primary text | `AlertDialogTitle`: "Make a new link?" or "Turn off the link?" |
| Secondary text | `AlertDialogDescription`: the old link stops working at once and an open payment page is closed (new link); the proforma can no longer be opened or paid online, and an open payment page is closed (turn off) |
| Spacing | Default `AlertDialogHeader` and `AlertDialogFooter` |
| Interactive states | Cancel `AlertDialogCancel`, disabled while saving; confirm is `default` ("Make new link") or `destructive` ("Turn off link"), "Saving…" while busy; Escape and the overlay are refused while saving |
| Feedback | Errors in an `aria-live="polite"` region as a destructive `Alert`; toast "New link made" or "Link turned off" |
| Accent | Destructive confirm for turning off only |

**Pattern notes:** One confirm for both proforma link changes, the twin of `QuotationLinkDialog`. `mode` is `REPLACE` or `OFF`. It stays mounted and is driven by `open`, `session` and `value`; keep `value` until `onExited`. The body is keyed by `session`. Open it from `useProformaActions`, not directly.

### QuotationProformaBlock

Files: `client/src/components/quotations/QuotationProformaBlock.tsx` (in `QuotationDetailView`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` with `aria-label="Proforma"`, `grid min-w-0 gap-3` |
| Primary text | `h3` `text-sm font-medium` "Proforma" |
| Secondary text | The proforma number `font-medium tabular-nums`: a link to `/proformas/{id}` (underlined) when the reader may view proformas, plain text when `id` is null |
| Spacing | Row `flex flex-wrap items-center gap-3` |
| Interactive states | The link is inside `PermissionGate` (module PROFORMAS, action view) |
| Feedback | `ProformaStatusBadge` beside the number; `AutoProformaNotice` with "Being prepared…" while pending |
| Accent | Badge tone from `ProformaStatusBadge` |

**Pattern notes:** The first-payment proforma of an accepted quotation: its number, state and how the automatic job went. The automatic line is hidden once the first payment is paid. It renders nothing when there is neither a proforma nor a job. The "Create proforma" button is in the quotation header, not here.

### OnboardingWizard

Files: `client/src/components/billing/OnboardingWizard.tsx` (steps: `OnboardingCompanyStep.tsx`, `OnboardingBillingStep.tsx`, `OnboardingServicesStep.tsx`, `OnboardingReviewStep.tsx`; state and validation in `onboarding-state.ts`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Side `Sheet`; footer `SheetFooter flex-row justify-end border-t` |
| Primary text | Step headings `text-sm font-medium` (review section titles) and `text-base font-semibold` (company name) |
| Secondary text | Hints `text-sm text-muted-foreground`; read-only facts in `dl` |
| Spacing | Body `flex-1 overflow-y-auto px-6 pb-6`; steps `grid gap-6`; fields `Field gap-1.5` |
| Interactive states | Back and Next in the footer; review "Change" is `Button variant="ghost" size="sm"` with an `sr-only` target name; contacts are checkboxes in a `fieldset` |
| Feedback | Errors in an `aria-live="polite"` region as `Alert variant="destructive"` or `FieldError role="alert"`; progress text as `AlertDescription role="status"` |
| Accent | None |

**Pattern notes:** Four steps: Company → Billing (read-only, from the accepted quotation) → Services → Review. A validation error jumps to the step it belongs to (`ERROR_STEP`). The Billing step never edits amounts, currency, VAT or interval. Use this wizard for the set-up of a client only; keep the step rules in `onboarding-state.ts`, not in the steps.

### EngagementStatusBadge

Files: `client/src/components/billing/EngagementStatusBadge.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`, `w-fit`; PENDING and ACTIVE solid, PAUSED and ENDED `variant="secondary"` |
| Primary text | Label from `ENGAGEMENT_STATUS_LABEL`; PENDING `text-lead-foreground`, ACTIVE `text-stage-foreground` |
| Secondary text | None |
| Spacing | Icon as `data-icon="inline-start"` |
| Interactive states | None (display only) |
| Feedback | Status is text plus icon, so colour is not the only signal |
| Accent | PENDING `bg-lead-atc`; ACTIVE `bg-stage-won` |

**Pattern notes:** Solid tones with white or token text, as the proforma and client badges. Icons are Hugeicons and `aria-hidden`.

### ClientStatusBadge

Files: `client/src/components/clients/ClientStatusBadge.tsx` (labels in `client/src/lib/engagements.ts`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`, `w-fit`; SETTING_UP, ACTIVE and CHURNED solid; PAUSED `variant="secondary"` |
| Primary text | `CLIENT_STATUS_LABEL`; SETTING_UP "Waiting for first payment" |
| Secondary text | None |
| Spacing | Icon as `data-icon="inline-start"` |
| Interactive states | None (display only) |
| Feedback | Text plus icon (Clock, Checkmark, Pause, Cancel) |
| Accent | SETTING_UP `bg-lead-atc text-lead-foreground`; ACTIVE `bg-stage-won text-stage-foreground`; PAUSED secondary; CHURNED `bg-stage-lost text-stage-foreground` |

**Pattern notes:** Same tones and rules as `EngagementStatusBadge`. Use it for any client status display; do not add status colours in the page.

### EngagementPanel

Files: `client/src/components/billing/EngagementPanel.tsx` (the Engagement tab of `/clients/[id]`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Plain `section`s inside the tab; no nested card |
| Primary text | Title `text-lg font-semibold tracking-tight` (deal name); section headings `h3 text-sm font-medium` ("First period", "Services", "Bills go to") |
| Secondary text | `text-muted-foreground` for empty states ("No proforma yet", "Until stopped", "No end date") |
| Spacing | Root `grid min-w-0 gap-5`; facts `dl grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4`; header `flex flex-wrap justify-between gap-3` |
| Interactive states | Action buttons `variant="outline"` in a `flex flex-wrap gap-2`; links `underline-offset-4 hover:underline` |
| Feedback | `EngagementStatusBadge` at the top; `ProformaStatusBadge` per cycle; warning icon `Alert02Icon` beside a period (what it flags is not recorded here; see the file) |
| Accent | None beyond the badges |

**Pattern notes:** Read view of one engagement. Long text uses `wrap-anywhere`. Cancelling goes through `CancelSetupDialog`, not inline.

### CancelSetupDialog

Files: `client/src/components/billing/CancelSetupDialog.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn dialog (default content) |
| Primary text | Dialog title for cancelling the set-up |
| Secondary text | Plain description of what is removed and what stays (the quotation, the deal) |
| Spacing | Default header and footer |
| Interactive states | Confirm is `variant="destructive"`; Cancel closes without a change |
| Feedback | Errors in an `aria-live="polite"` region as `Alert variant="destructive"` with `AlertDescription role="alert"` |
| Accent | Destructive confirm only |

**Pattern notes:** Show the server's message for a refused cancel; do not re-decide the rule in the client. The rules themselves are in the server (`server/src/billing/`).

### DealEngagementCard

Files: `client/src/components/billing/DealEngagementCard.tsx` (on the deal Overview)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `section` labelled by `deal-engagement-heading`, `grid min-w-0 gap-3` (no card border of its own) |
| Primary text | `h3` `text-sm font-medium` |
| Secondary text | `text-sm text-muted-foreground` for the no-set-up text; facts in `dl grid-cols-2 gap-x-6 gap-y-3` |
| Spacing | `gap-3` between parts |
| Interactive states | `variant="outline"` buttons |
| Feedback | Loading as `Skeleton h-16` in `aria-busy` region; errors as `Alert variant="destructive"` |
| Accent | `EngagementStatusBadge` |

**Pattern notes:** The deal's view of its set-up. "Open client" can lead to "Client not found" for a reader who sees the deal but not the company (open, left as is in feature 21).

### SetUpClientButton and DealSetUpAction

Files: `client/src/components/billing/SetUpClientButton.tsx` (exports `SetUpClientButton` and `DealSetUpAction`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button` |
| Primary text | Button label "Set up client" |
| Secondary text | Not recorded for this entry; see the file |
| Spacing | Not recorded for this entry; see the file |
| Interactive states | Hidden without contact access (NO_CONTACT_ACCESS, per feature 21) |
| Feedback | Not recorded for this entry; see the file |
| Accent | Not recorded for this entry; see the file |

**Pattern notes:** `DealSetUpAction` is the deal-page version and takes only `dealId`. The button does not decide whether set-up is allowed; the server does (blockers in `ONBOARDING_BLOCKER_TEXT`).

### onboarding-state helper

Files: `client/src/components/billing/onboarding-state.ts` (pure functions; the labels come from `client/src/lib/engagements.ts`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not a visual pattern |
| Primary text | Not a visual pattern |
| Secondary text | Error messages `MSG_*` constants |
| Spacing | Not a visual pattern |
| Interactive states | Not a visual pattern |
| Feedback | `validateValues`, `firstErrorStep` (jumps to the first step with an error) |
| Accent | Not a visual pattern |

**Pattern notes:** Holds `STEPS`, the wizard types, validation, `chosenServices`, `toCreateRequest`, `toUpdateRequest` and `isDirty`. Keep wizard rules here so the steps and tests use one copy.

### ClientTable

Files: `client/src/components/clients/ClientTable.tsx` (list of `/clients`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not recorded for this entry; see the file |
| Primary text | Not recorded for this entry; see the file |
| Secondary text | Not recorded for this entry; see the file |
| Spacing | Not recorded for this entry; see the file |
| Interactive states | Not recorded for this entry; see the file |
| Feedback | `ClientStatusBadge` per row; SETTING_UP shows "Waiting for first payment" |
| Accent | Badge tones from `ClientStatusBadge` |

**Pattern notes:** `/clients` lists onboarded accounts (ACTIVE, PAUSED, CHURNED) and companies with a set-up (SETTING_UP, shown as "Waiting for first payment").

### Horizontal-scroll tab strip (record detail pages)

Files: `client/src/components/accounts/AccountDetailView.tsx` (the company page, where it was first used); `client/src/components/deals/DealDetailView.tsx` (the same wrapper, added in feature 21)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (wrapper only) |
| Primary text | Tabs inherit `TabsList` / `TabsTrigger` |
| Secondary text | Inherited |
| Spacing | Wrapper `-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto overflow-y-hidden p-1 [scrollbar-width:none]` |
| Interactive states | Tabs inherit; the strip scrolls sideways, never the page |
| Feedback | None |
| Accent | None |

**Pattern notes:** Wrap any `TabsList` on a record page with more tabs than fit a phone, so the strip scrolls and the page itself does not scroll sideways. Copy the wrapper as is.

### BillingCycleStatusBadge

Files: `client/src/components/billing/BillingCycleStatusBadge.tsx` (colour configs from `BILLING_CYCLE_STATUS_BADGE` and `OVERDUE_BADGE` in `client/src/lib/billing.ts`)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge` with `w-fit`. Unpaid: outline. Partly paid: `bg-lead-contacted`. Paid: `bg-stage-won`. Overdue: `bg-stage-lost` |
| Primary text | The label from `BILLING_CYCLE_STATUS_LABEL`, or "Overdue" / "Partly paid, overdue" when overdue |
| Secondary text | None |
| Spacing | Icon `data-icon="inline-start"`, `strokeWidth={2}`, `aria-hidden` |
| Interactive states | None (read only) |
| Feedback | The label and icon always show, so colour is never the only signal. Overdue adds an alert icon |
| Accent | The status colour, as above |

**Pattern notes:** The one badge for a billing period's status. Pass `overdue` from the server's flag; it only changes Unpaid and Partly paid (Paid ignores it). Do not map statuses to colours in the caller.

### BillingCycleTable

Files: `client/src/components/billing/BillingCycleTable.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Scroll region `min-h-0 overflow-auto` with a focus ring; rows `border-border/60`, hover `bg-muted/40`; no surface of its own |
| Primary text | Client name `font-medium` (unless `hideClient`); the period is a button |
| Secondary text | Deal title `text-xs text-muted-foreground` under the client; "None" `text-muted-foreground`; `NotSet` for no owner name |
| Spacing | Dense: row `h-12`, cells `py-0` or `py-1`; the table's own overflow is overridden so the region scrolls sideways |
| Interactive states | A row opens the period sheet (`onOpen`); client and proforma links stop the click. Headers sort through `SortHead` when `sort` and `onSort` are given |
| Feedback | Amounts through `MoneyValue` (`interval="ONE_TIME"`, right-aligned); status through `BillingCycleStatusBadge` |
| Accent | Proforma through `ProformaStatusBadge`; the tax invoice column shows the latest number and "+N" for more |

**Pattern notes:** One dense line per period, for the Billing list and the client's Billing tab. `hideClient` drops the Client and Assigned to columns for the client's own tab. Format amounts through `MoneyValue`, never in this table.

### ReceivablesStrip

Files: `client/src/components/billing/ReceivablesStrip.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `border-b border-border/60`; no surface of its own |
| Primary text | Amounts `font-medium` |
| Secondary text | Labels "Still to pay", "Overdue" and "Next 30 days" `text-muted-foreground` |
| Spacing | `px-4 py-3 lg:px-6`; one `li` per currency, `gap-x-4 gap-y-0.5`, `tabular-nums` |
| Interactive states | None |
| Feedback | Loading: `Skeleton` with `aria-busy` and "Loading totals". Error: "Totals could not be loaded." Nothing when there are no currency rows |
| Accent | None |

**Pattern notes:** Totals above the periods, one line per currency. Amounts in different currencies are never added together. Amounts through `formatMoney`.

### BillingCycleSheet

Files: `client/src/components/billing/BillingCycleSheet.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Sheet` content `w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl`; header `pe-12` (clears the close button) |
| Primary text | Title: the period (`periodText`); description: the client name |
| Secondary text | `Detail` labels; "Client waiting for first payment" `text-xs text-muted-foreground`; "paid" under the still-to-pay figure |
| Spacing | Body `grid gap-5 overflow-y-auto p-4 pt-0`; details `grid-cols-2 gap-x-6 gap-y-3` |
| Interactive states | Action buttons only when the server's `actions` allow them, inside `PermissionGate` (BILLING create, PROFORMAS create). Dialogs cannot close while busy |
| Feedback | Skeletons with `aria-busy`; "This period is no longer available." (404 or 400) or "The period could not be loaded." with Retry; a processing proforma is polled every 5 s for up to 2 minutes; an alert when the proforma asks for a different amount |
| Accent | Status through `BillingCycleStatusBadge`; the amount through `VatSplitLine` |

**Pattern notes:** The one sheet for a billing period, opened from a Billing row or a client's Billing tab. It owns the record payment, attach tax invoice, void payment, email tax invoice and void tax invoice dialogs (`useExitableDialog`) and closes them on unmount. It shows only what `useGetBillingCycleQuery` returns and computes no money. Do not add a second period sheet.

### VoidReasonDialog

Files: `client/src/components/billing/VoidReasonDialog.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `AlertDialog` content |
| Primary text | Title and description from the caller |
| Secondary text | Field label "Reason" |
| Spacing | Field `grid gap-1.5`; header and footer from the AlertDialog |
| Interactive states | Textarea, 3 rows, max 500 characters, disabled while removing. Confirm is `destructive` ("Remove" by default, "Removing…" while pending); "Keep it" cancels. Closing is blocked while busy |
| Feedback | Under 3 characters: "Give a reason of at least 3 characters" in `role="alert"`. A server `fieldErrors.reason` shows on the field; other failures in a destructive `Alert` inside an `aria-live="polite"` wrapper; success toast with the caller's text |
| Accent | Confirm button `destructive` |

**Pattern notes:** A confirmation that needs a reason before something is removed (a payment or a tax invoice). The reason is required and stored by the server. Stays mounted and is driven by `open`; `session` remounts the body so each opening starts fresh. Clear the caller's record in `onExited`.

### RecordPaymentDialog

Files: `client/src/components/billing/RecordPaymentDialog.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent className="sm:max-w-md"`; the close button is hidden while saving; no surface of its own |
| Primary text | Title "Record payment"; description with client, period and the amount still to pay |
| Secondary text | Hints `text-xs text-muted-foreground`: the file name and size, "PDF, JPG or PNG, up to 10 MB." |
| Spacing | Form `grid gap-4`; each field `grid gap-1.5` |
| Interactive states | Amount (starts at the amount still to pay), Paid on (`DatePicker`, max today), How it was paid (`OptionSelect`), Reference, Note, Proof of payment (file). All disabled while saving. Cancel outline; Record payment primary ("Saving…") |
| Feedback | Field errors `text-sm text-destructive` with `role="alert"`, linked by `aria-invalid` and `aria-describedby`. A `Progress` bar (`aria-label="Upload progress"`) while a proof uploads. Other failures in an `aria-live` destructive `Alert`. An info `Alert` when the payment is the first money: it makes the client active and moves the deal to Won |
| Accent | Record payment is the primary button |

**Pattern notes:** Records a full or part payment, with an optional proof, in one multipart request through `billingApi` and `registerUploadProgress`. Do not split the proof into a second request, because the database forbids a later proof update. The form is `noValidate` and shows its own messages; the server checks again and refuses an overpayment with 409.

### AttachTaxInvoiceDialog

Files: `client/src/components/billing/AttachTaxInvoiceDialog.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent className="sm:max-w-md"`; the total box `rounded-xl bg-muted/60 px-3 py-2` |
| Primary text | Title "Attach tax invoice"; description names the Tally invoice, the client and the period |
| Secondary text | Hints `text-xs text-muted-foreground`; the Total label; the note when the total differs |
| Spacing | Form `grid gap-4`; the two amounts side by side from `sm` (`sm:grid-cols-2`) |
| Interactive states | Tax invoice PDF, invoice number, issue date (`DatePicker`, max today), amount before VAT, VAT. Attach tax invoice primary ("Uploading…" while pending) |
| Feedback | Field errors as in `RecordPaymentDialog`; a `Progress` bar while uploading; a note when the total differs from the period amount (it still saves). "Not worked out yet" until both amounts are valid |
| Accent | Attach tax invoice is the primary button |

**Pattern notes:** Attaches the Tally PDF with its number, date, amount before VAT and VAT. The browser shows the total only as a preview (`addAmountsPreview`). The server works out the stored total and refuses a total the client sends, so never send one from here.

### ButtonGroup (header action groups)

Files: `client/src/components/ui/button-group.tsx` (shadcn, installed by the CLI on 2026-12-22)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Shadcn group; the buttons keep the shadcn `outline` surface |
| Primary text | Button label (inherited) |
| Secondary text | None |
| Spacing | Buttons join into one group (`ButtonGroup`) |
| Interactive states | Each action is an `outline sm` button (36px); the overflow menu is an `outline icon-sm` `DropdownMenuTrigger` (36px) with an `aria-label` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Header action groups on the deal, lead, company, contact, quotation and proforma pages, and the quotation versions list. Pattern: a few common `outline sm` actions, then one `outline icon-sm` menu for the rest.

### Control heights and phone targets

Files: `client/src/components/ui/button.tsx`, `input.tsx`, `input-group.tsx`, `select.tsx`, `combobox.tsx`, `tabs.tsx` (raised 2026-12-22)
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (sizes only) |
| Primary text | None |
| Secondary text | None |
| Spacing | Button `default` `h-10` (40px), `sm` `h-9` (36px), `lg` `h-11` (44px); `icon` `size-10` (40px), `icon-sm` `size-9` (36px), `icon-lg` `size-11` (44px). Tabs list `h-10`. Input, Select and Combobox trigger 40px. Filled variants use `bg-clip-border` so they match the outline height |
| Interactive states | Phone targets are 44px: `max-md:h-11` on buttons and `max-md:size-11` on icon buttons. List tables use `max-md:[&_td]:py-3` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Use `default` for the main action of a form or header, `sm` for toolbar actions, and `icon-sm` for row menus. Add `max-md:h-11` or `max-md:size-11` to any control in a toolbar or a row. Some screens still set `max-md:h-9` in code (the list filter trigger, the columns trigger, the settings list pages, the currency add button). Those were not changed on 2026-12-22 and should be moved to `max-md:h-11` when those screens are next touched.

### Mist tokens and radius

Files: `client/src/app/globals.css`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Radius `--radius: 0.875rem` (was 0.625rem). Surfaces use the cool grey mist tokens; the primary blue is the same |
| Primary text | None |
| Secondary text | None |
| Spacing | None |
| Interactive states | Sidebar active item: `--sidebar-accent` is white in light mode (`oklch(1 0 0)`) |
| Feedback | Dark-mode status tones (lead, stage and due tokens) adjusted for separation |
| Accent | Primary blue unchanged (`--sidebar-primary` light `oklch(0.546 0.245 262.881)`) |

**Pattern notes:** Theme values are changed only when the developer asks, as for `components/ui`. The values live in `globals.css`; this entry does not repeat them.

### ReminderDaysField

Files: `client/src/components/settings/reminders/ReminderDaysField.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Form field inside a settings row (classes not re-read for this entry) |
| Primary text | Field label |
| Secondary text | Hint text; for service rules the wording reads "7 and 3 days before, and on the due day" |
| Spacing | None recorded |
| Interactive states | Day picker for the payment rules (sent as `offsetDaysList`) and for the service rules (days before the due date, plus the due day). Props `subject` and `dailyAllowed` (new 2026-12-23): `subject` picks the wording, `dailyAllowed` gates the "Every day" option |
| Feedback | Invalid days are refused by the server (400; for example day 31 on a payment rule) |
| Accent | None |

**Pattern notes:** Used for the payment rules' days and the service rules' days in Settings > Reminders. Built from the feature 23 record; check the file before copying its classes. The "Every day…" hint is service-specific text inside this shared field (a reviewer nit, left open for a later pass). Do not copy the hint into another subject.

### ServiceFilterField

Files: `client/src/components/settings/reminders/ServiceFilterField.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Trigger from `MultiFilterSelect` (outline button, see that entry) |
| Primary text | Field label "Only for"; trigger text from `MultiFilterSelect` |
| Secondary text | Read-only text listing the chosen services when the viewer lacks `CATALOG.view` |
| Spacing | Inside a settings row, as the other reminder fields |
| Interactive states | Multi-select over catalog services, at most 20 (`max`). Without `CATALOG.view` the field is read-only text and the viewer cannot change it |
| Feedback | The limit note from `MultiFilterSelect` at 20 chosen services |
| Accent | None |

**Pattern notes:** The "Only for" field of a service reminder rule (Settings > Reminders). It wraps `MultiFilterSelect` over the catalog services and sends the chosen ids as the rule's `serviceIds`. Do not rebuild the option handling here; change `MultiFilterSelect` if the list behaviour must change. Archived catalog services are accepted in this field (a departure from plan 25, as built).

### ClientReminderDialog

Files: `client/src/components/settings/reminders/ClientReminderDialog.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` (classes not re-read for this entry) |
| Primary text | Dialog title for the client reminder schedule |
| Secondary text | Hints for the two choices |
| Spacing | None recorded |
| Interactive states | Schedule choice: "On specific days" or "Every day"; the late limit is capped at 30 days |
| Feedback | The server refuses a second client schedule (409) and a client reminder before the due date (400) |
| Accent | None |

**Pattern notes:** Edits one client reminder schedule, opened from a client schedule row in Settings > Reminders. Takes a `subject` prop (added 2026-12-23). `RemindersManagement` mounts two instances: one for the payment schedule and one for "Asking clients for documents". Each subject has one client schedule per company.

### PeriodProformaSettingsForm

Files: `client/src/components/settings/proformas/PeriodProformaSettingsForm.tsx`
Last updated: 2026-12-22

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | A "Later periods" section of Settings > Proformas (classes not re-read for this entry) |
| Primary text | Section title "Later periods" |
| Secondary text | Hint text for the setting |
| Spacing | None recorded |
| Interactive states | On or off, days before the due date (default 7), and the time (default 09:00) |
| Feedback | Save through the settings endpoint (GET and PUT `settings/period-proformas`) |
| Accent | None |

**Pattern notes:** Edits the setting `PERIOD_PROFORMAS`, which makes and emails the later-period proforma before its due date. Built from the feature 23 record; check the file before copying its classes.

### ClientEmailList

Files: `client/src/components/billing/ClientEmailList.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Section inside the period sheet (classes not re-read for this entry) |
| Primary text | Section title "Emails to the client" |
| Secondary text | Not recorded (check the file) |
| Spacing | None recorded |
| Interactive states | None recorded |
| Feedback | Not recorded (check the file) |
| Accent | None |

**Pattern notes:** Shows the `clientEmails` of a billing period (from the period detail) in `BillingCycleSheet`. Its rows are built on `ClientEmailRows`. Built from the feature 23 record; check the file before copying its classes.

### ServiceDialogShell, useDialogSubmit and DialogFailure

Files: `client/src/components/services/ServiceDialog.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog`; `DialogContent className="sm:max-w-md"` set by `ServiceDialogShell` |
| Primary text | Dialog title, set by each caller |
| Secondary text | `FieldMessage`: `text-sm text-destructive`, `role="alert"`, next to its field |
| Spacing | Set by each caller's form |
| Interactive states | While a form saves, the close button is hidden and the dialog cannot be dismissed (`setBusy`). One request at a time (`submitting` ref). Reload button `max-md:h-11`, `secondary` `sm` |
| Feedback | General failure in `Alert variant="destructive"` inside an `aria-live="polite"` region. A 412 or 428 shows Reload, which invalidates the `ServiceCycle` and `ClientService` tags and closes the dialog. Field errors from the server go to their fields. Non-API errors show "Something went wrong. Try again." |
| Accent | None |

**Pattern notes:** The frame for the service dialogs (finish, skip, due date, reassign, pause, resume, end and add service). The shell stays mounted and is driven by `open`; `onExited` runs after the close animation. `useDialogSubmit(setBusy)` returns `run(action)`, which resolves true when the action worked, plus `pending`, `failure`, `fieldErrors` and `clearField`. Use this pair in any new small dialog that saves, so busy, stale-version and field-error handling stay the same.

### ClientServiceAssigneeSelect

Files: `client/src/components/services/ClientServiceAssigneeSelect.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inherits `PersonSelect` |
| Primary text | Person name (from `PersonSelect`) |
| Secondary text | "No one else can be chosen" when the list is empty (`emptyText`) |
| Spacing | Inherits `PersonSelect` |
| Interactive states | Server search with a 300 ms debounce (`useDebouncedValue`), 20 results per page; `excludeId` hides one person. A chosen person stays in the list even when a search drops them |
| Feedback | `isFetching` and `isError` passed to `PersonSelect`; `invalid` and `describedBy` for form errors |
| Accent | None |

**Pattern notes:** The "Who does it" picker for client service work. It reads `GET /client-services/assignee-options`, so the list is whoever the firm's roles allow; no role name appears in the UI. Use it in any form that assigns client work. Do not replace it with a list built from roles.

### DueRuleFields

Files: `client/src/components/services/DueRuleFields.tsx` (sentences from `client/src/lib/service-work.ts`)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Plain `fieldset`; no surface |
| Primary text | Legend `text-sm font-medium`, default "Due after the period ends" |
| Secondary text | Sentence `text-xs text-muted-foreground`, `aria-live="polite"`; "Enter whole numbers." when a field is not valid |
| Spacing | `grid gap-2`; the two fields `grid grid-cols-2 gap-3`, each `Field gap-1.5` |
| Interactive states | Months (0 to 12) and Days (0 to 365), `Input type="number" inputMode="numeric"`; `disabled` prop |
| Feedback | `monthsError` and `daysError` shown with `role="alert"` and `aria-describedby` |
| Accent | None |

**Pattern notes:** Months and days of a due rule, with the plain sentence underneath from `dueRuleText` ("28 days after the period ends", "On the last day of the period"; one-time work counts from when it starts). Used on the catalog service form and on a client service form (with an override). `readDueNumber` keeps the text as typed and returns null for anything that is not a whole number in range; empty counts as 0. The server decides the real due date.

### ServiceCycleStatusBadge

Files: `client/src/components/services/ServiceCycleStatusBadge.tsx` (tones in `client/src/lib/service-work.ts`, `SERVICE_CYCLE_STATUS_BADGE`)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not started: `outline`. Waiting for documents `bg-lead-atc text-lead-foreground`. In progress `bg-stage-open text-stage-foreground`. In review `bg-lead-contacted text-lead-foreground`. Done `bg-stage-won text-stage-foreground`. Skipped `bg-lead-junk text-lead-foreground` |
| Primary text | Status label from `SERVICE_CYCLE_STATUS_LABEL` |
| Secondary text | None |
| Spacing | `w-fit`; icon with `data-icon="inline-start"` |
| Interactive states | None (display only) |
| Feedback | Each status has an icon, so colour is never the only signal |
| Accent | None |

**Pattern notes:** The status of one piece of work. Overdue is not a status: use `ServiceDueBadge`. The tones reuse the lead and stage tokens; do not add new theme colours for statuses.

### ServiceDueBadge

Files: `client/src/components/services/ServiceDueBadge.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Overdue `bg-due-overdue text-due-foreground`. Due today `bg-due-today text-due-foreground`. Later: `secondary` badge. Done or skipped: no badge |
| Primary text | Overdue: "Overdue · {date}". Due today: "Due today · {date}" |
| Secondary text | Done or skipped: plain `text-xs text-muted-foreground` date. Later: "Due" in screen-reader text only |
| Spacing | Badges `h-6 gap-1.5 px-2.5` |
| Interactive states | None |
| Feedback | Overdue icon `Alert02Icon`; due today icon `Clock01Icon` |
| Accent | The red and amber tones come from the due tokens |

**Pattern notes:** The due date of a piece of work. `overdue` comes from the server and is not computed in the browser. "Today" is the company's day (`useCompanyToday`).

### ClientServiceStatusBadge

Files: `client/src/components/services/ClientServiceStatusBadge.tsx` (tones in `client/src/lib/service-work.ts`, `CLIENT_SERVICE_STATUS_BADGE`)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Starts with first payment: `outline`. Active: `secondary`. Paused: `secondary`. Ended: `outline` with `text-muted-foreground` |
| Primary text | "Starts with first payment", "Active", "Paused" or "Ended" |
| Secondary text | None |
| Spacing | `w-fit`; icon `data-icon="inline-start"` |
| Interactive states | None (display only) |
| Feedback | Label and icon always show |
| Accent | None |

**Pattern notes:** A client service's status. The badge draws every status; the list is meant to leave out Active (the common case), so the caller decides when to show it. The side sheet shows it.

### ServiceBoard, ServiceBoardColumn and ServiceBoardCard

Files: `client/src/components/services/ServiceBoard.tsx`, `ServiceBoardColumn.tsx`, `ServiceBoardCard.tsx`, `service-board.css`. Data in `client/src/hooks/useServiceBoard.ts`; moves in `client/src/hooks/useMoveServiceWork.ts`.
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Column `rounded-xl bg-muted/50`. While a card is over another column: `bg-accent ring-2 ring-ring/60 ring-inset` |
| Primary text | Column heading `text-sm font-medium` with the status label |
| Secondary text | Count `text-xs tabular-nums text-muted-foreground`; "No work here"; the Done column note "Done in the last 30 days" |
| Spacing | Phones: column `w-[min(18rem,85vw)] shrink-0 snap-start`. From `md`: `md:w-auto md:max-w-80 md:min-w-40 md:flex-1 md:basis-0`. Board row `gap-3 p-3 lg:p-4`, `max-md:snap-x max-md:snap-proximity` |
| Interactive states | Mouse drag after 6 px; touch after a 250 ms press. Keyboard and screen reader users use "Move to" in the card menu. Skipped work and work being moved cannot be dragged. "Show more" `max-md:h-11`; pages of 25, 50 or 100 (`SERVICE_BOARD_LIMITS`), then a note to use search or filters |
| Feedback | Drop only on the column under the pointer (`pointerWithin`, no fallback), so a drop outside the board sends the card back. dnd-kit announcements use names, never ids. A click within 300 ms of a drag is ignored |
| Accent | Column dot per status (`SERVICE_COLUMN_DOT`) |

**Pattern notes:** Follows the deals board. The page owns the data (`useServiceBoard`), the dialogs and what a move does (`onMove`, which must start synchronously); the board only draws and drags. Keep the phone width of the columns; it leaves the next column partly visible as a cue.

### ClientEmailRows

Files: `client/src/components/common/ClientEmailRows.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not recorded for this entry (check the file) |
| Primary text | Not recorded for this entry (check the file) |
| Secondary text | Not recorded for this entry (check the file) |
| Spacing | Not recorded for this entry (check the file) |
| Interactive states | Not recorded for this entry (check the file) |
| Feedback | Not recorded for this entry (check the file) |
| Accent | None |

**Pattern notes:** The shared rows of emails sent to a client. `ClientEmailList` ("Emails to the client" in the billing period sheet) is built on it. Reuse it for any other list of emails sent to a client rather than copying the rows. Classes were not re-read for this entry.

### AskForDocumentsDialog

Files: `client/src/components/services/AskForDocumentsDialog.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Frame from `ServiceDialogShell` (see its entry) |
| Primary text | Dialog title, set by the dialog |
| Secondary text | Character counter under the message textarea; read-only "To:" line |
| Spacing | Set by the dialog (classes not re-read for this entry) |
| Interactive states | Message textarea with counter; send-by date through `DatePicker`; recipient shown read-only, not chosen here |
| Feedback | Save state and field errors from `ServiceDialogShell` and `useDialogSubmit`. The server refuses an empty message or a past send-by date (400) and a request with nobody to ask (409) |
| Accent | None |

**Pattern notes:** Asks the client for documents on one piece of work. The dialog takes the work id and loads the work itself. The "To:" line shows the server's choice: the contact marked "Sends documents", else the main contact (the server skips a marked contact who has no email). Do not add a recipient picker here without a plan change.

### WorkDocumentRequest

Files: `client/src/components/services/WorkDocumentRequest.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Section in the work sheet (`ServiceWorkSheet`); classes not re-read |
| Primary text | Section title and request state; classes not re-read |
| Secondary text | Not recorded for this entry (check the file) |
| Spacing | Not recorded for this entry (check the file) |
| Interactive states | `ButtonGroup` for the request actions; stopping a request asks for confirmation in an `AlertDialog` |
| Feedback | Not recorded for this entry (check the file) |
| Accent | None |

**Pattern notes:** The document-request section of the work side sheet. It shows the open request, else the latest closed one within 30 days, as the server's detail does. Use `ButtonGroup` with an `AlertDialog` confirm for any stop-type action on a piece of work.

### Move toast action (Ask for documents)

Files: `client/src/hooks/useMoveServiceWork.ts`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Toast; classes not recorded for this entry |
| Primary text | Toast message; not recorded for this entry |
| Secondary text | Not recorded for this entry |
| Spacing | Not recorded for this entry |
| Interactive states | Toast action button "Ask for documents", offered only after a move to Waiting for documents; it opens the ask dialog through `onAsk` |
| Feedback | A move to Waiting for documents sends nothing; the action only opens the ask dialog |
| Accent | None |

**Pattern notes:** `useMoveServiceWork({ onAsk })` lets a page offer the ask right after a card moves to Waiting for documents. The hook does not send anything itself; the ask dialog does.

### MoneyLines

Files: `client/src/components/dashboard/MoneyLines.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not recorded for this entry |
| Primary text | One line per currency and billing interval |
| Secondary text | Not recorded for this entry |
| Spacing | Not recorded for this entry |
| Interactive states | None |
| Feedback | Up to six lines; more than six show "+N more" |
| Accent | None |

**Pattern notes:** Use for any money figure that can mix currencies or intervals, so no total is ever added across currencies.

### Dashboard helpers (lib/dashboard.ts)

Files: `client/src/lib/dashboard.ts` (`dashboardLinks`, `REACH_LABEL`, `LATE_TEXT_CLASS`, `hasAmount`, `greetingFor`, `statCardsFor`, `attentionItemsFor`, `funnelSteps`, `percentOf`, `companyCurrencyFirst`)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (helpers, no markup) |
| Primary text | `LATE_TEXT_CLASS` = `text-destructive` |
| Secondary text | `REACH_LABEL` is the reach caption shown on each section |
| Spacing | Not applicable |
| Interactive states | `dashboardLinks` builds the list URLs each card, row and chart opens, including `moneyReceived`, `serviceRing`, `funnelStep`, `proformaDrafts`, `waitingDocuments`, `billingCycle`, `workSheet` and `followUpRecord` |
| Feedback | `hasAmount` tells whether a row has an amount; `statCardsFor` and `attentionItemsFor` build only the items the reader may see |
| Accent | None |

**Pattern notes:** Keep every dashboard link and late colour here, so a card and its list stay in step. `statCardsFor`, `attentionItemsFor` and `greetingFor(hour)` also live here. Do not add a second late colour.

### Leads "Added between" filter

Files: `client/src/components/leads/LeadFilters.tsx`, `client/src/components/leads/LeadsManagement.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Two `DatePicker` fields in the filter panel, with a removable chip in `ActiveFilterChips` |
| Primary text | Not recorded for this entry |
| Secondary text | Not recorded for this entry |
| Spacing | Not recorded for this entry |
| Interactive states | Each date is a `DatePicker` |
| Feedback | Set filters show as a chip (`ActiveFilterChips`) |
| Accent | None |

**Pattern notes:** URL key `added=FROM..TO` (both dates as "YYYY-MM-DD"). The server filters by `createdFrom` and `createdTo` on the leads list. Use this shape for any other "created between" filter. Do not add a second date widget.

### DashboardView

Files: `client/src/components/dashboard/DashboardView.tsx` (used by `client/src/app/(protected)/dashboard/page.tsx`)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the page; each block is a `ContentSurface` or a stat card |
| Primary text | Greeting (`DashboardHeader`, h2); block headings `text-base font-semibold` |
| Secondary text | Reach captions from `REACH_LABEL` |
| Spacing | `gap-4 md:gap-6`; stat cards `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`; main and side columns `xl:grid-cols-[minmax(0,1fr)_22rem]` |
| Interactive states | Refresh button invalidates the `Dashboard` tag, so the page and the shown chart reload; Try again after a failed load |
| Feedback | `DashboardSkeleton` while loading; an alert with Try again on failure; "There is nothing for you here yet." when every section is null |
| Accent | None |

**Pattern notes:** The order is header, stat cards, desk and charts, then the side column. A block the reader may not see is not drawn (the server returns null). It refreshes on open and on tab focus through `useDashboardFocusRefetch`; there is no timer. Do not add a block that has no server data behind it.

### DashboardHeader

Files: `client/src/components/dashboard/DashboardHeader.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (plain header row) |
| Primary text | Greeting `text-xl font-semibold md:text-2xl`: "Good morning, {first name}" (morning, afternoon or evening) |
| Secondary text | Company date `text-sm text-muted-foreground`, long form (e.g. "Wednesday, 23 December 2026") |
| Spacing | `flex items-start justify-between gap-3` |
| Interactive states | Outline icon button "Refresh the dashboard" (`max-md:size-11`); disabled while refreshing |
| Feedback | Refresh icon spins while refreshing; `motion-reduce:animate-none` |
| Accent | None |

**Pattern notes:** The greeting hour and the date come from the company time zone (`useCompanyTimeZone`), never the browser's. The page title is in the app header, so the greeting is an h2.

### DashboardStatCard

Files: `client/src/components/dashboard/DashboardStatCard.tsx` (takes a `StatCardSpec` from `client/src/lib/dashboard.ts`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `rounded-2xl bg-card p-4 ring-1 ring-foreground/5`, no border; `h-full min-h-20` so a row is one height |
| Primary text | Figure `text-xl font-semibold tabular-nums`; money through `MoneyValue` (first currency on one line, "+N more" as text) |
| Secondary text | Label `text-[11px] font-semibold tracking-wide uppercase text-muted-foreground`; caption `text-xs text-muted-foreground` on the figure's line, on the right |
| Spacing | `gap-3` between the icon chip (`size-10 rounded-xl`) and the text column |
| Interactive states | Opens the list with the same filters; hover `bg-muted/50`; focus ring `ring-3 ring-ring/50` |
| Feedback | Late count in `LATE_TEXT_CLASS` with the alert icon and the word "late" in its detail line; up and down arrows always come with words and are never coloured good or bad |
| Accent | Icon chip `size-10 rounded-xl bg-primary/10 text-primary`; late chip `bg-destructive/10 text-destructive` |

**Pattern notes:** Use for each headline figure from `statCardsFor`. Compact since 2026-12-24 (A2.10 spec: about 80 px high, icon chip left, label above the figure, caption on the right; four in a row on desktop, two on tablets, one on phones). A caption with its own list is a second link, placed above the card's link. Red is used only for late figures. Do not add a second late colour (use `LATE_TEXT_CLASS`). Money figures go through `MoneyLines`, so currencies are never added together.

### Operations desk (OperationsDesk, AttentionItem, MyRows, LeadsByStaff, FollowUpsByStaff)

Files: `client/src/components/dashboard/OperationsDesk.tsx`, `AttentionItem.tsx`, `MyRows.tsx`, `LeadsByStaff.tsx`, `FollowUpsByStaff.tsx`, `DeskRange.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` for the desk; rows `rounded-xl` (attention) and `rounded-lg` (today); hover `bg-muted/50` |
| Primary text | Attention label `text-sm font-medium`, count `text-lg font-semibold tabular-nums`; group headings `text-sm font-medium` |
| Secondary text | Detail `text-xs text-muted-foreground`; "N of M" in group headings |
| Spacing | Attention grid `gap-1 sm:grid-cols-2`; today groups `gap-5`, rows divided by `divide-border/60`; rows `min-h-11` |
| Interactive states | Each row is a link to its list or record; "See all" per group; tabs Needs attention (with count badge), Leads and Follow-ups; the chosen tab is remembered under `vista.dashboard.desk`; the Leads and Follow-ups tabs each have a date range picker (`DeskRangePicker`, default Today) |
| Feedback | Late rows use the alert icon, `LATE_TEXT_CLASS` and the word "Late"; empty states: "Nothing needs attention right now."; a hidden record reads "A record you can't see" or "Hidden company" |
| Accent | Attention chip `bg-destructive/10 text-destructive` when late, else `bg-muted`; check icon in primary |

**Pattern notes:** The desk shows the counted items from `attentionItemsFor` and the reader's own rows. Each count opens the list with the same filters. Since 2026-12-24 the Today tab is gone (`TodayList` removed, `MyRows` used instead). The Leads and Follow-ups tabs hold the staff tables (Team and Company reach only) and the reader's own rows. Own-reach readers see only their own rows; a tab with nothing shows one short line. The reach captions are removed. Do not add a "Recent activity" feed (not built; plan Q2).

### Dashboard charts (DashboardCharts, MoneyChart, DealStageChart, FunnelChart)

Files: `client/src/components/dashboard/DashboardCharts.tsx` (the tab card), `MoneyChart.tsx`, `DealStageChart.tsx`, `FunnelChart.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface`; chart box `h-64 md:h-72` |
| Primary text | "Charts" heading `text-base font-semibold`; captions `text-sm text-muted-foreground` |
| Secondary text | Tables and step lists `text-sm`; "Also:" line `text-sm text-muted-foreground` |
| Spacing | Tab panels `pt-3`; controls `gap-3` |
| Interactive states | Tabs Money, Deals, Leads (only those the reader may see; remembered under `vista.dashboard.chart`); 6 or 12 months toggle (`ButtonGroup`, `aria-pressed`); currency select when there is more than one; funnel period select; deal stage names and funnel steps are links |
| Feedback | `ChartLoading` skeleton and `ChartError` with Try again per chart; empty texts such as "No open deals." and "No leads added in this period." |
| Accent | Money: received `chart-1`, invoiced `chart-5` (`MONEY_CHART_CONFIG`); deals and leads `chart-1` |

**Pattern notes:** Since 2026-12-24 the charts are the vendored Bklit set (see "Bklit charts (vendored)"); the Accent row above predates that. Money and Leads ask the server only while their tab is shown (`useGetDashboardMoneyQuery`, `useGetDashboardFunnelQuery`). Deals draws from the dashboard's own data. Money plots one currency at a time, and never puts two currencies on one axis. Deal bars count deals, because money in one stage mixes currencies; the table gives the money line by line. Every chart has words (legend, tooltip or table), never colour alone.

### ChartFrame, ChartLoading and ChartError

Files: `client/src/components/dashboard/ChartFrame.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None on the frame (a `figure`, `gap-3`) |
| Primary text | None |
| Secondary text | Caption in `figcaption`, `text-sm text-muted-foreground` |
| Spacing | Chart box `h-64 md:h-72` |
| Interactive states | "Show as table" / "Hide table" ghost button (`max-md:h-11`) with `aria-expanded` and `aria-controls`; the table stays in the page as `sr-only` while hidden |
| Feedback | `ChartLoading`: role status, `aria-busy`, a skeleton of chart height; `ChartError`: destructive alert "The chart could not be loaded." with Try again (`max-md:h-11`) |
| Accent | None |

**Pattern notes:** Wrap every dashboard chart in `ChartFrame`. The table is the text version of the chart. It is told whether it is visible, so hidden links are not focusable. Pass `table` only when the page has no text version beside the chart (the funnel's step list is one).

### ServiceWorkRing

Files: `client/src/components/dashboard/ServiceWorkRing.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` |
| Primary text | "Service work" heading `text-base font-semibold`; centre count `text-2xl font-semibold tabular-nums` |
| Secondary text | Reach caption; centre "open" `text-xs`; shares `text-xs text-muted-foreground` |
| Spacing | `gap-4`; rows `min-h-11` |
| Interactive states | Each of the four rows links to the Services list with that part's filters; "N due in 7 days" link (`max-md:py-3`); the ring's tooltip on hover and focus (`accessibilityLayer`) |
| Feedback | "No open service work." when there is none; counts and percentages in words beside the ring |
| Accent | Late `chart-4` (red), waiting `chart-3` (amber), in progress `chart-1` (blue), not started `chart-5` (grey), via `SERVICE_RING_CONFIG` and `SERVICE_RING_DOT` |

**Pattern notes:** Four parts in a fixed order: late, waiting for documents, in progress, not started. They add up to the open count. Takes `overview.serviceWork`. Do not add a fifth segment; "due in 7 days" is a link, not a slice.

### BillsComingUp

Files: `client/src/components/dashboard/BillsComingUp.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface`; rows `rounded-lg`, hover `bg-muted/50` |
| Primary text | Heading `text-base font-semibold`; client name `text-sm font-medium`; amount `text-sm font-medium tabular-nums` |
| Secondary text | "Due {short day}" `text-xs text-muted-foreground` |
| Spacing | `gap-3`; rows `min-h-11`, divided by `divide-border/60` |
| Interactive states | Each row opens its billing period; "See all" opens bills due in the next 30 days |
| Feedback | "No bills due in the next 30 days." when empty; a hidden company reads "Hidden company" |
| Accent | None |

**Pattern notes:** The next bills to fall due, earliest first (five at most). Each amount is the outstanding amount in the bill's own currency, never added across currencies.

### DashboardSkeleton

Files: `client/src/components/dashboard/DashboardSkeleton.tsx`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` for the panels; `Skeleton` blocks |
| Primary text | None |
| Secondary text | None |
| Spacing | Same grid as `DashboardView` (`gap-4 md:gap-6`) |
| Interactive states | None |
| Feedback | `role="status"`, `aria-busy="true"`, `aria-label="Loading the dashboard"` |
| Accent | None |

**Pattern notes:** Keep its shape in step with `DashboardView`: header, four card blocks, the desk, a chart and three side panels.

### PaymentsManagement (Payments received)

Files: `client/src/components/billing/PaymentsManagement.tsx`; page `client/src/app/(protected)/billing/payments/page.tsx` (title "Payments received")
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | List inside `ListPageLayout`; table as the other lists |
| Primary text | Amounts `MoneyValue`; totals line per currency from `/payments/summary` |
| Secondary text | Client, deal and owner in `text-xs` |
| Spacing | Toolbar `ListToolbar`; pagination `ListPagination` |
| Interactive states | Filters: Paid between (two `DatePicker`s), Currency (`MultiFilterSelect`), Owner (`OwnerFilterSelect`, shown only when the reach is wider than Own); `ActiveFilterChips`. A row opens its billing period, or its deal while the payment waits for a set-up. All filters are in the URL (`useUrlQuery`) |
| Feedback | Filter names from `useSelectedFilterNames`; totals are per currency |
| Accent | None |

**Pattern notes:** The list behind the dashboard's "Money received" figures. It uses the same where-clause as the summary, the card and the chart, so the counts agree. Its reach is the narrower of the Billing and Deals scopes. Linked from `/billing` as "Payments received"; it is not a nav item.

### useDashboardFocusRefetch

Files: `client/src/components/dashboard/useDashboardFocusRefetch.ts`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (hook, no markup) |
| Primary text | None |
| Secondary text | None |
| Spacing | Not applicable |
| Interactive states | Reacts to window focus and to the tab becoming visible |
| Feedback | Not applicable |
| Accent | None |

**Pattern notes:** `useDashboardFocusRefetch(loadedAt)` invalidates the `Dashboard` tag when the window regains focus or the tab is shown again, but not within `DASHBOARD_FOCUS_FLOOR_MS` (30 s) of the last successful load. It replaces plain `refetchOnFocus` for dashboard queries. There is no timer.

### Hooks: useStoredChoice and usePrefersReducedMotion

Files: `client/src/hooks/useStoredChoice.ts`, `client/src/hooks/usePrefersReducedMotion.ts`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (hooks, no markup) |
| Primary text | None |
| Secondary text | None |
| Spacing | Not applicable |
| Interactive states | `useStoredChoice<T>(key, allowed)` returns `{ stored, choose }` |
| Feedback | `usePrefersReducedMotion()` returns true when the reader asked for less motion |
| Accent | None |

**Pattern notes:** `useStoredChoice` remembers a choice on this device (localStorage). It falls back to the session when storage is blocked, and it returns null on the server and during hydration, so the first render matches the server. `usePrefersReducedMotion` returns false on the server and before hydration; pass it to each chart's `isAnimationActive`.

### lib/chart-colors.ts

Files: `client/src/lib/chart-colors.ts`
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (config only) |
| Primary text | Not applicable |
| Secondary text | Not applicable |
| Spacing | Not applicable |
| Interactive states | Not applicable |
| Feedback | Every series has a word label in its config, and the legend and tooltips use it |
| Accent | Six vibrant tokens in `globals.css`, in order (approved theme change, 2026-12-24): `--chart-1` blue, `--chart-2` emerald, `--chart-3` amber, `--chart-4` coral, `--chart-5` violet, `--chart-6` cyan |

**Pattern notes:** The only place chart colours are named. Exports `MONEY_CHART_CONFIG`, `DEAL_CHART_CONFIG`, `FUNNEL_CHART_CONFIG`, `SERVICE_RING_CONFIG`, and the decoration dots `SERVICE_RING_DOT` and `MONEY_DOT`. Do not use `--chart-n` anywhere else.

### Chart (shadcn, installed)

Files: `client/src/components/ui/chart.tsx` (added with the shadcn CLI; not edited)
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `ChartContainer` defaults; charts set `aspect-auto h-full w-full` |
| Primary text | None |
| Secondary text | `ChartTooltipContent` and `ChartLegendContent` text |
| Spacing | shadcn default |
| Interactive states | Tooltips on hover and focus (`accessibilityLayer` on each chart) |
| Feedback | Legends and tooltips give the series words |
| Accent | Series colours come from `var(--color-<key>)` set by the configs in `lib/chart-colors.ts` |

**Pattern notes:** Use only through the configs in `lib/chart-colors.ts`. Do not edit it. The install added only this file: recharts stays 3.11.3, and the CLI's recharts downgrade and `card.tsx` overwrite were not taken, awaiting the developer's confirmation.

### DeskRangePicker and useDeskRange

Files: `client/src/components/dashboard/DeskRange.tsx` (`useDeskRange(storageKey)`, `DeskRangePicker`, type `DeskRange`), `client/src/lib/desk-range.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Popover from an outline shadcn `Button`; exact classes in the file |
| Primary text | Chosen range label, `text-sm font-medium` |
| Secondary text | Preset names and day counts, `text-xs text-muted-foreground` |
| Spacing | See the file |
| Interactive states | Presets Today (default), Yesterday, This week, This month, Last month; custom from and to with `DatePicker`; the choice is remembered per tab through `useStoredChoice` under the `storageKey` each tab passes |
| Feedback | Custom ranges are limited to 366 days, the same limit the server applies |
| Accent | None |

**Pattern notes:** One `useDeskRange` per desk tab, each with its own storage key (Leads and Follow-ups). The range goes to the tab's data hook as `from` and `to`. It replaced the period buttons (A2.12). Do not add a second range control beside it.

### Staff table classes (staff-table.ts)

Files: `client/src/components/dashboard/staff-table.ts` (`STAFF_TABLE_WRAP`, `STAFF_HEAD_ROW`, `STAFF_HEAD`, `STAFF_ROW`, `STAFF_TOTAL_ROW`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wrap `overflow-x-auto rounded-xl bg-muted/20 ring-1 ring-foreground/5`; header row `border-border/40 bg-muted/50`; rows `border-border/40` |
| Primary text | Body cells at the default weight; totals row `font-medium` |
| Secondary text | Header cells `h-9 text-xs font-medium text-muted-foreground` |
| Spacing | Header `h-9`; the wrap scrolls sideways on phones |
| Interactive states | Row hover `hover:bg-muted/40`; totals row `border-0 bg-muted/60 font-medium hover:bg-muted/60` |
| Feedback | Zero counts are muted; late counts use `LATE_TEXT_CLASS` with the word "late" |
| Accent | None |

**Pattern notes:** Every dashboard staff table uses these constants (Leads by staff, Follow-ups by staff). Change the look here, not per table. This is the calmer version from A2.12 (muted header, soft dividers, totals row on a muted band). `STAFF_COLUMN_STATUS` in `client/src/lib/dashboard.ts` is a separate export.

### LeadsByStaff and LeadsByStaffTable

Files: `client/src/components/dashboard/LeadsByStaff.tsx` (`LeadsByStaff({ desk })`, the block that reads the desk range), `client/src/components/dashboard/LeadsByStaffTable.tsx` (`LeadsByStaffTable`, type `LeadsByStaffRow`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `STAFF_TABLE_WRAP` (see Staff table classes) |
| Primary text | Staff name; counts `tabular-nums` |
| Secondary text | Column headers (`STAFF_HEAD`); status dots in the header use the lead status colours through the existing lead status helpers |
| Spacing | Seven columns: Staff, Received, Tried to contact, Contacted, Qualified, Converted, Closed; on phones the middle columns scroll sideways |
| Interactive states | Each non-zero count links to the leads list with `owner`, the range in `added` and the `status` (Received has no status); the totals row links without `owner`. Names only, no emails or phones |
| Feedback | A one-line empty message for the range |
| Accent | Status dots only |

**Pattern notes:** Team and Company reach only; Own readers get no table. Reads `dashboard/leads-by-owner` with the desk range. Each link's list total must equal its count (checked by the 2026-12-24 parity run).

### FollowUpsByStaff

Files: `client/src/components/dashboard/FollowUpsByStaff.tsx` (`FollowUpsByStaff({ desk })`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `STAFF_TABLE_WRAP` |
| Primary text | Staff name |
| Secondary text | Column headers (`STAFF_HEAD`) |
| Spacing | Five columns: Staff, Due, Done, Open, Late |
| Interactive states | Due opens the follow-ups list with `view=ALL` and the range; Done `view=DONE`; Open `due=OPEN`; Late `due=LATE`; all with `due-between=<from>..<to>` |
| Feedback | Late counts in `LATE_TEXT_CLASS` with the word "late" |
| Accent | None |

**Pattern notes:** Team and Company reach only. Reads `dashboard/follow-ups-by-owner` with the desk range. Open counts follow-ups with status OPEN; late means open and due before now.

### MyRows (MyFollowUps, MyNewLeads, MyNextWork)

Files: `client/src/components/dashboard/MyRows.tsx` (`MyFollowUps`, `MyNewLeads`, `MyNextWork`); replaces `TodayList.tsx` (removed 2026-12-24)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Plain rows inside the tab; see the file |
| Primary text | Row title (follow-up, lead or work name) |
| Secondary text | Record name and due time; see the file |
| Spacing | Three rows at most each; see the file |
| Interactive states | Each row links to its record; "See all" links to the list |
| Feedback | One short line when there is nothing |
| Accent | See the file |

**Pattern notes:** The reader's own rows. `MyFollowUps`: follow-ups due today or late (Follow-ups tab). `MyNewLeads`: new leads to contact (Leads tab). `MyNextWork`: "Your next work" in the Service work card, shown only when there is some.

### OperationalOverview

Files: `client/src/components/dashboard/OperationalOverview.tsx` (`OperationalOverview({ data })`, takes the whole `Dashboard` payload)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | Each figure links to the list with the same filters |
| Feedback | See the file |
| Accent | See the file |

**Pattern notes:** Reads the `Dashboard` payload that `DashboardView` loads; add no new data here without a server figure behind it.

### MiniBar

Files: `client/src/components/dashboard/MiniBar.tsx` (`MiniBar`, type `MiniBarPart` = `{ value, accent }`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Thin track; see the file |
| Primary text | None |
| Secondary text | None |
| Spacing | Thin bar, one line high; see the file |
| Interactive states | None |
| Feedback | Parts sized by value |
| Accent | Part accents use the `Accent` names of `ACCENT_CHIP` in `lib/chart-colors.ts` |

**Pattern notes:** A thin stacked bar sized by value. Used for the count bars in the ranked rows (A2.11). Give it values from the server only.

### RankCard and PeriodSwitch

Files: `client/src/components/dashboard/RankCard.tsx` (`RankCard`, `PeriodSwitch<T>`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Card surface; see the file |
| Primary text | Card title |
| Secondary text | Period and currency notes; see the file |
| Spacing | See the file |
| Interactive states | `PeriodSwitch`: a generic period switch (This quarter, This year, and so on) |
| Feedback | Empty text per card; the card is hidden when the server returns `null` |
| Accent | None |

**Pattern notes:** The frame of the three ranking cards (A2.11): title, period switch, the ranked rows, and an empty state. Rank numbers come from the rows (`RankLists`).

### RankLists and RankingCards

Files: `client/src/components/dashboard/RankLists.tsx` (`SourceRows`, `TopClientsList`, `TopStaffList`, `CurrencyPicker`, `pickCurrency`, type `SourceRow`), `client/src/components/dashboard/RankingCards.tsx` (`LeadSourcesCard`, `TopClientsCard`, `TopStaffCard`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Inside `RankCard` |
| Primary text | Row name; amounts as server strings, `tabular-nums` |
| Secondary text | Counts and shares; see the file |
| Spacing | Ranked rows, most first; see the file |
| Interactive states | Rows link to the list with the same filters: leads by source; `/billing/payments?company=` for clients; `/billing/payments?owner=` for staff. `CurrencyPicker` appears when there is more than one currency |
| Feedback | Empty text per card; the staff change is an up or down arrow with words, never coloured good or bad |
| Accent | Thin source bars through `MiniBar` |

**Pattern notes:** Three cards in a row on desktop, one column on phones. Money is never added across currencies; `pickCurrency` chooses the one shown. Hidden when the server returns `null`.

### FunnelView and MoneyBars

Files: `client/src/components/dashboard/FunnelView.tsx` (`FunnelView`, type `FunnelViewData`), `client/src/components/dashboard/MoneyBars.tsx` (`MoneyBars`, type `MoneyBarsLinks`, helpers `monthEnd`, `shortNumber`, `monthLongLabel`, `monthShortLabel`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | Step or month labels; see the file |
| Secondary text | Text versions beside each chart |
| Spacing | See the file |
| Interactive states | Steps and months link as the charts do (`dashboardLinks`) |
| Feedback | Empty text from the chart |
| Accent | Chart colours through `lib/chart-colors.ts` |

**Pattern notes:** The drawing parts split out of `FunnelChart` and `MoneyChart` so the reports pages can reuse them (2026-12-24). Keep the text version next to each. Money is drawn one currency at a time.

### Bklit charts (vendored)

Files: `client/src/components/charts/`: `animation.ts`, `chart-center-typography.ts`, `chart-defs.ts`, `chart-formatters.ts`, `chart-reveal-clip.tsx`, `chart-stat-flow.tsx`, `decimate-time-series.ts`, `funnel-chart.tsx`, `motion-utils.ts`, `ring-center.tsx`, `ring-context.tsx`, `ring.tsx`, `ring-chart.tsx`, `static-chart-preview-context.tsx`, `use-enter-complete.ts`, `use-mount-progress.ts`, `use-scheduled-tooltip.ts` (17 files)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None of its own; the chart sits inside `ChartFrame` |
| Primary text | None |
| Secondary text | Tooltip and label text from the chart; see the file |
| Spacing | Fills the frame (`h-full w-full`) |
| Interactive states | Hover and focus tooltips (`use-scheduled-tooltip.ts`) |
| Feedback | Mount and enter animations (`use-mount-progress.ts`, `use-enter-complete.ts`); pass `usePrefersReducedMotion` to `isAnimationActive` |
| Accent | Colours come only from `lib/chart-colors.ts` (the six `--chart-n` tokens) |

**Pattern notes:** Vendored from the developer's vistamanage app (approved 2026-12-24); three files carry a one-line eslint-disable header. Packages added with it: `motion`, `@visx/group`, `@visx/responsive`, `@visx/shape`, `@number-flow/react` (approved and listed in `code-standards.md`). Do not edit these files to change one dashboard; compose new charts from them, wrapped in `ChartFrame`, with colours from the config in `lib/chart-colors.ts`.

### DateRangeFilter

Files: `client/src/components/common/DateRangeFilter.tsx` (`DateRangeFilter`, `readDateRange`, `writeDateRange`, `dateRangeText`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | A list filter control; see the file |
| Primary text | Chosen range text (`dateRangeText`) |
| Secondary text | Hint text; see the file |
| Spacing | Two `DatePicker` fields, from and to; see the file |
| Interactive states | Sets a range; an empty range writes no URL value (`writeDateRange` returns null) |
| Feedback | Plain words for an invalid range; see the file |
| Accent | None |

**Pattern notes:** The URL form is `from..to` (`readDateRange`, `writeDateRange`). Used by the list "between" filters: Added between (leads), Due between (follow-ups and service work), Closed between (deals) and the paid range on payments. Add a new "between" filter with this control, not a new one.

### Reports tabs, layout and index (components/reports)

Files: `client/src/components/reports/ReportsLayout.tsx` (`ReportsLayout`), `ReportsTabs.tsx` (`ReportsTabs`), `ReportsIndex.tsx` (`ReportsIndex`), `ReportSkeleton.tsx` (`ReportSkeleton({ label })`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | Page title from the route map (`getPageMeta`) |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | Tabs for Sales, Money and Service work; see the file |
| Feedback | `ReportSkeleton` while loading, with `aria-busy` |
| Accent | None |

**Pattern notes:** The shell for the Reports pages, opened from the Reports nav item (after Follow-ups). Each tab is one view component (see Report views).

### Report toolbar and period picker (components/reports)

Files: `client/src/components/reports/ReportFilters.tsx` (`ReportToolbar`), `client/src/components/reports/ReportPeriodPicker.tsx` (`ReportPeriodPicker`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | Period presets and a custom range (as the desk range picker); filters use the list filter controls |
| Feedback | See the file |
| Accent | None |

**Pattern notes:** Filters and the period sit above each report. Filter keys match the list pages the figures open, so a link's list shows the same total.

### Report parts (components/reports)

Files: `client/src/components/reports/ReportParts.tsx` (`ReportPanel`, `ReportHidden`, `ReportStatRow`, `ReportInexactNote`, `ReportStatus`, `periodMessageFrom`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ReportPanel` is the panel surface; see the file |
| Primary text | Panel titles; see the file |
| Secondary text | See the file |
| Spacing | `ReportStatRow` lays out the cards in a row; see the file |
| Interactive states | None of its own |
| Feedback | `ReportStatus` wraps loading and error states; `ReportInexactNote` shows when the server says the figures are not exact (`exact: false`); `periodMessageFrom` turns a bad-period error into plain words |
| Accent | None |

**Pattern notes:** `ReportStatRow` takes `StatCardSpec` cards, the same cards as the dashboard (`DashboardStatCard`).

### Report views (components/reports)

Files: `client/src/components/reports/SalesReportView.tsx` (`SalesReportView`), `MoneyReportView.tsx` (`MoneyReportView`), `ServiceWorkReportView.tsx` (`ServiceWorkReportView`), `ClosedDealsCard.tsx` (`ClosedDealsCard`), `AgeingChart.tsx` (`AgeingChart`), `WhoOwesMost.tsx` (`WhoOwesMost`), `ServiceWorkChart.tsx` (`ServiceWorkChart`), `ServiceOutcomeTable.tsx` (`ServiceOutcomeTable`). Data: `client/src/lib/reports.ts`, `client/src/store/api/reportsApi.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Panels from `ReportPanel`; tables use the staff table classes where they list staff |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | Figures and rows link to the list with the same filters (`ownerIds`, `exact`); see the file |
| Feedback | `ReportStatus` for loading and errors |
| Accent | Charts through `ChartFrame` and `lib/chart-colors.ts` |

**Pattern notes:** One view per Reports tab. Money is per currency. `WhoOwesMost` and `AgeingChart` use the billing late buckets (`LATE_1_30` to `LATE_OVER_90`). Each link must open a list with the same total.

### TaxInvoicesManagement

Files: `client/src/components/billing/TaxInvoicesManagement.tsx`; page `/billing/tax-invoices` (under Billing)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | Invoice number and client; see the file |
| Secondary text | Dates and VAT; see the file |
| Spacing | See the file |
| Interactive states | Filters as the Billing list; rows open the invoice's client; see the file |
| Feedback | Plain-word errors; see the file |
| Accent | None |

**Pattern notes:** The list of Tally tax invoices with a summary (`GET /tax-invoices` and `GET /tax-invoices/summary`). Reach needs the BILLING view. The client name uses `engagement.accountId`, as the list filter does. Money is net and VAT per currency, never added across currencies.

### GlobalSearchDialog

Files: `client/src/components/search/GlobalSearchDialog.tsx` (with `GlobalSearchButton.tsx` and `SearchResultRow.tsx` in the same folder; labels, icons and links in `client/src/lib/search.ts`; data from `client/src/store/api/searchApi.ts`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Command` (`ui/command.tsx`, cmdk) inside a dialog; not restated here, read the file |
| Primary text | Result titles; not restated here, read the file |
| Secondary text | Module label and detail line per result; not restated here, read the file |
| Spacing | Touch targets 44 px on phones |
| Interactive states | Ctrl/Cmd+K opens; results grouped per module; "See all" opens the module's list with `q`; on phones the dialog is full screen with Close at the bottom |
| Feedback | Skeleton while loading; error Alert with Retry; plain-word messages |
| Accent | Not restated here, read the file |

**Pattern notes:** The header command palette for global search (`GET /search`). A group appears only when the reader has that module's View, and each group follows the module's own scope, so the dialog never shows more than the module's list. The search button is `GlobalSearchButton`, and `ui/kbd.tsx` (shadcn, unedited) is the shortcut hint. Do not change the 2-character minimum or the 120-character maximum without changing the server rule too (`SEARCH_MIN_LENGTH` and `SEARCH_MAX_LENGTH` in `client/src/lib/constants.ts`). Do not put results outside `CommandList`; the loading and error states sit outside it.

### ExportButton

Files: `client/src/components/common/ExportButton.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Toolbar button; see the file |
| Primary text | Button label; see the file |
| Secondary text | None |
| Spacing | Sits in the list toolbar; see the file |
| Interactive states | Opens `ExportDialog` for the list; see the file |
| Feedback | Download errors through the dialog; see the file |
| Accent | None |

**Pattern notes:** One Export button in each list toolbar. It only opens the dialog; the server checks the Export and View rights and the list's scope. The selection path is the SelectionBar `onExport` action on Leads, Companies, Contacts and Deals (row ticking), which opens the same dialog with only the ticked rows.

### ExportDialog and ExportColumnChecklist

Files: `client/src/components/common/ExportDialog.tsx` (`ExportDialog`), `client/src/components/common/ExportColumnChecklist.tsx` (`ExportColumnChecklist`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Plain `DialogContent` (not `ScrollDialogContent`) so the footer stays pinned; see the file |
| Primary text | Dialog title; see the file |
| Secondary text | Live row count and the 10,000-row cap message; see the file |
| Spacing | Full screen on phones; see the file |
| Interactive states | Format (Excel default or CSV); all matching rows or only the ticked rows; editable filters pre-filled from the page; column checklist with All, None and Defaults |
| Feedback | Live count, debounced; plain-word cap message |
| Accent | None |

**Pattern notes:** The one export dialog for every list. Each list passes its own config (the `*-export.tsx` file in its area folder). Do not add a second export dialog. New list filters go into the shared filter fields (see "Shared list filter fields"), so the dialog's filters and the page's stay the same.

### ReportTableDownload

Files: `client/src/components/reports/ReportTableDownload.tsx` (`ReportTableDownload`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | None |
| Spacing | Sits with the report table; see the file |
| Interactive states | Downloads the table with the report's current period, filters and narrowing |
| Feedback | See the file |
| Accent | None |

**Pattern notes:** The download for each report table (Sales, Money with ageing, Service work). It calls `/reports/{sales,money,service-work}/export?table=...` and needs REPORTS export. The file keeps the same narrowing as the page, so the download matches the figures on screen.

### useExportDownload and useExportDialog

Files: `client/src/hooks/useExportDownload.ts` (`useExportDownload`), `client/src/hooks/useExportDialog.ts` (`useExportDialog`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (hooks) |
| Primary text | Not applicable |
| Secondary text | Not applicable |
| Spacing | Not applicable |
| Interactive states | `useExportDownload` runs the download; `useExportDialog` holds the dialog state |
| Feedback | Errors are passed to the dialog; see the file |
| Accent | Not applicable |

**Pattern notes:** The download mutation returns `{ url, fileName }`. Use these hooks for any new export; do not call the export endpoints directly from a component.

### Export data layer (lib and RTK Query)

Files: `client/src/lib/export.ts`, `client/src/lib/file-response.ts`, `client/src/store/api/exportEndpoints.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (no UI) |
| Primary text | Not applicable |
| Secondary text | Not applicable |
| Spacing | Not applicable |
| Interactive states | Not applicable |
| Feedback | Not applicable |
| Accent | Not applicable |

**Pattern notes:** `exportEndpoints.ts` holds the list export, count and report export endpoints. `export.ts` holds the shared export types and helpers; `file-response.ts` reads the file response. Keep one endpoint per list and report; the dialog and the report download both use them.

### Shared list filter fields (for list and export)

Files: each list's `client/src/components/<area>/<X>Filters.tsx`, which exports `<X>FilterFields`, `<x>ListApiParams(filters, search, sort)` and its sort list and parser. Billing adds `billing/PaymentFilters.tsx` and `billing/TaxInvoiceFilters.tsx`.
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | See the file |
| Feedback | See the file |
| Accent | None |

**Pattern notes:** The list page and the export read the same filter fields and build the same API params, so an export has the same rows as the list. Change a list's filters here only, never in a second copy for the export.

### ImportButton

Files: `client/src/components/imports/ImportButton.tsx` (`ImportButton`; `ImportFollower` in the same file)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Button variant="outline" size="sm"` |
| Primary text | "Import" label; below `sm` the label is `sr-only` and the button is icon only (`aria-label` "Import from a file") |
| Secondary text | None |
| Spacing | `max-md:h-11 max-sm:w-11` (44 px targets on phones); sits in the list toolbar |
| Interactive states | Opens `ImportDialog` for the entity. Shown only when the reader holds both `<module>.import` and `<module>.create` (two nested `PermissionGate`s) |
| Feedback | None of its own; the dialog and the follower report |
| Accent | None |

**Pattern notes:** One Import button per list that accepts imports (Leads, Companies, Contacts). When the dialog closes on a running import, `ImportFollower` keeps polling that job until it finishes, so the list refreshes at the end. Do not poll from the toolbar itself.

### ImportDialog

Files: `client/src/components/imports/ImportDialog.tsx` (`ImportDialog`), opened by `ImportButton`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wide plain `DialogContent`: `sm:max-w-2xl md:max-w-[min(72rem,calc(100vw-4rem))]`, max height `calc(100svh-2rem)`; full screen on phones (`max-md:inset-0 max-md:h-svh`, no radius); footer pinned |
| Primary text | Title "Import leads" (or companies, contacts); section titles `text-sm font-medium` |
| Secondary text | Description and per-entity notes `text-sm text-muted-foreground`; hints `text-xs text-muted-foreground` |
| Spacing | Header `px-6 pt-6 pb-4`; two panes from `lg` (`lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`, divider `lg:border-s`), each pane scrolls on its own; one scrolling column below `lg`; buttons `max-md:h-11` |
| Interactive states | Three steps in a `StepPath` (Choose file, Check, Import). File step: `ImportFileDrop`, `ImportTemplateMenu`, source for rows without one (`LeadSourceSelect`, leads only), owner (`OwnerSelect`, only with `<module>.assign`), duplicates (`ChoiceButtons`: Skip them or Add them anyway, leads only). Check step: figures, the column mapping and `ImportProblemsTable`. Import step: `ImportOutcomeSummary`, `ImportOutcomeProblems`, and Stop import with an `AlertDialog` confirmation |
| Feedback | Field errors with `role="alert"` and `aria-describedby`; file problem alert; "Checking the file…" in a `role="status"` line; "There are no rows ready to add…" when nothing is ready; primary button reads "Import N rows" and is disabled at 0 |
| Accent | None |

**Pattern notes:** The one import dialog for every entity; add an entity in `IMPORT_ENTITIES` (`client/src/lib/imports.ts`), not in the dialog. Closing is blocked while a request is on its way. Closing during a run leaves it running, shows a toast with an Open link to `/settings/imports?job=…`, and calls `onLeftRunning`. Show problems as row, column and message only; the server never sends a cell value, so do not add one. Layout follows the export dialog.

### ImportFigures

Files: `client/src/components/imports/ImportFigures.tsx` (`ImportFigures`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `rounded-xl bg-muted/40 p-4` (a `dl`) |
| Primary text | Value `text-lg font-semibold tabular-nums` |
| Secondary text | Label `text-xs text-muted-foreground` |
| Spacing | Grid `grid-cols-2 gap-x-6 gap-y-3`, `sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4` |
| Interactive states | None |
| Feedback | None |
| Accent | None |

**Pattern notes:** A quiet row of labelled counts (the check's Rows, Ready, Duplicates, Problems; the result's counts). Use it for any count row in a dialog. Numbers use the English thousands separator.

### ImportProblemsTable

Files: `client/src/components/imports/ImportProblemsTable.tsx` (`ImportProblemsTable`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `overflow-x-auto rounded-xl bg-muted/40`; row borders `border-border/60`, no row hover |
| Primary text | Message cell, default text, `wrap-anywhere` |
| Secondary text | "Whole row" `text-muted-foreground` when a problem has no column; truncation note `text-xs text-muted-foreground` |
| Spacing | Cells `py-2`; Row column `w-16 text-end tabular-nums` |
| Interactive states | None; scrolls inside its own pane |
| Feedback | Empty state "No problems found." in a muted panel; a "Duplicate" `Badge variant="secondary"` beside the message (text, not colour alone); note "Showing the first N…" when truncated |
| Accent | None |

**Pattern notes:** Shows row number, column and a plain message. Its caption is screen-reader only. The server never sends a cell value, so never add one here.

### ImportFileDrop and ImportTemplateMenu

Files: `client/src/components/imports/ImportFileDrop.tsx` (`ImportFileDrop`), `client/src/components/imports/ImportTemplateMenu.tsx` (`ImportTemplateMenu`); template download through `client/src/hooks/useImportTemplate.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | `ImportFileDrop` takes the chosen file, `onChoose`, `disabled` and `describedBy`; `ImportTemplateMenu` downloads a blank template for the entity as CSV or Excel |
| Feedback | The file problem (type, size) comes from `importFileProblem` in `lib/imports.ts` and is shown by the dialog; the server checks again |
| Accent | None |

**Pattern notes:** Keep file type and size limits in `lib/imports.ts` (`IMPORT_MAX_ROWS` and the file checks), never in a component.

### ImportStatusBadge

Files: `client/src/components/imports/ImportStatusBadge.tsx` (`ImportStatusBadge`); labels, variants and icons come from `IMPORT_STATUS` in `client/src/lib/imports.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Badge`, with the variant from `IMPORT_STATUS` |
| Primary text | The status label |
| Secondary text | Muted entries use `text-muted-foreground` |
| Spacing | Badge defaults; icon `data-icon="inline-start"` |
| Interactive states | None |
| Feedback | Word and icon, never colour alone; running states spin the icon with `motion-safe:animate-spin` |
| Accent | None |

**Pattern notes:** Use it for every import status (job list, job sheet, dialog). Add a status in `IMPORT_STATUS`, not in the badge.

### ImportsManagement, ImportJobTable and ImportJobSheet (Settings > Imports)

Files: `client/src/components/imports/ImportsManagement.tsx` (`ImportsManagement`), `ImportJobTable.tsx` (`ImportJobTable`), `ImportJobSheet.tsx` (`ImportJobSheet`); page `client/src/app/(protected)/settings/imports/`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the files |
| Primary text | See the files |
| Secondary text | See the files |
| Spacing | See the files |
| Interactive states | The page reads a job id from `?job=<id>` (the link the dialog's Open action uses). Own jobs show by default; others' jobs need IMPORTS view |
| Feedback | Statuses through `ImportStatusBadge` |
| Accent | None |

**Pattern notes:** The settings list of import jobs (the Imports tab in Settings). Reached with IMPORTS view. Do not change the `job` query key, because the dialog's Open link depends on it.

### ImportOutcome (ImportOutcomeSummary and ImportOutcomeProblems)

Files: `client/src/components/imports/ImportOutcome.tsx` (`ImportOutcomeSummary`, `ImportOutcomeProblems`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | See the file |
| Primary text | See the file |
| Secondary text | See the file |
| Spacing | See the file |
| Interactive states | `ImportOutcomeSummary` takes `timedOut` and `onFollowAgain`, so a slow import can be followed again |
| Feedback | Result counts through `ImportFigures`; problems through `ImportProblemsTable` |
| Accent | None |

**Pattern notes:** Shows a started import's result in the dialog's Import step. Reuse it rather than building a second result view.

### Import data layer (useImportJob, useImportTemplate, importsApi, lib/imports)

Files: `client/src/hooks/useImportJob.ts` (`useImportJob(id, seed)`), `client/src/hooks/useImportTemplate.ts`, `client/src/store/api/importsApi.ts`, `client/src/lib/imports.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not applicable (hooks and data) |
| Primary text | Not applicable |
| Secondary text | Not applicable |
| Spacing | Not applicable |
| Interactive states | `useImportJob` polls the job while it is active and stops when it finishes; the list queries are refreshed when it ends |
| Feedback | Errors reach the caller as API errors (`isApiError`) |
| Accent | Not applicable |

**Pattern notes:** `lib/imports.ts` holds `IMPORT_ENTITIES`, `IMPORT_STATUS`, `FORMAT_LABEL`, `IMPORT_MAX_ROWS`, `IMPORT_ERRORS_MAX`, `importFileProblem`, `isActiveImport` and `isFinishedImport`. Components read limits and labels from there; do not repeat them. Use `importsApi` and these hooks for any import screen; do not call the endpoints from a component.

### MoneyTabGate

Files: `client/src/components/reports/MoneyTabGate.tsx` (`MoneyTabGate`), using `visibleReportTabs` from `client/src/lib/reports.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None of its own |
| Primary text | None of its own; `AccessDenied` when shown instead |
| Secondary text | None |
| Spacing | None |
| Interactive states | None |
| Feedback | Shows `AccessDenied` to a reader without the Money tab |
| Accent | None |

**Pattern notes:** UX only. It hides the Money report from readers without BILLING Team or Company scope. The server (`canSeeMoneyReport` in `server/src/reports/report-scope.ts`) is the real check. Never rely on this gate alone, and use the same `visibleReportTabs` list for any other report tab gate.

### AuditLogManagement (Settings > Audit log)

Files: `client/src/components/audit/AuditLogManagement.tsx` (`AuditLogManagement`); page `client/src/app/(protected)/settings/audit-log/page.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` with `overflow-hidden p-0 sm:p-0`; toolbar and footer separated by `border-b` / `border-t border-border/60` |
| Primary text | Table rows (`AuditLogTable`) |
| Secondary text | "Without dates, the last 30 days are shown." `text-xs text-muted-foreground`; empty text "Nothing was recorded for these filters." |
| Spacing | Toolbar `px-4 py-2.5 lg:px-6`; footer `px-4 py-2 lg:px-6`; skeleton rows `gap-2` |
| Interactive states | Filters live in the URL (`dates`, `people`, `type`, `what`, `record`, `page`, `size`); `FilterPanelTrigger` and `FilterPanel`; `ActiveFilterChips` when the panel is closed; refresh; `ListPagination`; a page past the end moves to the last page |
| Feedback | Skeleton rows with `aria-busy` while loading; destructive `Alert` with Retry on failure; a 400 date error shows under the date filter with `role="alert"` |
| Accent | None |

**Pattern notes:** The Settings page for the audit log. It always shows the whole company (the server has no narrower scope for it) and is never exported. Build the filters from the shared list parts (`DateRangeFilter`, `MultiFilterSelect`, `ActiveFilterChips`), not new ones. "Show everything about this record" widens the dates to the last 12 months. Settings pages use `ContentSurface`, not `ListPageLayout`.

### AuditLogTable

Files: `client/src/components/audit/AuditLogTable.tsx` (`AuditLogTable`); labels, action text and links come from `client/src/lib/audit-log.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Focusable scroll region `overflow-x-auto` with `focus-visible:ring-2`; rows `border-border/60`, hover `bg-muted/40` |
| Primary text | When (`tabular-nums`, a text button); What (`font-medium`, truncated at `max-w-72`) |
| Secondary text | Who "System" and "(inactive)" in `text-muted-foreground`; Changes summary `text-muted-foreground` |
| Spacing | Rows `h-12`; cells `py-1` (`py-0` for When and Record); phones `max-md:[&_td]:py-3`; TABLE_HEAD / EDGE classes from `SortHead` |
| Interactive states | Clicking a row or its When button opens `AuditEntryDialog`; an "Open" ghost button goes to the record when `auditRecordHref` has a page; phones get 44 px targets (`max-md:h-11`, `max-md:min-h-11`) |
| Feedback | None of its own; the parent shows loading and errors |
| Accent | None |

**Pattern notes:** A dense, full-width table of audit rows, with the same header classes as the other lists. It shows no field values; those belong in `AuditEntryDialog`. Do not add values or edit controls to this table.

### AuditEntryDialog

Files: `client/src/components/audit/AuditEntryDialog.tsx` (`AuditEntryDialog`, with the internal `AuditValueView`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Wide `DialogContent` (`sm:max-w-2xl`, `md:max-w-[min(64rem,calc(100vw-4rem))]`, height capped at `100svh-2rem`); details panel `rounded-xl bg-muted/40`; footer `border-t border-border/60`; full screen on phones (`max-md:inset-0 max-md:h-svh`) |
| Primary text | Action label as the title (`DialogTitle`); field and values in the table |
| Secondary text | Who, When, Record and Record id in a `dl`; "This entry has no field values." when empty; "Show details" for nested values |
| Spacing | Header `px-6 pt-6 pb-4 pe-14`; body `gap-5 px-6 pb-4`; footer `px-6 py-4` |
| Interactive states | Copy record id (`aria-label="Copy record id"`); "Show everything about this record"; a Collapsible "Show details" for JSON values; "Open" links for the record and for changed fields that name a record; Close |
| Feedback | Toast "Record id copied", or an error toast when the clipboard fails |
| Accent | None |

**Pattern notes:** The wide dialog that shows one audit entry: Field, Before and After side by side. Use it for any "what changed" view of a record, not a Sheet. Values are shown as stored and this dialog never edits. People are named from the list response's `people` map (inactive people are suffixed). Keep the footer pinned and the height capped.

### NeedsAssigningBadge

Files: `client/src/components/leads/NeedsAssigningBadge.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `Badge variant="outline"`; no fill |
| Primary text | "Needs assigning" (inherited badge text) |
| Secondary text | None |
| Spacing | `h-5 gap-1 px-2`; icon beside the words |
| Interactive states | None (display only) |
| Feedback | `UserAdd01Icon` (Hugeicons) with the words, so colour is not the signal |
| Accent | None |

**Pattern notes:** Marks an automatic lead that waits with its holding person until a manager or admin assigns it. Used on the lead list, the board card and the lead header. Do not use the due-today token for it (review fix, 2026-12-24).

### IntegrationStatusBadge

Files: `client/src/components/integrations/IntegrationStatusBadge.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Badge variants: `default` (Connected), `destructive` (Needs attention), `secondary` (Not connected), `outline` (Not set up on the server) |
| Primary text | Badge label |
| Secondary text | None |
| Spacing | `h-6 gap-1.5 px-2.5` |
| Interactive states | None |
| Feedback | Icon per state (CheckmarkCircle02, Alert02, Circle, Settings02) with the label |
| Accent | Connected uses the primary fill |

**Pattern notes:** Connection state for one integration on `/settings/integrations`. The state comes from `IntegrationBadgeState` in `client/src/lib/integrations.ts`. Always show the words with the icon.

### MetaEventStatusBadge

Files: `client/src/components/integrations/MetaEventStatusBadge.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Badge variants: `default` (Added), `secondary` (Waiting), `outline` (Skipped), `destructive` (Failed); Test badge `outline` |
| Primary text | Status label from `META_EVENT_STATUS_LABEL` |
| Secondary text | None |
| Spacing | `h-6 gap-1.5 px-2.5`; `inline-flex flex-wrap gap-1.5` wrapper |
| Interactive states | None (the Retry button sits beside it in the events list) |
| Feedback | Icon per status (CheckmarkCircle02, Clock01, Cancel01, Alert02) with the label |
| Accent | None |

**Pattern notes:** One row status for a Meta lead event. `isTest` adds a Test badge beside it for test leads. Do not invent new status colours.

### MetaFormSettingsDialog

Files: `client/src/components/integrations/MetaFormSettingsDialog.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `DialogContent` with `showCloseButton={false}`, `sm:max-w-2xl md:max-w-[min(72rem,calc(100vw-4rem))]`, grid rows `auto / minmax(0,1fr) / auto`, `p-0`; full screen on phones (`max-md:inset-0 max-md:h-svh`). Two panes from `lg`: `lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]`, a `lg:border-s` divider |
| Primary text | Title is the form name; description "Choose how leads from this form come in and where each answer goes." |
| Secondary text | Hints `text-sm text-muted-foreground` (holding person, answers going to What they need); field type `text-xs text-muted-foreground` |
| Spacing | Body `gap-6`, panes `gap-4`; footer `border-t border-border/60 px-6 py-4` |
| Interactive states | Receive switch, Lead source (`OptionSelect`), Holding person (`OwnerSelect`, LEADS), one `OptionSelect` per form question. Footer: Cancel `outline`, Save `default` ("Saving…"); `max-md:h-11` on each button |
| Feedback | Field errors `text-sm text-destructive` with `role="alert"` and `aria-invalid`; a polite live region holds a destructive Alert for "This form changed on Facebook" (with Refresh forms) or a general failure. Save is disabled until something changes |
| Accent | Save is the primary button |

**Pattern notes:** Settings of one Facebook lead form, in the wide two-pane dialog like `ExportDialog`. The footer stays pinned. Save is refused locally when a holding person is missing (while enabled) or the field map has a problem (`mappingProblem`), and the server errors are placed on the matching field. The body mounts only while open, so each opening starts from the saved form.

### LegalDocument

Files: `client/src/components/legal/LegalDocument.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (the `(legal)` layout supplies the surface) |
| Primary text | `h1` `text-3xl font-semibold tracking-tight`; section `h2` `text-xl font-semibold`; body `text-base leading-7` |
| Secondary text | Summary and effective line `text-muted-foreground` ("Draft, not yet in effect" while draft); draft note `text-sm text-muted-foreground` |
| Spacing | Article `grid gap-8`; header and sections `grid gap-3`; lists `space-y-1.5 ps-6` |
| Interactive states | None |
| Feedback | Draft banner (LegalDraftBanner) while the text is a draft; per-section draft note in a `bg-muted` block, hidden in print |
| Accent | None |

**Pattern notes:** Lays out a structured legal text (`LegalText` from `client/src/lib/legal/legal-document.ts`): the title, summary, effective line, numbered sections, and the contact block where a section asks for it. `children` go after the sections (the deletion form and the Meta status). Do not hard-code legal wording in components.

### LegalDraftBanner

Files: `client/src/components/legal/LegalDraftBanner.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `Alert role="note"`; `print:border print:bg-transparent` |
| Primary text | "Draft" in medium weight, then the sentence with the firm's legal name |
| Secondary text | Alert description |
| Spacing | Alert defaults |
| Interactive states | None |
| Feedback | Shown only while `isLegalDraft()` is true (`LEGAL_TEXT_STATUS`) |
| Accent | None |

**Pattern notes:** Appears on every legal page until the firm approves the text. Remove it only by changing `LEGAL_TEXT_STATUS`, never by hiding it in one page.

### LegalContactBlock

Files: `client/src/components/legal/LegalContactBlock.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Legal name `font-medium`; address lines `text-base leading-7`, in `<address class="not-italic">` |
| Secondary text | Loading skeletons (`Skeleton h-5`); load failure as `text-sm text-muted-foreground` with `role="status"` |
| Spacing | `grid gap-1` (loading `grid gap-2`) |
| Interactive states | Mail and tel links `text-primary underline-offset-4 hover:underline print:text-foreground`; the phone is `dir="ltr"` |
| Feedback | `aria-busy` skeleton while loading; a plain message on error |
| Accent | Links use the primary text colour |

**Pattern notes:** The firm's contact details from `GET /public/legal-entity`, set in Settings > Company. The privacy email is shown first, and the general email only when it differs. Keep the page readable when the details cannot be loaded.

### LegalNavLinks

Files: `client/src/components/legal/LegalNavLinks.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | None |
| Secondary text | Links and separators `text-xs text-muted-foreground`; hover `text-foreground` |
| Spacing | List `flex flex-wrap gap-x-2 gap-y-1`; links `inline-flex min-h-6`, `max-md:min-h-11` |
| Interactive states | Underline on hover; focus ring `focus-visible:ring-2 focus-visible:ring-ring` |
| Feedback | None |
| Accent | None |

**Pattern notes:** Privacy policy, Terms of service and Delete my data links. `only` limits the set (the sign-in page and the quotation layout show the first two). Hidden in print. Do not add app navigation here.

### LegalFooterName

Files: `client/src/components/legal/LegalFooterName.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None |
| Primary text | Inherited from the footer (`text-xs text-muted-foreground`) |
| Secondary text | None |
| Spacing | None |
| Interactive states | None |
| Feedback | Renders nothing while loading or if the legal entity cannot be loaded |
| Accent | None |

**Pattern notes:** The firm's legal name in the `(legal)` footer, from the same public legal-entity query as LegalContactBlock.

### DataDeletionRequest

Files: `client/src/components/legal/DataDeletionRequest.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Section `grid gap-4 rounded-2xl bg-muted/40 p-4 sm:p-6`; hidden in print |
| Primary text | Heading "Ask us to delete your data" `text-xl font-semibold tracking-tight`; intro `text-sm text-muted-foreground` |
| Secondary text | Field errors `text-sm text-destructive`; the not-set-up note `text-sm text-muted-foreground` |
| Spacing | Form `grid gap-4`; each field `grid gap-1.5` |
| Interactive states | Full name, Email, Phone (`PhoneInput`), Company (optional), Anything that helps (Textarea, 2,000 characters), an understanding checkbox. Prepare email (submit, `max-md:h-11`) and Copy text (`outline`, `max-md:h-11`) |
| Feedback | Errors with `role="alert"`, linked by `aria-invalid` and `aria-describedby`; a toast "Copied" or an error toast; a status line when no contact email is set |
| Accent | Prepare email is the primary button |

**Pattern notes:** Prepares a `mailto:` email to the firm's privacy contact, or copies the same text. Nothing is sent to the server and nothing is stored (plan 28 Q23). Both buttons use one `requestText` so the copy matches the email. Do not add a server call here.

### MetaDeletionStatus

Files: `client/src/components/legal/MetaDeletionStatus.tsx`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Section `grid gap-3 rounded-2xl bg-muted/40 p-4 sm:p-6`; the not-found state is an `Alert` |
| Primary text | Heading "Your Facebook deletion request" `text-xl font-semibold tracking-tight`; status lines `text-base leading-7` |
| Secondary text | The note about lead records `text-sm text-muted-foreground` |
| Spacing | `grid gap-1` for the status |
| Interactive states | None |
| Feedback | Skeleton `aria-busy` while loading; `Alert` "We could not find this request" for a bad or unknown code; `role="status"` on the result |
| Accent | None |

**Pattern notes:** Shows the status of a request Meta passed on, from `/data-deletion?code=...` (16 letters and digits). Renders nothing without a code. Leads are our enquiry records, not data about the Facebook account holder, so the note says they are not deleted.

### (legal) route layout

Files: `client/src/app/(legal)/layout.tsx` (pages: `privacy-policy`, `terms-of-service`, `data-deletion`)
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Page `bg-background text-foreground`; header and footer `border-b` / `border-t border-border/60` |
| Primary text | `BrandMark` in the header; the page `h1` is set by LegalDocument |
| Secondary text | Footer `text-xs text-muted-foreground` |
| Spacing | Content column `max-w-3xl`, `px-4 py-10 sm:px-6`; header and footer `py-3` / `py-6` |
| Interactive states | Brand link to `/login` (`aria-label="Vista CRM sign-in"`); LegalNavLinks in the header and footer |
| Feedback | None |
| Accent | None |

**Pattern notes:** Public legal pages with no sign-in, no app navigation and no staff data. Keep this layout free of anything from `(protected)`. Metadata: indexable, `referrer: no-referrer`, because Meta asks for the privacy policy link. Print hides the chrome.

### useStartMetaConnect

Files: `client/src/hooks/useStartMetaConnect.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Not a visual; the caller owns the button |
| Primary text | None |
| Secondary text | None |
| Spacing | None |
| Interactive states | Returns `{ start, starting, error, clearError }`. `starting` stays true after the browser is sent away, so the button cannot be pressed twice |
| Feedback | `error` from `isApiError`, or "Something went wrong. Try again." |
| Accent | None |

**Pattern notes:** Asks the server for a one-use Facebook sign-in link, then sends this same tab to it (plan 28 Q10). Used by Connect and Reconnect. Facebook returns the person to `/settings/integrations/meta/callback`.

### COMPANY_ONLY_ACTIONS and isCompanyOnlyModule

Files: `client/src/lib/permission-modules.ts`
Last updated: 2026-12-24

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (data only) |
| Primary text | None |
| Secondary text | None |
| Spacing | None |
| Interactive states | None |
| Feedback | The permission matrix shows only the allowed actions and "Whole company" for these modules |
| Accent | None |

**Pattern notes:** Maps modules that are always company-wide to the actions they allow: AUDIT_LOG is view only; INTEGRATIONS is view and configure. `isCompanyOnlyModule` tells `PermissionMatrixTable` which modules to lock to Company scope (it also sets the scope in `permission-modules.ts`). Replaces `VIEW_ONLY_COMPANY_MODULES`, which is gone from the client. Keep the server rule in step with this list; the server refuses other actions for AUDIT_LOG (see `RolesService`).

### UserAvatar

Files: `client/src/components/common/UserAvatar.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Avatar` (round). The picture is `AvatarImage`; the initials are `AvatarFallback` |
| Primary text | Initials from `lib/initials` when there is no picture |
| Secondary text | None |
| Spacing | `size` is the shadcn Avatar size: `sm`, `default`, `lg`. `xl` uses `lg` with `size-24` on the root and `text-2xl font-medium` on the initials (size only; the shape does not change) |
| Interactive states | None (not a control) |
| Feedback | A missing or failed picture shows the initials, with no message |
| Accent | None |

**Pattern notes:** A person's picture or initials. Props: `person: { name, avatar? }`, `size`, `decorative`. `decorative` sets `aria-hidden` when the name is shown next to it; otherwise the image `alt` is the name. The picture URL comes from `useUserAvatarContentQuery(avatar.id)`, which is skipped without an id. In lists and headers use `PersonChip`, which wraps this. Do not add a second avatar component.

### PersonChip

Files: `client/src/components/common/PersonChip.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (inline) |
| Primary text | Name in a `truncate` span |
| Secondary text | " (inactive)" in `text-muted-foreground`, when `isActive` is false |
| Spacing | `flex min-w-0 items-center gap-1.5`; the picture is `UserAvatar` at `sm` |
| Interactive states | None; `title` shows the full name |
| Feedback | The inactive suffix only |
| Accent | None |

**Pattern notes:** A small picture and a name on one line, so a dense list row keeps its height (`h-10`). Used by `ServiceAssignee` (the look stays as it was) and by the owner and assignee columns and record headers in plan 28d section 6.5. The surfaces still without a picture are listed in `progress-tracker.md` (2026-12-25 Feature 28d). Do not add a second person-with-picture component.

### AvatarField

Files: `client/src/components/profile/AvatarField.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None of its own; the preview is `UserAvatar` (`lg` or `xl`) |
| Primary text | Buttons "Upload picture" or "Replace picture" (`outline`) and "Remove" (`ghost`, `text-destructive`) |
| Secondary text | "PNG, JPEG or WebP. You can move and zoom it before saving." `text-xs text-muted-foreground` |
| Spacing | `flex flex-col gap-4 sm:flex-row sm:items-center`; `stacked` gives `flex-col items-start`. Buttons `flex flex-wrap gap-2` |
| Interactive states | The file input is visually hidden (`sr-only`, not in the tab order) and opened by the Upload button. Buttons are disabled while busy. Remove opens an `AlertDialog` ("Remove the picture?") |
| Feedback | `Progress` "Uploading" while the upload runs (not while the crop dialog is open); server messages in `role="alert"`; toasts "Picture saved" and "Picture removed" |
| Accent | None |

**Pattern notes:** Shared by `/profile` and the admin edit dialog. Props: `person`, `onUpload(file, progressKey)`, `onRemove()`, `disabled`, `size` (`lg` or `xl`), `idPrefix`, `stacked`. The caller decides whose picture it is, and `onUpload` and `onRemove` must throw when the server refuses; the field shows the message. Choosing a file opens `AvatarCropDialog`, and saving there uploads at once (not with a form's Save). The client checks type and size only to give a quick message (`checkAvatarSource`); the server decides. Progress comes from `registerUploadProgress` in `lib/upload-fetch.ts`.

### AvatarCropDialog

Files: `client/src/components/profile/AvatarCropDialog.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Dialog` `sm:max-w-lg`. Stage: 280 px square, `rounded-2xl bg-muted`, `touch-action: none`. Round mask: `rounded-full ring-2 ring-primary` with the area outside dimmed |
| Primary text | Title "Position your picture" (`DialogTitle`) |
| Secondary text | Description: the file name and size, then "Drag to move and use the slider to zoom."; the label "Zoom" |
| Spacing | Content `flex flex-col items-center gap-4`; the zoom slider `grid max-w-xs` |
| Interactive states | Drag (pointer events) or arrow keys move by 12 px; `+` and `-` zoom by 0.25; the `Slider` runs from 1x to 4x (step 0.05). Cancel (`secondary`) and "Save picture" (primary) are disabled while busy. Closing is blocked while busy |
| Feedback | Errors in `role="alert"` `text-sm text-destructive`; "Saving…" while saving |
| Accent | Primary save button; the ring is `ring-primary` |

**Pattern notes:** Positions a picture in a round frame and makes a square JPEG in the browser (canvas, 512 px, quality 0.92, file name `avatar.jpg`, white behind transparent pixels). No library. The server centre-crops and re-encodes again, so this step is for the user's choice, not for the stored result. Do not reuse it for non-square outputs. Uses the shadcn `Slider` (below).

### EmailSignatureField

Files: `client/src/components/profile/EmailSignatureField.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | The preview is `rounded-xl bg-muted/40 p-4 text-sm`; the editor has no surface of its own |
| Primary text | Label "Signature"; the preview's sign-off and signature in `whitespace-pre-line text-sm` |
| Secondary text | Help text `text-xs text-muted-foreground`; counter "N / 500 characters · N / 8 lines" `text-xs` |
| Spacing | Grid `gap-6`. `split` uses `xl:grid-cols-2` (editor left, preview right); `stacked` is one column |
| Interactive states | `Textarea` `min-h-40`, `aria-invalid` over a limit. "Save signature" (primary; disabled unless changed and valid) and "Clear" (ghost). Both hidden with `showSave={false}` |
| Feedback | The counter turns `text-destructive` with `role="alert"` over 500 characters or 8 lines; a server error in `role="alert"`; "No signature yet" in muted text in the preview |
| Accent | Save is the primary button |

**Pattern notes:** Plain-text signature, at most 500 characters and 8 lines. `normalizeSignature` (from `lib/email-signature`) cleans the text the same way the server does, and `onSave` gets the cleaned text or null. The preview shows "Kind regards," and the sender's name above the signature, as the email will. Never render the signature as HTML. The admin edit dialog uses `showSave={false}` with `onDraftChange`, so its one Save covers name, email and signature.

### YourSignatureBlock

Files: `client/src/components/profile/YourSignatureBlock.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | The signature sits on `rounded-xl bg-muted/40 p-3`. Renders nothing until the profile loads |
| Primary text | "Your signature" `text-sm font-medium` |
| Secondary text | "No email signature. Add one in your profile." `text-sm text-muted-foreground` |
| Spacing | `grid gap-1.5`; the heading row is `justify-between` |
| Interactive states | "Change in your profile" link to `/profile#signature`, opened in a new tab (`rel="noopener noreferrer"`); `text-xs text-primary` |
| Feedback | Renders nothing while the profile loads or fails, so a send is never blocked |
| Accent | The link is `text-primary` |

**Pattern notes:** Read-only, shown under the message in the send dialogs (plan 28d 6.4). The server reads the signature from the database at send time, so the dialog never sends it. Do not add an editor here.

### UserEditDialog

Files: `client/src/components/users/UserEditDialog.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ScrollDialogContent`, `sm:max-w-4xl`, pinned footer. Left column 18rem: `AvatarField`. Right: the Name and Email form and `EmailSignatureField layout="stacked"` |
| Primary text | Title "Edit {name}" |
| Secondary text | Field help text from the form |
| Spacing | Two panes side by side on wide screens; stacks on phones (plan 28d 6.4) |
| Interactive states | One Save sends only the changed fields (name, email, signature). The picture saves on its own through `uploadUserAvatar` and `removeUserAvatar` |
| Feedback | Save is blocked while the signature is over a limit, and the signature error shows inline |
| Accent | Save is the primary button |

**Pattern notes:** Opened from "Edit details" only when the row's `actions.editDetails` is set. The wide two-pane layout follows the wide-dialog rule (many fields, use the width). Whether the Super Admin row offers the action is not checked (plan 28d section 8 step 10 is untested).

### Slider (shadcn)

Files: `client/src/components/ui/slider.tsx` (added with the shadcn CLI; no edits reported)
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn default |
| Primary text | None |
| Secondary text | None |
| Spacing | Caller sets the width (`max-w-xs` in the crop dialog) |
| Interactive states | shadcn defaults; the caller uses `disabled` while busy |
| Feedback | None |
| Accent | shadcn default |

**Pattern notes:** First use is the zoom in `AvatarCropDialog`. Label it with `aria-labelledby` pointing at a visible `Label`. Do not edit `components/ui/*`.

### LiveNotifications

Files: `client/src/components/notifications/LiveNotifications.tsx` (wraps the content in `client/src/components/layout/AppShell.tsx`)
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None; renders its children only |
| Primary text | None |
| Secondary text | None |
| Spacing | None |
| Interactive states | None; exposes `useLiveStatus()` (connecting, connected, offline) and `useCloseLive()` |
| Feedback | Writes to the RTK Query cache, so the bell and lists update at once; a console warning if push sync fails |
| Accent | None |

**Pattern notes:** Keeps one Socket.IO connection while someone is signed in (the server namespace is `/notifications`). It writes incoming notices into the cache (`getUnreadNotifications`, `listNotifications`, and the `Notification` list tag; lead notices also invalidate `Lead` and `Dashboard`) and holds no server data in a slice. It also syncs this browser's push registration once per page load and opens a link when a system notification is clicked in an open tab. The toast for a new notice is in `NotificationBell`, not here. Do not open a second socket; `useSignOut` calls `useCloseLive()` before the sign-out request.

### NotificationSettings

Files: `client/src/components/notifications/NotificationSettings.tsx` (on `/profile`, anchor `id="notifications"`)
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` with `id="notifications" className="scroll-mt-20"` |
| Primary text | Panel heading `text-base font-semibold`; block titles `text-sm font-semibold` |
| Secondary text | Intro and block hints `text-sm text-muted-foreground` |
| Spacing | Two columns `grid gap-6 lg:grid-cols-2`; left column `gap-6`; each block `gap-3` |
| Interactive states | None on the panel; the children carry their own |
| Feedback | None on the panel; children show their own states |
| Accent | None |

**Pattern notes:** Three blocks: "This device" (`PushDeviceSwitch`), "Your devices" (`PushDeviceList`) and "Which notices" (`NotificationKindTable`). Keep the `id="notifications"` anchor; it is the target of `/profile#notifications`. Stacks to one column below `lg`. The `Block` helper is local to this file.

### PushDeviceSwitch

Files: `client/src/components/notifications/PushDeviceSwitch.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | None (sits in the panel) |
| Primary text | `Label text-sm font-medium` "Push on this device" |
| Secondary text | Status note `text-sm text-muted-foreground` (linked with `aria-describedby`) |
| Spacing | `flex flex-col gap-3`; switch row `flex items-start gap-3`, switch `mt-1` |
| Interactive states | shadcn `Switch` (`id="push-this-device"`), disabled while busy or when push cannot work here; "Send a test" is `secondary` `Button`, shown only when on |
| Feedback | Note states the cause (iPhone and iPad need the Home Screen, unsupported browser, not set up on the server, blocked in the browser settings); failures in `role="alert"` `text-destructive` and a sonner `toast.error` |
| Accent | shadcn `Switch` default; no custom colour |

**Pattern notes:** Push on or off for this browser. Turning it on asks the browser for permission, so the call must start straight from the click. The state and the subscription logic are in `usePushDevice` (`client/src/hooks/usePushDevice.ts`); keep them there. Used only by `NotificationSettings`.

### PushDeviceList

Files: `client/src/components/notifications/PushDeviceList.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table` (no extra surface) |
| Primary text | Device label `font-medium` |
| Secondary text | Added and last-delivered times `text-muted-foreground`; "Push is not on for any device." `text-sm text-muted-foreground` |
| Spacing | Table defaults; Actions column `w-24 text-end` |
| Interactive states | "Remove" is `ghost sm` per row; confirmation in an `AlertDialog`; busy disables Cancel and Remove |
| Feedback | "This device" `secondary` Badge; "Not delivering" `outline` Badge; load failure in a destructive `Alert` with Retry; `Skeleton h-9` rows while loading; sonner toast on remove |
| Accent | `secondary` Badge on this device's row |

**Pattern notes:** The person's own push devices. Removing this browser's own row calls `turnOff`, which unsubscribes the browser and deletes the row. Removing another browser's row only deletes it, and that browser may register again on its next load (plan 28c 6.6). Times use the company time zone (`useCompanyTimeZone`, `formatNotificationTime`).

### NotificationKindTable

Files: `client/src/components/notifications/NotificationKindTable.tsx`
Last updated: 2026-12-25

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | shadcn `Table`; group rows `bg-muted/40 hover:bg-muted/40` |
| Primary text | Notice label (`NOTIFICATION_KIND_LABELS`) |
| Secondary text | Group title `text-xs font-medium uppercase tracking-wide text-muted-foreground`; pop-up note `text-sm text-muted-foreground` |
| Spacing | Switch columns `w-20 text-center`; pop-up block `flex items-start gap-3` |
| Interactive states | One shadcn `Switch` for Bell and one for Push per kind, each saved at once and disabled while its own save runs; a bell the bell cannot lose is on and disabled, with the tooltip "Always shown"; the pop-up switch is stored on this device |
| Feedback | Failed save shows a sonner `toast.error`; `Skeleton h-9` rows while loading; load failure in a destructive `Alert` with Retry |
| Accent | shadcn `Switch` default |

**Pattern notes:** The notice settings grid, grouped by `PREFERENCE_GROUPS` and filtered by `kindApplies(me, kind)`, so a person only sees kinds that reach them. Labels and groups come from `client/src/lib/notifications.ts`; change them there. The pop-up choice (`notifications.popups`, `useStoredChoice`) is saved on this device only, not on the server. Used only by `NotificationSettings`.

## Planned patterns (register when built)

- `StatusBadge` — maps lead/deal/task state to `status-*` tokens
- `QuickLogDialog` — log call / meeting / note + optional follow-up task

## Removed

Entries for code that was deleted. Kept so nobody rebuilds them without reading why they went.

### KpiCard (removed 2026-12-23)

Files: was `client/src/components/dashboard/KpiCard.tsx`, deleted in feature 26 Part A2. Replaced by `DashboardStatCard`.
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | Whole tile was a Next `Link`; `rounded-xl`, `p-5`, hover `hover:bg-muted/50`; no border |
| Primary text | Figure `text-2xl font-semibold tabular-nums` |
| Secondary text | Label `text-sm text-muted-foreground` |
| Spacing | `min-h-11` (44 px target on phones) |
| Interactive states | The whole tile was a link; hover tint as above |
| Feedback | Late state: figure coloured with `LATE_TEXT_CLASS` (`text-destructive`), plus an icon and the word "late" |
| Accent | None |

**Pattern notes (as written):** One card per number, always linking to the list that shows the same rows. Do not colour a figure red without the icon and the word.

### DashboardSection (removed 2026-12-23)

Files: was `client/src/components/dashboard/DashboardSection.tsx`, deleted in feature 26 Part A2. Its tile grid was the only user of `KpiCard`; the page now uses `DashboardView` with the entries above.
Last updated: 2026-12-23

| Property | Class / primitive |
| --- | --- |
| Background / border / radius | `ContentSurface` (the panel) |
| Primary text | Section heading |
| Secondary text | Reach caption (`REACH_LABEL` from `lib/dashboard.ts`) |
| Spacing | Grid `grid-cols-2 md:grid-cols-3 xl:grid-cols-4` of `KpiCard` |
| Interactive states | None on the section itself; the cards were links |
| Feedback | Skeleton while loading |
| Accent | None |

**Pattern notes (as written):** One section per area. Sections the reader may not see were not rendered (the server returned `null`).

### QuickActions (removed 2026-12-24)

Files: was `client/src/components/dashboard/QuickActions.tsx`, removed in the 2026-12-24 dashboard rework (feature 26 A2.12). The side column no longer has shortcuts.
Last updated: 2026-12-24

**Pattern notes (as written, before removal):** Each shortcut used the same rights as the real control, and the API enforced them. Collect a payment also needed Billing create and the waiting-payments section. Its layout was an outline button grid with at most four shortcuts.

### TodayList (removed 2026-12-24)

Files: was `client/src/components/dashboard/TodayList.tsx` (renamed to `MyRows.tsx` in git). The Today tab is replaced by the Leads and Follow-ups tabs, which use `MyRows`.
Last updated: 2026-12-24

**Pattern notes (as written):** The Today tab's own rows and groups. See the Operations desk entry for what replaced it.

### ForecastChart (dropped, never built)

Planned in the first registry list. Dropped by the plan 26 decision (2026-12-23): the open deals by stage table and bars (see "Dashboard charts") are used instead.
