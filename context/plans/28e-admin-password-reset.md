# Feature 28e: Admin password reset

Requested by the developer on 2026-12-25 and listed in `build-plan.md` as 28e (not started). Modelled on vistahr's `EmployeeAccountActions` ("Send password reset link" and "Set password manually"), rebuilt on this app's users-module rules. Plan 04 left this out on purpose (plan 04, Q12: "No admin-triggered reset for active users in 04"); this feature adds it.

Developer decisions this plan is built on (2026-12-25):

- Each row in `/settings/users` gets two actions: **Send password reset link** (the standard forgot-password link and email) and **Set password** (dialog: new password, confirm, show/hide, **Generate** filling both with a strong random password from `crypto.getRandomValues` that meets the policy, and **Copy**).
- No forced change at the next sign-in. The password works as set.
- Only Super Admin and Admin by default, through a permission. Code never checks role names (plan 26 rule). The existing USERS scope and the "can only manage users whose role you could assign" rule (`assertManageable`) apply, so nobody resets someone above them.

## 1. Goal

When done, a Super Admin or Admin opens `/settings/users`, opens the actions menu on another person's row and sees **Send password reset link** and **Set password**. **Send password reset link** emails that person the same 30-minute reset link that `/forgot-password` sends, and a toast confirms it. The person's current password keeps working until they use the link. **Set password** opens a wide, uncrowded dialog. The admin types a password twice, or presses **Generate** to fill both fields with a strong random password, shows or hides it, copies it, and saves. A toast confirms it. The person is signed out on every device at once (the next request fails), any reset or invite link they had stops working, and they sign in with the new password straight away, with no forced change. The audit log shows "Password set" or "Password reset link sent" with the admin as the actor and no password in it. A Manager, Sales or Service staff user sees neither action, and the server refuses them (403). An Admin opening a Super Admin's row sees only the lock reason. On their own row nobody sees the actions; the server points them to `/profile`.

## 2. Scope

### In

- Permission: the existing **USERS Configure** capability (not used today) becomes "reset other people's passwords". Seed: the built-in Admin gets it; a data migration gives it to existing built-in Admin rows that still hold the seeded default (Q1).
- Server (module `users`): `POST /users/:id/password-reset-link` and `POST /users/:id/password`, both `@RequirePermission(USERS, 'configure')`, plus two new `actions` flags on `UserSummary`.
- Server (module `auth`): `InviteService.sendResetLink` (reuses the 02a token rules and the reset template), `AuthService.hashPassword` and `AuthService.replacePassword` (writes the hash and ends sessions and links in the caller's transaction).
- A small wording option on the reset email so an admin-sent link says who sent it (5.4).
- A per-actor rate limit on both routes (5.8).
- Audit actions `user.password_set` and `user.password_reset_link_sent` (kind `ACCESS`), no payload.
- A short "your password was changed" notice to the person when an admin sets it (Q6, recommended yes).
- Client: `SetPasswordDialog`, `generateStrongPassword` in `lib/password-policy.ts`, two menu items in `UserTable`, two mutations in `usersApi.ts`, the USERS description in the roles matrix.
- Docs: the `architecture.md` invite line, Known-conflicts rows (9.2), ui-registry entries.

### Out

- A forced password change at the next sign-in, temporary passwords that expire, or "must change" flags.
- Emailing the password to the person (never; the admin shares it privately).
- Resetting your own password through these routes (refused; `/profile` has the change form).
- Resetting passwords of inactive people (refused; Q4).
- Sending a reset link to an invited person who never set a password (refused; "Resend invite" is the right email; Q3).
- Bulk actions (reset many people at once).
- Ending sessions without changing the password ("Sign out everywhere" for an admin). Not asked for.
- Redis-backed throttling (feature 30 Hardening).
- Two-factor sign-in, password history, password expiry.
- Moving Users to the `ListPageLayout` list pattern (the registry note says "when next touched"; this feature adds two menu items only and does not rework the list).

## 3. Prisma changes

No model, field, enum, index or constraint changes.

- `AuditLog.action` is free text under `AuditLog_action_format_check` (`^[a-z]+\.[a-z_]+$`); `user.password_set` and `user.password_reset_link_sent` pass it. `AuditEntity.USER` exists.
- `PermissionModule.USERS` and `RolePermission.canConfigure` exist. No CHECK limits USERS rows.

**Data migration** (raw SQL, created with `npx prisma migrate dev --create-only --name admin_reset_passwords`, folder after `20261229090300_add_user_profile`, for example `20261230090000_admin_reset_passwords`). Same rule as `20261227090350_client_services_send`: only rows still holding the seeded default change, so a company that customised the Admin row keeps its choice.

```sql
-- Admins may reset other people's passwords (feature 28e, developer decision 2026-12-25).
-- USERS Configure means "send a password reset link or set a password". Only the built-in
-- Admin row still holding the seeded default (Company scope, View Add Edit Assign) changes.
UPDATE "RolePermission" AS rp
SET "canConfigure" = true,
    "updatedAt" = now()
FROM "CompanyRole" AS r
WHERE r."id" = rp."roleId"
  AND r."systemRole" = 'ADMIN'
  AND rp."module" = 'USERS'
  AND rp."scope" = 'COMPANY'
  AND rp."canView" AND rp."canCreate" AND rp."canEdit" AND rp."canAssign"
  AND NOT rp."canDelete" AND NOT rp."canImport" AND NOT rp."canExport"
  AND NOT rp."canSend" AND NOT rp."canConfigure";
```

**Seed** (`server/prisma/seed/built-in-roles.ts`): `ADMIN.USERS: p('COMPANY', 'V C E As Cf')`. Manager (`TEAM`, `V`), Sales, Service staff (`NONE`) unchanged. Super Admin has no rows (code bypass), so it has Configure already. The seed only creates missing rows, so the migration is what changes existing databases.

Side effect to state: because `roleExceedsUser` compares every capability, a role holding USERS Configure can now be assigned only by someone who also has it (Super Admin, Admin). That is the intended "nobody grants what they lack" rule; nothing to change.

## 4. API contract

All responses use the existing `{ success, data }` envelope. Both routes are on `UsersController` (`/users`). Both take `ParseUUIDPipe` on `:id`.

### 4.1 `POST /users/:id/password-reset-link`

- `@HttpCode(200)`, `@RequirePermission(PermissionModule.USERS, 'configure')`, `@UseGuards(AdminPasswordThrottlerGuard)` (5.8).
- Body: `EmptyBodyDto` (no fields; `forbidNonWhitelisted` rejects any).
- Response `data`:

```ts
type PasswordResetLinkResult = {
  /** False when SMTP took the request but the send failed; the link exists but did not arrive. */
  emailSent: boolean;
  /** Minutes the link stays valid (PASSWORD_RESET_TOKEN_TTL_MINUTES, 30). */
  expiresInMinutes: number;
};
```

- Errors, checked in this order:
  - 401 not signed in. 403 no USERS Configure (guard).
  - 429 per-actor limit (5.8), `Retry-After` header, "Too many attempts. Try again in N seconds."
  - 404 "User not found": unknown id, other company, or outside the caller's USERS scope (`loadTarget`).
  - 403 the caller's lock reason: "Only a Super Admin can manage this user." or "This user's role has more access than yours." (`assertManageable`).
  - 403 "Change your own password on your profile page." when `id` is the caller.
  - 409 "This user is inactive. Reactivate them first." (Q4).
  - 409 "This person hasn't set a password yet. Use Resend invite instead." when `passwordSetAt` is null (Q3).
  - 409 "Email isn't set up, so no link can be sent. Use Set password instead." when `MailService.isConfigured()` is false; nothing is issued or revoked (Q2).
  - 429 "A reset link was sent less than a minute ago." with `Retry-After` (the existing per-user `PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS`, 60; `RetryAfterException`). This cooldown is shared with `/forgot-password` and invites, as today.
  - 500 "Failed to save user" (existing `fail` fallback).

### 4.2 `POST /users/:id/password`

- `@HttpCode(200)`, `@RequirePermission(PermissionModule.USERS, 'configure')`, `@UseGuards(AdminPasswordThrottlerGuard)`.
- Body `SetUserPasswordDto` (`server/src/users/dto/set-user-password.dto.ts`):

```ts
export class SetUserPasswordDto {
  @IsString()
  @MeetsPasswordPolicy()   // one message per failed rule, the same as ChangePasswordDto and ResetPasswordDto
  newPassword!: string;
}
```

  No confirm field on the wire: the confirm match is a client check. No other field is accepted (`forbidNonWhitelisted`).
- Response `data`: `UserDetail` (the existing type, with the two new `actions` flags of 4.3). It never contains the password or hash. An invited person comes back with `status: 'ACTIVE'` (Q3).
- Errors, checked in this order:
  - 401, 403 (guard), 429 per-actor limit.
  - 400 `{ message, fieldErrors: { newPassword: [...] } }` for policy failures (ValidationPipe, before the service runs).
  - 404 "User not found"; 403 lock reason; 403 "Change your own password on your profile page."; 409 "This user is inactive. Reactivate them first."
  - 500 "Failed to save user".
- No "must differ from the current password" check (5.3).

### 4.3 `UserSummary.actions` (list, detail and every route that returns a user)

Two new booleans, computed in `UsersService.toSummary`:

```ts
actions: {
  editDetails: boolean;
  editAssignment: boolean;
  changeStatus: boolean;
  resendInvite: boolean;
  /** USERS Configure, manageable, not self, active, has set a password. */
  sendResetLink: boolean;
  /** USERS Configure, manageable, not self, active (invited people included). */
  setPassword: boolean;
};
```

`canReset = hasPermission(user, USERS, 'configure') && manageReason === null && record.id !== user.id && record.isActive`; `sendResetLink = canReset && record.passwordSetAt !== null`; `setPassword = canReset`. Mail configuration is not part of the flag; the route answers 409 with a clear message (4.1).

## 5. Service rules

### 5.1 Scope and manageability (both routes)

- `loadTarget(db, user, id)`: company filter plus `isInScope(user, USERS, target.id)`; 404 otherwise. Never loosened: a custom role with USERS Configure at Team scope can reset only people in its USERS team scope.
- `assertManageable(access, target)` with `access = UsersAccessService.getAccess(user)`: a non-Super-Admin manages only people whose current role they could assign (`roleExceedsUser`). So an Admin cannot reset a Super Admin, and nobody resets a role wider than their own. An Admin may reset another Admin, because they could assign the Admin role (Q5).
- Self: 403 "Change your own password on your profile page." Super Admins included. `/profile` keeps the current-password check (`PATCH /auth/password`).
- Inactive: 409 (Q4). Sign-in already refuses inactive people, and reactivation does not touch the password.
- Code never checks role names or `systemRole` for this decision. `systemRole` is read only inside the existing `lockReason` wording.

### 5.2 Send password reset link (`UsersService.sendPasswordResetLink`)

1. Checks of 5.1 on a plain read (`loadTarget(this.prisma, …)`), then `passwordSetAt !== null` (else 409, Q3), then `mail.isConfigured()` (else 409, Q2). Nothing is written before these pass.
2. `InviteService.sendResetLink(target, actor)` (exported from `AuthModule`; `PasswordResetService` stays unexported, as the 02a review asked). Refactor `InviteService.sendInvite`'s transaction into a private `issueLink(target, ttlMs, auditEntry?)` shared by both, so the rules cannot drift:
   - one transaction with the 02a per-user lock `pg_advisory_xact_lock(hashtext(userId))`;
   - the per-user cooldown (`PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS`): a token created in the last 60 s returns `retryAfterSeconds`, nothing issued; the service turns it into `RetryAfterException` (429);
   - revoke every outstanding reset or invite token for the person, then insert one `PasswordResetToken` with `expiresAt = now + PASSWORD_RESET_TOKEN_TTL_MINUTES` (30) (at most one usable per user, as db-schema says);
   - in the same transaction, `AuditService.record(tx, actor, [{ action: 'user.password_reset_link_sent', entityId: target.id }])`. The row records that a link was issued by this admin; a send failure afterwards is in the server log (step 3).
3. After commit, build the link with the existing `buildResetUrl(clientUrl, token)` (`/reset-password#token=…`, fragment only) and send `passwordResetEmail({ name, resetUrl, expiresInMinutes: 30, sentByName: actor.name })` (5.4). Wrapped in try/catch: a failure is logged with `describeMailError` and returns `{ emailSent: false }`; it never fails the request ("External calls … are wrapped in try/catch; one failure never crashes a whole request").
4. The person's sessions and current password are untouched. When they use the link, the existing `PasswordResetService.resetPassword` revokes every session and token and writes `user.password_reset_completed`, as today.
5. Log line without secrets: `[users:sendPasswordResetLink] actor=<id> user=<id> emailSent=<bool>`. The link and token are never logged on this path (unlike the dev fallback of `/forgot-password`, which this route does not use because it refuses when SMTP is missing).

### 5.3 Set password (`UsersService.setPassword`)

1. Checks of 5.1 on a plain read, so a refused request costs no bcrypt work.
2. `passwordHash = await AuthService.hashPassword(dto.newPassword)` (bcrypt, `BCRYPT_ROUNDS` 12), outside the transaction so no row lock is held during hashing.
3. `prisma.$transaction`:
   - `lockUser(tx, user, id)` (`FOR NO KEY UPDATE`, conflicts with `deactivate`'s update), then `loadTarget` and the 5.1 checks again on the locked row (the person may have been deactivated or had their role changed meanwhile);
   - `AuthService.replacePassword(tx, { userId, passwordHash, now, markSet: target.passwordSetAt === null })`: updates `User.passwordHash` (and `passwordSetAt = now` when it was null), then `revokeUserCredentials(tx, userId, now, { sessions: true })`, which revokes every refresh session and every outstanding reset and invite token. Access tokens die on the next request, because `loadAuthUser` checks the session's `revokedAt`.
   - `AuditService.record(tx, actor, [{ action: 'user.password_set', entityId: target.id }])`, no `before` or `after`.
   - reload with `USER_INCLUDE` and return `toDetail`.
4. No comparison with the current password. Telling the admin "must be different from the current password" would let them test guesses of someone else's password. (The self-service routes keep their check.)
5. After commit, the notice email of Q6 (if answered yes): `passwordSetNoticeEmail({ name, changedByName, changedAt })` to the person, best effort, skipped silently when SMTP is not set up, failure logged with `describeMailError`. It never contains the password or a link.
6. Log line without secrets: `[users:setPassword] actor=<id> user=<id> changes=password`.

### 5.4 Reset email wording

`mail/templates/password-reset.template.ts` gains an optional `sentByName?: string`. Absent (forgot password): unchanged text. Present: intro "<sentByName> sent you a link to reset the password for your Vista CRM account." and closing "If you weren't expecting this, contact <sentByName>. Your password won't change unless you use the link." Name escaped in HTML like `name`. The subject stays "Reset your Vista CRM password". Same template file, same link, same expiry.

### 5.5 The password never leaks

- Not logged: no log line includes the body; `ValidationPipe`'s error output contains only rule messages, never the value (checked in `validation.pipe.ts` and `http-exception.filter.ts`).
- Not audited: both audit actions carry no payload. Add both to `audit.types.ts` as `Record<never, never>`, map to `AuditEntity.USER`, kind `ACCESS` in `audit-kinds.ts`. They are not in any `user.updated` field allow list. ("Passwords, hashes, tokens and reset links are excluded" from `AuditLog`, db-schema.)
- Not returned: `UserDetail` has no password or hash field; `PasswordResetLinkResult` has no link or token.
- Not emailed: the password is never sent by email (Q6's notice has none).

### 5.6 Invariants that apply (quoted from `architecture.md`)

- "Controllers contain no Prisma calls and no business logic." Both handlers only call `UsersService`.
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." 5.1.
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." `EmptyBodyDto` and `SetUserPasswordDto`.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." 5.2 step 3, 5.3 step 5.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." `users` calls `InviteService` and `AuthService`; it never writes `RefreshSession` or `PasswordResetToken` itself (same split as plan 04).
- Auth section: "Passwords are hashed with bcrypt." "`PermissionGuard` is global and denies by default: every route carries exactly one of `@Public()`, `@AuthenticatedOnly()` (any signed-in user), `@RequirePermission(module, action)` or `@SuperAdminOnly()`." Both routes carry exactly `@RequirePermission(USERS, 'configure')`.
- "Every RTK Query mutation defines correct `invalidatesTags`." 6.1.
- Changed by this feature (9.2): "New users get an emailed set-password invite link (72 h, single use, stored in `PasswordResetToken`); admins never type passwords." Invites stay as they are; admins with USERS Configure may now set a password.

### 5.7 Domain events

None emitted or consumed.

### 5.8 Rate limiting

- Per-user cooldown on reset links: the existing 60 s cooldown (shared with forgot password and invites), 429 with `Retry-After`.
- Per-actor limit on both routes together: a new named throttler `adminPassword`, limit `ADMIN_PASSWORD_LIMIT = 10` per `ADMIN_PASSWORD_WINDOW_SECONDS = 900`, tracker = the signed-in user's id (the existing `userTracker`). Registered in the `ThrottlerModule.forRoot` list in `auth.module.ts`.
- Guard isolation, following the `public*` pattern in `common/guards/throttler-names.ts`: add `ADMIN_PASSWORD_THROTTLER_PREFIX = 'adminPassword'` and `isAdminPasswordThrottler(name)`. `AuthThrottlerGuard` drops `public*` and `adminPassword*`, so the auth routes' limits stay exactly as they are (no new `@SkipThrottle` keys on them). `PublicThrottlerGuard` keeps only `public*` (unchanged). A new `AdminPasswordThrottlerGuard` (`common/guards/admin-password-throttler.guard.ts`) keeps only `adminPassword*` and emits the same plain `Retry-After` header and message as `AuthThrottlerGuard` (share the `throwThrottlingException` body).
- Storage stays in memory until feature 30 (code-standards: "`@nestjs/throttler` (auth rate limiting; in-memory until Redis-backed storage in feature 30 Hardening)").
- Global guards (JWT, Permission) run before the route guard, so a caller without the permission gets 403 and does not use up the limit.

### 5.9 AuditLog writes

| Action | When | Actor | Payload |
| --- | --- | --- | --- |
| `user.password_reset_link_sent` | in the token transaction (5.2) | the admin | none |
| `user.password_set` | in the password transaction (5.3) | the admin | none |
| `user.password_reset_completed` (existing) | when the person uses the link | the person | none |

Client labels in `client/src/lib/audit-log.ts` `ACTION_LABEL`: "Password reset link sent", "Password set by an admin". The audit log viewer shows the actor's name beside each row already.

## 6. Frontend contract

### 6.1 `client/src/store/api/usersApi.ts`

```ts
sendPasswordResetLink: builder.mutation<PasswordResetLinkResult, string>({
  query: (id) => ({ url: `/users/${id}/password-reset-link`, method: "POST", body: {} }),
  // Nothing visible changes on the user (no status change); no tags to invalidate.
  invalidatesTags: [],
}),
setUserPassword: builder.mutation<UserDetail, { id: string; newPassword: string }>({
  query: ({ id, newPassword }) => ({ url: `/users/${id}/password`, method: "POST", body: { newPassword } }),
  // An invited person becomes Active.
  invalidatesTags: (_result, error, { id }) =>
    error ? [] : [{ type: "User", id }, USER_LIST, USER_OPTIONS, OWNER_OPTIONS],
}),
```

The audit log viewer has its own tag and refetches on open; no audit tag is invalidated here, as with other user mutations. Types in `client/src/types/index.ts`: `PasswordResetLinkResult`; `UserSummary.actions.sendResetLink` and `.setPassword`. No new tag type.

### 6.2 `client/src/lib/password-policy.ts`: `generateStrongPassword(length = 16): string`

- Four character sets without look-alikes: upper `ABCDEFGHJKLMNPQRSTUVWXYZ`, lower `abcdefghijkmnopqrstuvwxyz`, digits `23456789`, symbols `!@#$%^&*-_=+?`. All ASCII, so 16 characters are 16 bytes (under the 72-byte cap).
- One character from each set, the rest from the union; then a Fisher–Yates shuffle. Every random index comes from `crypto.getRandomValues(new Uint32Array(…))` with rejection sampling (no modulo bias). No `Math.random`.
- Checks the result with `checkPasswordPolicy` and draws again if anything fails (cannot happen with one of each set, but the check keeps it honest).
- Pure apart from `crypto` (no client test runner exists; see 7.1).

### 6.3 Components

**`UserTable`** (edit): two new menu items in the actions `DropdownMenuGroup`, after "Resend invite": **Send password reset link** (`actions.sendResetLink`) and **Set password** (`actions.setPassword`). `hasAction` includes both flags. New props `onSendResetLink(user)` and `onSetPassword(user)`. No icons in menu items (matches the current menu). The lock reason stays in the menu as today.

**`UsersManagement`** (edit):
- `handleSendResetLink(user)`: one click, no confirm (same as Resend invite). While running, the item is disabled for that row. Results:
  - `emailSent: true`: `toast.success("Password reset link sent to <email>. It works for 30 minutes.")`.
  - `emailSent: false`: `toast.warning("The email could not be sent. Try again in a minute, or use Set password.")`.
  - 429: `toast.error` with the server message (it carries the seconds).
  - other errors: `toast.error(err.message)`; 404: "This user no longer exists."
- `dialog` state gains `{ kind: "password", user }` opening `SetPasswordDialog`.

**`SetPasswordDialog`** (new, `client/src/components/users/SetPasswordDialog.tsx`):
- Stays mounted, driven by `useExitableDialog`; the form is keyed by `session`, and both fields and the show state are cleared on close (`onOpenChangeComplete(false)` → `clear()`), so a password never lingers in state ("Dialog forms reset transient state on close").
- Wide and uncrowded (developer taste and the wide-dialog rule): `DialogContent` (or `ScrollDialogContent` if the panes do not fit a short laptop screen) at `md:max-w-3xl`, two panes side by side on `md` and up, stacked on phones; footer pinned.
  - Header: `DialogTitle` "Set password", `DialogDescription` "For <name> (<email>)" with `UserAvatar` `sm`.
  - Left pane (the form, react-hook-form + zod): **New password** (`PasswordInput`, `autoComplete="new-password"`), with a button row below it: **Generate** (`Button variant="outline" size="sm"`, fills both fields with `generateStrongPassword()` and switches both inputs to visible) and **Copy** (`variant="outline" size="sm"`, copies the New password value with `navigator.clipboard.writeText`, `toast.success("Password copied")`, on failure `toast.error("Could not copy. Select the password and copy it yourself.")`; disabled while the field is empty; same behaviour as `public-proforma/CopyButton`, reuse it if its props fit). **Confirm password** (`PasswordInput`, `autoComplete="new-password"`), zod error "Passwords don't match". `PasswordRequirementList` under New password, linked with `aria-describedby`. One show/hide state shared by both inputs (the toggle on either shows both), so a generated password can be read and checked.
  - Right pane (`rounded-xl bg-muted/40 p-4`, no border): "What happens next" as a short list: "<first name> is signed out on every device." "Any password reset or invite link they had stops working." "The new password works straight away. They can change it on their Profile page." "Share it with them privately. It is not emailed." (With Q6: "They get an email saying their password was changed, without the password.")
  - Footer: **Cancel** (`variant="outline"`) and **Set password** (solid primary, the default blue `Button`). While saving: "Saving…", both disabled, close button hidden.
- Feedback: client errors with `FieldError role="alert"`; server `fieldErrors.newPassword` mapped to the field (messages match the server verbatim through `lib/password-policy.ts`); other errors in a destructive `Alert` inside `aria-live="polite"`; 404 → toast "This user no longer exists." and close; 403 or 409 → the server message in the alert. Success → `toast.success("Password set for <name>. They were signed out everywhere.")` and close.
- No username field (so the browser does not offer to save the person's credentials in the admin's password manager).

**`client/src/lib/permission-modules.ts`**: `USERS.description` → "Team members and teams. Configure lets them send password reset links and set passwords for the people they manage".

### 6.4 States

- Menu items appear only from the server flags (`actions.sendResetLink`, `actions.setPassword`); no client permission check decides them. `PermissionGate` is not needed inside the row; the server is the boundary.
- Loading: the existing list skeleton. The reset-link item shows disabled while its request runs. The dialog's submit shows "Saving…".
- Empty and error: unchanged list states.
- Routes: none new (`/settings/users` exists).

### 6.5 shadcn primitives

None to install. Uses `dialog`, `dropdown-menu`, `button`, `field`, `input-group` (through `PasswordInput`), `alert`, `sonner`, all installed. Icons, if any, from Hugeicons (`Copy01Icon`, `SparklesIcon` or `MagicWand01Icon` for Generate) per the Known-conflicts row on icons.

## 7. Tests

Lean testing applies (memory: no per-feature automated test step; DB tests deferred to the combined pass). 7.1 runs in `npm test` because it is fast and needs no database; 7.2 and 7.3 are written for the combined test pass.

### 7.1 Unit (no DB)

- `client`: the client has no unit test runner (`client/package.json` has no test script), and adding one is not part of this feature. `generateStrongPassword` is checked by hand in the manual test (step 2) and the gap is recorded. Wanted once a runner exists: 1,000 runs, length 16, ASCII only, passes `checkPasswordPolicy`, contains each set, no look-alike characters.
- `server/src/users/dto/set-user-password.dto.spec.ts`: compliant password accepted; one message per failed rule; extra field rejected by the pipe; non-string rejected.
- `server/prisma/seed` spec (beside `built-in-roles-audit-log.spec.ts`): built-in Admin has USERS Configure; Manager, Sales and Service staff do not.
- `password-reset.template.spec.ts`: with `sentByName` the intro and closing change and the name is HTML-escaped; without it the text is unchanged.
- `throttler-guards.spec.ts`: `AuthThrottlerGuard` drops `adminPassword*`; `AdminPasswordThrottlerGuard` keeps only `adminPassword*`; `PublicThrottlerGuard` unchanged.
- `users.service.spec.ts` (mocked Prisma, as today): `toSummary` flags for self, inactive, invited, locked and permitted rows.

### 7.2 Guard and scope (DB e2e, deferred), per built-in role

For both routes:

| Caller | Target | Expected |
| --- | --- | --- |
| Super Admin | Admin, Sales, another Super Admin | 200 |
| Super Admin | self | 403 "Change your own password on your profile page." |
| Admin | Sales, Manager, Service staff, another Admin | 200 |
| Admin | Super Admin | 403 "Only a Super Admin can manage this user." |
| Admin | self | 403 |
| Manager (USERS View, Team) | a team member | 403 (no Configure) |
| Sales, Service staff | anyone | 403 |
| Custom role: USERS View + Configure, Team scope | someone outside the team | 404 |
| Custom role: same | a team member whose role it could assign | 200 |
| Custom role: same | a team member with a wider role | 403 "This user's role has more access than yours." |
| Admin | user of another company (id guessed) | 404 |

Also: an Admin row customised before the migration keeps its flags after it; the migration is a no-op on a second run.

### 7.3 Invariants (DB e2e, deferred)

- Set password: afterwards every `RefreshSession` of the target has `revokedAt`; every unused `PasswordResetToken` has `revokedAt`; the target's next request with an old access token is 401; the target signs in with the new password; an old refresh cookie fails.
- Set password on an invited person: `passwordSetAt` set, invite link refused with `INVALID_RESET_LINK`, status Active.
- Set password on an inactive person: 409, nothing written.
- Reset link: one usable token afterwards; earlier ones revoked; sessions untouched; the old password still works until the link is used; using the link revokes sessions (existing 02a test).
- Reset link to an invited person: 409; with SMTP unset: 409 and no token row, no audit row.
- Cooldown: a second link within 60 s → 429 with `Retry-After`; a forgot-password request in that minute issues nothing (shared cooldown).
- Per-actor limit: the 11th call within 15 minutes → 429; a different admin is not affected.
- Audit: `user.password_set` and `user.password_reset_link_sent` rows with the admin as actor and `before`/`after` null; no audit row, log line (captured logger) or response body contains the password, its hash, the token or the link.
- Concurrency: set password racing deactivate on the same person: one waits for the other; if deactivate wins, set password answers 409.

### 7.4 Manual test (for the developer)

1. Sign in as the Super Admin. `/settings/users` → a Sales person's row → **Set password**. The dialog is wide with the form on the left and "What happens next" on the right.
2. Press **Generate**: both fields fill with the same 16-character password, visible, all requirements ticked. Press **Copy**, paste it somewhere: it matches.
3. Type a different value in Confirm: "Passwords don't match" and Save is refused. Fix it, press **Set password**: a toast, the dialog closes.
4. In another browser where that Sales person was signed in, click anything: they are sent to the login page. Sign in with the new password: it works, no change asked for.
5. On the same row press **Send password reset link**: a toast "Password reset link sent to …". The email arrives, says who sent it, and its link opens `/reset-password`. Press it again at once: an error toast asks to wait about a minute.
6. Set a new password through the link: the old one stops working.
7. Open the Settings → Audit log: "Password set by an admin" and "Password reset link sent" with your name, and no password anywhere in the details.
8. On your own row: neither action is offered. On an Invited row: **Set password** is offered, **Send password reset link** is not; after setting, the row shows Active. On an Inactive row: neither.
9. Sign in as an Admin: a Super Admin's row shows only "Only a Super Admin can manage this user."; another Admin's row offers both actions.
10. Sign in as a Manager: no password actions on any row. Calling `POST /users/<id>/password` from the browser console answers 403.
11. As Super Admin, open Roles → Admin → Users: Configure is ticked. Untick it, sign in as the Admin again: the actions are gone and the routes answer 403. Tick it back.
12. Phone width (390 px): the dialog stacks the two panes, the footer stays visible, Generate and Copy are tappable (44 px targets).

## 8. Work split

1. **`db-schema`**: the data migration of section 3 (`--create-only`, raw SQL only) and `built-in-roles.ts` (`ADMIN.USERS` gains `Cf`). No `prisma generate` change needed (no schema change), but run it to confirm. Never `migrate reset` or `db push`.
2. In parallel once this plan is answered (sections 3 to 6 are complete):
   - **`backend-api`**: `AuthService.hashPassword` and `replacePassword`; `InviteService` refactor (`issueLink`) and `sendResetLink`; `password-reset.template.ts` `sentByName`; Q6 template `password-set-notice.template.ts` if answered yes; throttler name, prefix helper, `AdminPasswordThrottlerGuard`, `AuthThrottlerGuard` filter, constants; `SetUserPasswordDto`; `UsersController` routes; `UsersService.sendPasswordResetLink`, `setPassword` and the `toSummary` flags; audit types, entity map and kinds; check every handler carries exactly one access decorator.
   - **`frontend-ui`**: types, `usersApi` mutations, `generateStrongPassword`, `SetPasswordDialog`, `UserTable` and `UsersManagement` edits, audit labels, the USERS description.
3. **`test-writer`**: 7.1 only by default (lean testing); 7.2 and 7.3 written in the combined test pass when the developer asks.
4. **`invariant-reviewer`**: one pass on the diff, with special attention to 5.5 (no password in logs, audit or responses) and 5.1 (scope and manageability on both routes).
5. **`docs-keeper`**: `build-plan.md` 28e status; `progress-tracker.md` entry; `ui-registry.md`: new `SetPasswordDialog` entry, `UserTable` pattern note (two new actions), `generateStrongPassword` note under `PasswordRequirementList` or `PasswordInput`; `architecture.md` invite line (9.2). The orchestrator adds the 9.2 rows to `CLAUDE.md`.

## 9. Open questions

### 9.1 Questions for the developer (each with a recommended answer)

1. **Which permission.** Recommended: the existing **USERS Configure** capability covers both actions (it is unused today, so no new enum, no new matrix column, the roles screen already shows it). Built-in Admin gets it (seed and migration); Manager, Sales and Service staff do not; Super Admin has it through the bypass. Alternatives: split it (USERS Send = reset link, USERS Configure = set password), or a new module `PASSWORDS` (needs an enum migration and a new matrix row for every role). The split adds a second thing to explain for little gain.
2. **Send reset link when email (SMTP) is not set up.** Recommended: refuse with 409 "Email isn't set up, so no link can be sent. Use Set password instead." and issue nothing, so the person's existing links are not revoked for an email that never leaves, and no link sits in the server log. Alternative: behave like invites and forgot password (issue the link and print it in the server log). Set password works with or without email.
3. **Invited people (never set a password).** Recommended: **Set password** is allowed and makes them Active (`passwordSetAt` set, the invite link stops working); useful when the invite email does not arrive. **Send password reset link** is refused with "Use Resend invite instead" (the invite email is the right message and lasts 72 hours).
4. **Inactive people.** Recommended: refuse both (409 "This user is inactive. Reactivate them first."). They cannot sign in, so a new password or link is useless, and the forgot-password and reset routes already ignore inactive people. Reactivate first, then reset.
5. **Admins resetting other Admins.** Recommended: allowed, because the existing rule is "you may manage people whose role you could assign" and an Admin can assign the Admin role. The audit log names who did it, and with Q6 the other Admin is told. Alternative: only people with a strictly narrower role (a new rule just for passwords).
6. **Tell the person when an admin sets their password.** Recommended: yes, a short best-effort email "Your Vista CRM password was changed by <admin> on <date>. You have been signed out. If you weren't expecting this, contact <admin>." with no password and no link, skipped when SMTP is not set up. It lets someone notice if their account was taken over. Alternative: no email; the audit log only.
7. **Reset link lifetime when an admin sends it.** Recommended: keep the standard 30 minutes (same token and template, as decided), and the email names the admin who sent it (5.4). Alternative: a longer life for admin-sent links (for example 24 hours), which would need a second TTL constant.

**Answered (developer, 2026-12-25): "all recommended"**, which also confirms that admins may set passwords (reverses the architecture rule "admins never type passwords" and plan 04 Q12). Q1 USERS Configure covers both actions; Q2 refuse with 409 when SMTP is not set up; Q3 invited people: Set password allowed (makes them Active, voids the invite), reset link refused (use Resend invite); Q4 inactive people refused; Q5 Admin may reset Admin under the assignable-role rule; Q6 best-effort notice email to the person, no password or link; Q7 standard 30-minute link naming the admin who sent it.

### 9.2 Known-conflicts rows to add to `CLAUDE.md` (orchestrator, when answered; added 2026-12-25)

| Docs say | Use |
| --- | --- |
| architecture: "New users get an emailed set-password invite link …; admins never type passwords"; plan 04 Q12: no admin-triggered reset | Plan 28e: people with USERS Configure (built-in Admin; Super Admin by bypass) may send a reset link or set a password for people they manage (scope + assignable-role rule), never their own; invites unchanged; no forced change at next sign-in (developer decision, 2026-12-25) |
| db-schema `PermissionModule` capabilities: USERS Configure has no meaning | Plan 28e: USERS Configure = reset other people's passwords (send a link or set one) (developer decision, 2026-12-25) |
| code-standards: auth rate limits only on `/auth` routes | Plan 28e: throttler `adminPassword` (10 per 15 minutes per admin) on the two password routes, with its own guard; auth limits unchanged (developer decision, 2026-12-25) |

### 9.3 Gaps stated, not planned around

- The in-memory throttler resets on restart and is per process; with two server processes the per-actor limit doubles. Feature 30 moves it to Redis.
- The reset-link audit row records that a link was issued; if the send fails right after, the row stays and the failure is only in the server log. The admin sees the warning toast.
- Browsers may still offer to save the typed password for the admin's own login on this site; the dialog has no username field to limit this, and nothing more can be done from the page.
