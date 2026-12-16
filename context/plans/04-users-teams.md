# 04 Users & Teams

Build-plan item: Phase 1, feature 04.
- **Backend:** `users` module: create/deactivate users, assign role and team, set team manager.
- **Frontend:** `/settings/users` list + dialogs.
- **Test:** deactivated user cannot log in; team scope resolves correctly.

**Status of this contract:** resolved (developer answers, 2026-12-14; section 9). Builds against feature 03's code as it stands and **changes 03**: Roles & Permissions become Super Admin only (developer decision, 2026-12-14).

**Carried forward from plan 03:** `GET /users/role-options` under USERS (not `GET /roles`); only a Super Admin assigns the Super Admin role; changing the default role is built here; Super Admin role is never default; default role cannot be deleted (already enforced).

**Reused, not rebuilt:** `AuthService.loadAuthUser` (rejects inactive users per request, computes `teamScopeUserIds`), `AuthService.login` (rejects `!isActive` with the generic message), `PasswordResetService.resetPassword` + `/reset-password` UI, `TokenService.generateRefreshToken` / `hashRefreshToken`, `MailService`, `describeError`, `EmptyBodyDto`, `ownerScope` / `isInScope`, `resolveRouteAccess`, `Paginated<T>`, `ApiError`, `PasswordRequirementList`.

---

## 1. Goal

Signed in as the seeded Super Admin, the developer opens **Settings → Users**, **Teams** and **Roles**:

1. `/settings/users` lists users (name, email, role, team, reporting manager, status badge Active / Invited / Inactive) with search, role/team/status filters in the URL, and pagination.
2. **Add user** (name, email, role preselected to the default role, optional team and reporting manager) creates the user as **Invited** and emails a set-password link (logged to the server console when SMTP is unset). Opening the link at `/set-password` lets the user choose a password; they can then sign in and the badge becomes **Active**.
3. Row actions: Edit details, Change role & team, Resend invite (Invited only), Deactivate / Reactivate. A deactivated user is signed out at once (next API call → 401) and cannot sign in.
4. `/settings/teams` lists teams (name, manager, member count): add, rename, change manager, set members, delete.
5. On `/settings/roles` (Super Admin only), **Make default** moves the Default badge; Add user then preselects it. The matrix no longer shows a Roles row.
6. As seeded **Admin**: Users and Teams work (create, edit, assign within their own access); there is **no Roles link**, `/settings/roles` shows access denied, and `GET /roles` → 403. As **Manager** (USERS: TEAM, view): `/settings/users` shows only self, managed-team members and direct reports, read-only. As **Sales**: no Settings link; pages show access denied.

---

## 2. Scope

**In**
- Server, new: `server/src/users/` (users + teams controllers/services, DTOs, types); `auth/invite.service.ts` + `mail/templates/invite.template.ts`; `AuthService.revokeUserCredentials`; `passwordSetAt` in reset; `common/authorization/role-escalation.ts`; `common/decorators/super-admin-only.decorator.ts`.
- Server, changes to 03: `@SuperAdminOnly()` on every roles route; `POST /roles/:id/default`; `RolesService.listAssignableRoles`; ROLES module locked out of the configurable matrix (section 5).
- Client: `usersApi.ts`; `/settings/users`, `/settings/teams`, `(auth)/set-password`; section 6 components; navigation; changes to 03's roles UI (Super Admin gate, ROLES row hidden, Make default).
- Migration: `User.passwordSetAt` + ROLES rows reset. Seed: ROLES all-false for every configurable role.

**Out**
- Hard delete of users (Q8). Admin-triggered password reset for active users (Q12).
- Reassigning owned records of deactivated users (08). `AuditLog` rows (08); structured log lines instead.
- Profile page changes; `AppShell` (05); seeded dev users or teams (Q15).
- Automated tests (developer decision, 2026-12-14; section 7). Removing `ROLES` from the `PermissionModule` enum (kept; rows stay all-false so "17 rows per role" still holds).

---

## 3. Prisma changes

Migration name: `add_user_password_set_at_and_lock_roles_module`.

| Change | Detail |
| --- | --- |
| `User.passwordSetAt DateTime? @db.Timestamptz(3)` | `null` = invite pending. Backfill: `UPDATE "User" SET "passwordSetAt" = "createdAt" WHERE "passwordSetAt" IS NULL;` |
| ROLES rows (data only, raw SQL in the same migration) | `UPDATE "RolePermission" SET "scope" = 'OWN', "canView" = false, "canCreate" = false, "canEdit" = false, "canDelete" = false, "canImport" = false, "canExport" = false, "canAssign" = false, "canSend" = false, "canConfigure" = false WHERE "module" = 'ROLES';` (Super Admin has no rows, so this hits only configurable roles). |

- Seed: `server/prisma/seed/built-in-roles.ts` sets `ROLES: NONE` for ADMIN (currently `p('COMPANY', 'V')`); MANAGER, SALES, SERVICE_STAFF are already NONE. When the seed creates the admin user, set `passwordSetAt = now`; re-runs never touch it.
- No new CHECK, index or enum. `Team.managerId` stays required (Q5); `User.name` single (Q6); `User.teamId` single (Q4).
- Constraints relied on: `User_email_normalized_check`, `User_not_own_manager_check`, `User.email @unique`, `Team @@unique([companyId, name])`, `CompanyRole_one_default_per_company`, `PasswordResetToken_expires_after_created_check`.

---

## 4. API contract

Envelope, `ValidationPipe` and `fieldErrors` as built in 02/03. `:id` uses `ParseUUIDPipe`. Guard 403 body: "You do not have permission to do this." Every query filters `companyId: user.companyId`.

### 4.0 `@SuperAdminOnly()` (change to 03)

- `common/decorators/super-admin-only.decorator.ts`: sets `IS_SUPER_ADMIN_ONLY_KEY`. Method and class decorator.
- `route-access.ts`: `RouteAccess` gains `superAdminOnly: boolean`; `read()` reads it; `resolveRouteAccess` treats it as a handler-level access decorator like the other three.
- `PermissionGuard`: `superAdminOnly` → allow iff `user?.isSuperAdmin`, else 403 (same body). `JwtAuthGuard` unchanged.
- Rule becomes: every handler carries **exactly one** of `@Public()`, `@AuthenticatedOnly()`, `@RequirePermission(module, action)`, `@SuperAdminOnly()`. `backend-api` greps every controller to confirm.

### 4.1 Shared types (`server/src/users/users.types.ts`, mirrored in `client/src/types`)

```ts
type UserStatus = 'ACTIVE' | 'INVITED' | 'INACTIVE'; // INACTIVE if !isActive; else INVITED if passwordSetAt null; else ACTIVE
type UserRef = { id: string; name: string; isActive: boolean };

type UserSummary = {
  id: string; name: string; email: string; status: UserStatus;
  role: { id: string; name: string; systemRole: SystemRole | null };
  team: { id: string; name: string } | null;
  reportingManager: UserRef | null;
  createdAt: string;
  // computed with the same rules the service enforces; the UI never recomputes
  actions: { editDetails: boolean; editAssignment: boolean; changeStatus: boolean; resendInvite: boolean };
  lockReason: string | null; // first non-permission reason an action is false, else null
};
type UserDetail = UserSummary & { managedTeams: { id: string; name: string }[]; directReportCount: number; updatedAt: string };

type RoleOption = { id: string; name: string; systemRole: SystemRole | null; isDefault: boolean }; // assignable roles only
type UserOption = { id: string; name: string; email: string };

type TeamSummary = {
  id: string; name: string; manager: UserRef; memberCount: number; updatedAt: string;
  actions: { edit: boolean; delete: boolean };
};
type TeamDetail = TeamSummary & { members: (UserRef & { email: string; roleName: string })[] };

type Paginated<T> = { items: T[]; total: number; page: number; limit: number };
```

### 4.2 Permission map

| Action | Route decorator | Extra rule in service |
| --- | --- | --- |
| list / read users, teams, options | `USERS.view` | scope |
| create user | `USERS.create` | role assignable; referenced team/manager in scope |
| edit name / email | `USERS.edit` | target in scope + manageable |
| change role / team / reporting manager | `USERS.edit` | target in scope + manageable; new role assignable; referenced team/manager in scope |
| deactivate / reactivate, resend invite | `USERS.edit` | target in scope + manageable, not self |
| create team | `USERS.create` | manager and members in scope + manageable |
| rename team, change manager, set members | `USERS.edit` | team in scope; manager and added/removed members in scope + manageable |
| delete team | `USERS.delete` | team in scope |
| all `/roles` routes incl. make default | `@SuperAdminOnly()` | — |

Seeded defaults: Admin `USERS: COMPANY, V C E As` → create and edit yes, **delete no** (only Super Admin deletes teams until granted). Manager `USERS: TEAM, V` → read-only. Sales / Service Staff → none.

### 4.3 Users routes (`@Controller('users')`)

**`GET /users`** `USERS.view`. `ListUsersDto` (query):

| Field | Rules |
| --- | --- |
| page | `@IsOptional @Type(Number) @IsInt @Min(1)`, default 1 |
| limit | `@IsOptional @Type(Number) @IsInt @Min(1) @Max(100)`, default 25 |
| search | `@IsOptional @Transform(trim) @IsString @MaxLength(120)`; case-insensitive contains on name or email |
| roleId, teamId | `@IsOptional @IsUUID('4')` |
| noTeam | `@IsOptional @Transform(toBool) @IsBoolean` (users without a team) |
| status | `@IsOptional @IsIn(['ACTIVE','INVITED','INACTIVE','ALL'])`; absent = ACTIVE + INVITED |
| sort | `@IsOptional @IsIn(['name','-name','email','-email','createdAt','-createdAt'])`, default `name` |

200 `Paginated<UserSummary>`. Errors 400, 401, 403.

**`GET /users/:id`** `USERS.view` → `UserDetail`. 404 "User not found" for unknown, other company or out of scope.

**`GET /users/options`** `USERS.view`. Query `search?` (≤120), `limit?` (1–50, default 20). Active users in caller scope, by name → `Paginated<UserOption>` (page 1). Declared before `:id`.

**`GET /users/role-options`** `USERS.view` → `Paginated<RoleOption>` (page 1, limit 100). Only roles the caller may assign (section 5). Super Admin role only for a Super Admin caller.

**`POST /users`** `USERS.create`. `CreateUserDto`:

| Field | Rules |
| --- | --- |
| name | `@Transform(trim, collapse spaces) @IsString @Length(2, 120)` |
| email | `@Transform(trim, lowercase) @IsEmail @MaxLength(254)` |
| companyRoleId | `@IsUUID('4')` |
| teamId | `@IsOptional @IsUUID('4')` |
| reportingManagerId | `@IsOptional @IsUUID('4')` |

201 `{ user: UserDetail; inviteEmailSent: boolean }`. Errors: 400 (incl. "Reporting manager must be an active user"); 403 guard / "You cannot assign a role with more access than your own." / non-SA naming themselves reporting manager; 404 "Role not found" (unknown, other company, or not assignable Super Admin role) / "Team not found" / "Reporting manager not found" (incl. out of scope); 409 "A user with this email already exists." (pre-check + `P2002`).

**`PATCH /users/:id`** `USERS.edit`. `UpdateUserDto`: `name?`, `email?` (same rules; at least one, else 400 "Nothing to update"). 200 `UserDetail`. Errors 400, 403 (not manageable), 404, 409 email.

**`PATCH /users/:id/assignment`** `USERS.edit`. `UpdateUserAssignmentDto`: `companyRoleId?: uuid`, `teamId?: uuid | null`, `reportingManagerId?: uuid | null` (`@IsOptional @ValidateIf(v => v !== null) @IsUUID('4')`; `null` clears; at least one key). 200 `UserDetail`. Errors:
- 403: target not manageable; "You cannot change your own role."; role not assignable; non-SA setting themselves as reporting manager.
- 404: role / team / manager not found or out of scope.
- 400: "Reporting manager must be an active user"; "A user cannot report to themselves"; "This would create a reporting loop: <A> → … → <A>".
- 409: "The company must keep at least one active Super Admin."

**`POST /users/:id/deactivate`**, **`POST /users/:id/reactivate`** `USERS.edit`, body `EmptyBodyDto`. 200 `UserDetail`. Deactivate errors in order: 404; 403 not manageable; 403 "You cannot deactivate yourself."; 409 already inactive; 409 last active Super Admin; 409 "<name> manages <Team A, Team B>. Choose a new manager first."; 409 "<name> has N active direct reports. Assign them a new reporting manager first." Reactivate: 404, 403, 409 already active.

**`POST /users/:id/invite`** `USERS.edit`, body `EmptyBodyDto`. 200 `{ inviteEmailSent: boolean }`. Errors: 404; 403; 409 "This user has already set a password."; 409 "This user is inactive."; 429 "An invite was sent less than a minute ago." with `Retry-After` (`PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS`).

### 4.4 Teams routes (`@Controller('teams')`)

- **`GET /teams`** `USERS.view`. `ListTeamsDto`: page, limit (default 50, max 100), search (≤80, contains on name), sort `name|-name`. → `Paginated<TeamSummary>`.
- **`GET /teams/:id`** `USERS.view` → `TeamDetail` (members by name, inactive flagged). 404 unknown / other company / out of scope.
- **`POST /teams`** `USERS.create`. `CreateTeamDto`: `name` (`trim`, `Length(2, 80)`), `managerId` (`IsUUID`), `memberIds?` (`IsArray @ArrayMaxSize(200) @ArrayUnique @IsUUID('4', { each: true })`). 201 `TeamDetail`. Errors: 400 ("Team manager must be an active user", "Only active users can be added"); 403 (non-SA naming themselves manager; a member not manageable); 404 manager/member not found or out of scope; 409 "A team with this name already exists." (case-insensitive pre-check + `P2002`).
- **`PATCH /teams/:id`** `USERS.edit`. `UpdateTeamDto`: `name?`, `managerId?` (at least one). 200 `TeamDetail`. Same errors.
- **`PUT /teams/:id/members`** `USERS.edit`. `SetTeamMembersDto`: `userIds` (same rules as `memberIds`, may be empty). Full replace: listed users get `teamId = id` (moving them from any other team); unlisted current members get `teamId = null`. Inactive existing members may stay; added users must be active. 200 `TeamDetail`.
- **`DELETE /teams/:id`** `USERS.delete`, no body. Members become unassigned (`SetNull`). 200 `{ id: string }`. Errors 403, 404.

### 4.5 Roles routes (changes to 03)

- `GET /roles`, `GET /roles/:id`, `POST /roles`, `PUT /roles/:id`, `DELETE /roles/:id`: replace `@RequirePermission(ROLES, …)` with `@SuperAdminOnly()`. Everyone else → 403.
- `CreateRoleDto` / `UpdateRoleDto` still take 17 entries. The ROLES entry must be all-false: any true capability → 400 with `fieldErrors["permissions.<i>.view"]` "Roles & permissions are managed by the Super Admin only." The service always writes the ROLES row as `scope OWN`, all false.
- `RoleSummary.editable` / `deletable` / `lockReason`: the "lacks ROLES.edit" and "role you hold" rules are removed (only a Super Admin reaches these routes). `editable = true`; `deletable` keeps the built-in / has-users / default rules.
- **`POST /roles/:id/default`** `@SuperAdminOnly()`, body `EmptyBodyDto`. 200 `RoleDetail` (`isDefault: true`); idempotent if already default. 404 unknown, other company, or the Super Admin role.

---

## 5. Service rules

### Scope
- Users are not owned records, but the USERS scope applies with the user's own id as the owned column (plan 03 owner-scope test): list / options / detail use `where: { companyId, ...ownerScope(user, PermissionModule.USERS, 'id') }`; single-record writes load by `{ id, companyId }`, then `isInScope(user, USERS, target.id)`, else 404.
- Teams: COMPANY / Super Admin → all company teams; TEAM → `id IN (user.managedTeamIds ∪ {user.teamId})`; OWN → `id = user.teamId`.
- Every referenced user (reporting manager, team manager, team member added or removed) must be in caller scope, else 404; every referenced team must be in caller team scope, else 404. Roles, teams and users are always loaded with `companyId: user.companyId`.
- Consequence of Q3 as decided: a TEAM-scoped creator can create a user outside their own scope (e.g. no team, no manager) and will not see it afterwards. Accepted; the created user is returned in the 201 response.

### Role assignment and manageability (Q2)
- Move plan 03's escalation comparison out of `RolesService` into `common/authorization/role-escalation.ts`: `roleExceedsUser(user, entries: RolePermissionEntry[]): boolean` (true if any capability is on that the user lacks, or a viewable module has wider scope than the user's). `RolesService` no longer needs it for its own routes (Super Admin only) but keeps the helper available.
- `RolesService.listAssignableRoles(user)` (exported via `RolesModule`): Super Admin → every company role; others → roles with `systemRole !== SUPER_ADMIN` and `!roleExceedsUser(user, rows)`. `UsersService` uses it for role options, assignment checks and manageability; it never reads `RolePermission` itself.
- A target user is **manageable** by a non-Super-Admin only if the target's current role is in that set. Super Admin users and anyone with more access than the caller are therefore managed only by a Super Admin. `lockReason`: "Only a Super Admin can manage this user." / "This user's role has more access than yours."
- Self: nobody changes their own role or deactivates themselves (both 403). Editing own name/email is allowed. A non-Super-Admin may not set themselves as anyone's reporting manager or as a team manager (it would widen their own Team scope).
- **Last Super Admin:** deactivating, or changing the role of, the last active Super Admin → 409, checked inside the transaction after `SELECT pg_advisory_xact_lock(hashtext('org:' || companyId))`.

### ROLES lockdown (change to 03)
- `buildPermissionMatrix`: for non-Super-Admin users the ROLES entry is always all-false at OWN, whatever the rows say (defense in depth; `/auth/me` shows it false).
- `RolesService.create` / `update`: reject a true ROLES capability (section 4.5); write the ROLES row all-false.
- Roles & Permissions is Super Admin only (developer decision, 2026-12-14). `ROLES` stays in the enum so every configurable role keeps one row per module.

### Structure integrity
- Writes that change role, team, reporting manager, team manager/members or `isActive` run in `prisma.$transaction(async (tx) => …)` and take the per-company advisory lock first, so cycle and last-Super-Admin checks cannot race.
- Reporting manager: same company, active, not the target (DB CHECK backstop), no cycle: walk up `reportingManagerId` from the proposed manager (cap `REPORTING_CHAIN_MAX_DEPTH = 50`, then 400) and reject if it reaches the target.
- Team manager: active, same company. One manager per team; a user may manage several teams; the manager need not be a member. One team per user; setting members moves users between teams.
- Architecture: "**Team** → `ownerId IN (user.id + users in teams the user manages + users whose reportingManagerId is the user)`". `loadAuthUser` recomputes this per request, so structure changes apply on the affected users' next request.

### Invite and first password (Q1)
- Create (`$transaction`): `isActive = true`, `passwordSetAt = null`, `passwordHash = bcrypt(random 32 bytes, BCRYPT_ROUNDS)` (never revealed; login impossible until the link is used). After commit: `InviteService.sendInvite(user)`.
- `auth/invite.service.ts` (exported from `AuthModule`): `sendInvite(target: { id; companyId; name; email }): Promise<{ emailSent: boolean; retryAfterSeconds?: number }>`. In a transaction with the 02a per-user advisory lock: apply the 02a cooldown, revoke outstanding tokens, insert a `PasswordResetToken` with `expiresAt = now + INVITE_TOKEN_TTL_HOURS (72)`. Link `${CLIENT_URL}/set-password#token=<raw>`. Email from `mail/templates/invite.template.ts`. SMTP unset → `logger.warn` with the link, `emailSent: false` (as 02a). Send failure → logged via `describeMailError`, `emailSent: false`; never fails the request.
- `PasswordResetService.resetPassword` also sets `passwordSetAt: now` when null. Invite tokens are consumed by the existing `POST /auth/reset-password`; no new public route. No temp passwords, no forced change on first login.

### Deactivation (Q7, Q8)
- Deactivate (`$transaction`, lock): section 4.3 checks in order; `isActive = false`; `AuthService.revokeUserCredentials(tx, userId, now, { sessions: true })` revokes all refresh sessions and outstanding reset/invite tokens. Access tokens die on the next request (`loadAuthUser` checks `isActive`); login returns "Invalid email or password".
- Reactivate: `isActive = true`; status returns to INVITED if `passwordSetAt` is null. Owned records stay with the user (forward note for 08: offer reassignment on deactivate).
- Email change: `revokeUserCredentials(..., { sessions: false })` revokes outstanding links only.

### Default role (Q13)
- `RolesService.makeDefault(user, id)`: load with company scope; Super Admin role → 404; `$transaction`: clear the current default, set this one (partial unique index is the backstop).

### Invariants that apply (architecture.md)
- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO."
- "Titles such as Manager or Director carry no hardcoded authority; the company role decides." Team and reporting managers only feed Team scope.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." `users` calls `RolesService.listAssignableRoles`, `AuthService.revokeUserCredentials` and `InviteService`; it never writes `RefreshSession`, `PasswordResetToken` or `RolePermission`.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."

### Errors, events, audit
- `P2002` → 409 (email / team name); other errors logged `[users:<method>]` / `[teams:<method>]` via `describeError`, rethrown as 500 "Failed to save user" / "Failed to save team".
- Domain events: none.
- AuditLog: none (08). One `log` line per mutation with ids only: `[users:<method>] actor=<id> user=<id> changes=<fields>`, `[teams:<method>] actor=<id> team=<id>`, `[roles:makeDefault] actor=<id> role=<id>`. Forward note for 08: audit rows for user, team and default-role changes.
- Constants: `INVITE_TOKEN_TTL_HOURS = 72`, `REPORTING_CHAIN_MAX_DEPTH = 50`, `USER_NAME_MAX_LENGTH = 120`, `TEAM_NAME_MAX_LENGTH = 80`.

---

## 6. Frontend contract

Paths under `client/src/`. Add `"Team"` to `TAG_TYPES`.

### `store/api/usersApi.ts`

| Endpoint | Request | Response | Tags |
| --- | --- | --- | --- |
| `listUsers` | `GET /users` | `Paginated<UserSummary>` | provides `User LIST` + ids |
| `getUser` | `GET /users/:id` | `UserDetail` | provides `{User,id}` |
| `listUserOptions` | `GET /users/options` | `Paginated<UserOption>` | provides `User OPTIONS` |
| `listRoleOptions` | `GET /users/role-options` | `Paginated<RoleOption>` | provides `Role OPTIONS` |
| `createUser` | `POST /users` | `{ user; inviteEmailSent }` | invalidates `User LIST`, `User OPTIONS`, `Role LIST`, `Team LIST` |
| `updateUser` | `PATCH /users/:id` | `UserDetail` | invalidates `{User,id}`, `User LIST`, `User OPTIONS`, `Team LIST`, `User ME` |
| `updateUserAssignment` | `PATCH /users/:id/assignment` | `UserDetail` | invalidates `{User,id}`, `User LIST`, `Role LIST`, `Team LIST`, `User ME` |
| `deactivateUser` / `reactivateUser` | `POST …/deactivate` / `…/reactivate` `{}` | `UserDetail` | invalidates `{User,id}`, `User LIST`, `User OPTIONS`, `Team LIST` |
| `resendInvite` | `POST /users/:id/invite` `{}` | `{ inviteEmailSent }` | none |
| `listTeams` / `getTeam` | `GET /teams`, `/teams/:id` | `Paginated<TeamSummary>` / `TeamDetail` | provides `Team LIST` + ids |
| `createTeam` / `updateTeam` / `setTeamMembers` / `deleteTeam` | section 4.4 | `TeamDetail` / `{ id }` | invalidate `{Team,id}`, `Team LIST`, `User LIST`, `User ME` |

`rolesApi.makeDefaultRole` (`POST /roles/:id/default` `{}`) invalidates `{Role,id}`, `Role LIST`, `Role OPTIONS`.

### Super Admin gating (change to 03)
- `components/auth/SuperAdminGate.tsx`: `{ fallback?, children }`; renders children when `me.isSuperAdmin`, nothing while `getMe` loads. UX only.
- `lib/navigation.ts`: `NavItem.requires: Requirement | "superAdmin" | null`; Roles item → `"superAdmin"`; `allowed()` handles it. Add Users (`/settings/users`, `USERS.view`, Hugeicons `UserMultiple02Icon` or closest) and Teams (`/settings/teams`, `USERS.view`, `UserGroupIcon` or closest). Order: Users, Teams, Roles.
- `/settings/roles` page: `SuperAdminGate fallback={<AccessDenied />}` instead of `PermissionGate ROLES.view`. `RolesManagement` Add role button: drop the `PermissionGate ROLES.create` wrapper (page is already gated).
- `lib/permission-modules.ts`: remove ROLES from `MODULE_GROUPS` so `PermissionMatrixTable` never renders it; `normalizePermissions` still returns 17 entries with ROLES all-false. Keep its `PERMISSION_MODULE_META` entry (type requires it).
- `RoleEditor`: remove the "view but not change" read-only path (unreachable); add **Make default** (`Button variant="outline"`) when `!role.isDefault`; toast "<name> is now the default role".

### Routes

| Route | Notes |
| --- | --- |
| `app/(protected)/settings/users/page.tsx` | Server shell: title "Users" + supporting text; `PermissionGate USERS.view fallback={<AccessDenied />}` → `Suspense` → `UsersManagement`. |
| `app/(protected)/settings/teams/page.tsx` | Same pattern → `TeamsManagement`. |
| `app/(auth)/set-password/page.tsx` | `AuthPageShell` + `ResetPasswordForm variant="invite"`, referrer policy `no-referrer`. |

### Components (named exports; `components/users/` unless noted)

| Component | Notes |
| --- | --- |
| `UsersManagement` | Search `Input` (debounced, URL `?q=`), role / team / status `Select`s in the URL, "Add user" in `PermissionGate USERS.create`. `UserTable` + `ListPagination`. |
| `UserTable` | `Table` in `overflow-x-auto`. Columns: Name (+ email `text-xs text-muted-foreground`), Role, Team, Reports to ("(inactive)" suffix when needed), Status, actions. Row `DropdownMenu` (icon button `aria-label="Actions for <name>"`); items from `actions.*`; locked rows show `lockReason`. |
| `UserStatusBadge` | Active `default`, Invited `secondary`, Inactive `outline` + icon; always text. |
| `UserCreateDialog` | react-hook-form + zod: name, email, role `Select` (`listRoleOptions`, default preselected if present), team `Select` (optional, "No team"), reporting manager `UserCombobox` (optional). Success toast "Invite sent to <email>", or warning toast "User created, but the invite email could not be sent. Use Resend invite." when `inviteEmailSent` is false. |
| `UserEditDialog` | name, email; 409 → `email`. |
| `UserAssignmentDialog` | role, team, reporting manager; sends only changed keys (`null` clears); loop / manager errors on the field. |
| `UserStatusDialog` | `AlertDialog`. Deactivate: "Deactivate <name>? They are signed out immediately and cannot sign in. Their records stay assigned to them." 409 messages shown in the dialog. |
| `UserCombobox` | shadcn `Combobox` over `listUserOptions({ search })`, debounced, `excludeIds`, clearable. Precursor of `OwnerSelect`. |
| `TeamsManagement`, `TeamTable` | Search, "Add team" (`USERS.create`); columns Name, Manager, Members, actions from `actions.*` (Members action uses `actions.edit`). |
| `TeamFormDialog` | name, manager (`UserCombobox`); create also takes initial members. |
| `TeamMembersDialog` | Member list with remove buttons + `UserCombobox` to add; note "Adding a user moves them out of their current team." Saves via `setTeamMembers`. |
| `DeleteTeamDialog` | `AlertDialog`: "Delete <name>? Its N members will have no team." |
| `ListPagination` (`components/common/`) | "Page X of Y", Previous / Next, total; page in URL. |
| `ResetPasswordForm` (edit) | `variant?: "reset" \| "invite"`. Invite copy: eyebrow "Welcome", heading "Set your password", toast "Password set. Sign in to continue.", invalid link "This invite link is not valid or has expired. Ask your administrator to resend it." |

**shadcn primitives to install:** `dropdown-menu`, `combobox`. If `combobox` is unavailable for `base-maia`, report it; do not hand-roll.

**States:** tables: loading `Skeleton` rows (5 × `h-10`, `aria-busy`); empty "No users match these filters." + Clear filters / "No teams yet." + Add team when permitted; error destructive `Alert` + Retry. 404 inside a dialog → toast "This user no longer exists." and close. Submits disabled with "Saving…"; field errors `FieldError role="alert"`; other errors in `Alert` in `aria-live="polite"`. Dialogs reset on close.

**Gates:** `PermissionGate USERS.view` (pages), `USERS.create` (Add user / Add team); row actions from server `actions`; `SuperAdminGate` for roles.

---

## 7. Tests

No automated tests in this feature (developer decision, 2026-12-14). Builders run `npx tsc --noEmit`, `npm run lint`, `npm run build` (server and client) and `npm test` (existing unit suites; `permission-matrix.spec.ts` may need its ROLES expectation updated for non-Super-Admin roles).

**Stale existing DB suites (not run now; fix at the Phase 1 test run):** `server/test/roles.e2e-spec.ts` (Admin `GET /roles` 200, delegation/self-edit cases), `seed.e2e-spec.ts` (ADMIN ROLES view, `passwordSetAt`).

**Deferred automated tests (build-plan key checks):**
1. Deactivated user cannot log in: after deactivate, existing access token → 401 on `/auth/me`; refresh → 401; correct password → 401 "Invalid email or password"; reactivate → login works.
2. Team scope resolves correctly: Manager (USERS TEAM view) `GET /users` returns exactly self + managed-team members + direct reports; outsider `GET /users/:id` → 404; after `PUT /teams/:id/members` removes a member, the next request no longer lists them.
Also later: guard per role per route (incl. `@SuperAdminOnly` → 403 for Admin), last-Super-Admin, reporting loop, non-SA cannot assign or manage a wider role.

**Manual checklist (developer):**
1. As Super Admin: Settings shows Users, Teams, Roles. The matrix has no Roles row. Add user "Test Sales" (Sales) → Invited; link in console or inbox.
2. Open the link → "Set your password" → set it → sign in as Test Sales in a private window → Active.
3. Create team "Sales Team" managed by a new Manager-role user; add Test Sales. Sign in as the manager: `/settings/users` lists only the manager and Test Sales, read-only.
4. Set Test Sales' reporting manager to the manager; then set the manager's reporting manager to Test Sales → loop error.
5. Deactivate Test Sales while signed in → next action returns them to login; sign-in fails. Reactivate → sign-in works.
6. Deactivate the manager → blocked ("manages Sales Team"). Own row has no Deactivate.
7. Roles → Make default on Manager → Add user preselects Manager. Restore Sales.
8. As a new Admin user: Users/Teams work; role picker lacks Super Admin; no Roles link; `/settings/roles` access denied; `GET /roles` → 403 in devtools.
9. As Sales: no Settings link; `/settings/users` access denied.

---

## 8. Work split

1. **`db-schema`**: migration `add_user_password_set_at_and_lock_roles_module` (column, backfill, ROLES rows reset); `built-in-roles.ts` ADMIN `ROLES: NONE`; seed sets `passwordSetAt` for a newly created admin; `prisma generate`.
2. **In parallel, after 1:**
   - **`backend-api`**: `@SuperAdminOnly` + `route-access.ts` + `PermissionGuard`; roles routes switched, ROLES entry validation, `editable`/`deletable` simplification, `makeDefault` route, `listAssignableRoles`, export `RolesService`; `buildPermissionMatrix` ROLES lock; `role-escalation.ts`; `AuthService.revokeUserCredentials`, `InviteService`, invite template, `passwordSetAt` in reset; `server/src/users/{users.module, users.controller, teams.controller, users.service, teams.service, users.types}.ts` + DTOs; constants; register `UsersModule`; grep every handler for exactly one of the four access decorators.
   - **`frontend-ui`**: `TAG_TYPES`, types, `usersApi`, `rolesApi.makeDefaultRole`, `SuperAdminGate`, navigation, `MODULE_GROUPS` change, roles UI edits, shadcn installs, users/teams components and routes, `ResetPasswordForm` variant, `/set-password`.
3. **`test-writer`**: not run.
4. **`invariant-reviewer`**, then **`docs-keeper`**: build-plan 04 (and a note on 03 that roles became Super Admin only); progress-tracker (decisions, stale suites, deferred tests); ui-registry (`UserTable`/`TeamTable` list pattern, `UserStatusBadge`, `UserCombobox`, `ListPagination`, `SuperAdminGate`, `ResetPasswordForm` invite variant).

**Doc edits for the orchestrator (outside docs-keeper's files):**
- `architecture.md` Auth section: record "Roles & Permissions are Super Admin only (developer decision, 2026-12-14)"; the access decorator rule becomes "exactly one of `@Public()`, `@AuthenticatedOnly()`, `@RequirePermission(module, action)` or `@SuperAdminOnly()`"; repo tree `users/ → users, teams, invites`; data flow note that new users get an emailed set-password link.
- `code-standards.md` NestJS conventions: add `@SuperAdminOnly()` beside `@AuthenticatedOnly()`; tag list: add `Team`.
- `db-schema.md`: User gets `passwordSetAt` (null = invite pending); `PermissionModule` note "`ROLES` is not configurable: rows stay all-false; roles are Super Admin only (developer decision, 2026-12-14)"; Team: "one manager per team (required), manager need not be a member, one team per user"; `PasswordResetToken` also carries 72-hour invite links.
- `project-overview.md` Company Roles table: Super Admin row already says roles/permissions; Admin row unchanged; add the Super Admin only note under the table.
- `CLAUDE.md` Known conflicts: none needed.

---

## 9. Open questions

**Resolved 2026-12-14 (developer).** Recommended answers accepted for Q1, Q4–Q12 and Q14–Q17. Changed answers: Q2, Q3, Q13.

1. First password: emailed invite link (72 h) via the 02a token flow, `/set-password`; no temp password; no forced change.
2. **Changed:** Roles & Permissions are Super Admin only (routes, page, nav, default role); ROLES removed from the configurable matrix. Role assignment on users: non-Super-Admins assign only roles no wider than their own, never Super Admin, and manage only users whose current role they could assign; role options list only assignable roles.
3. **Changed:** creating users and changing teams, team managers/members and reporting managers are permission-based (`USERS.create` / `USERS.edit`, any scope), subject to the escalation rule and to scope over the users involved. Seeded Admin has USERS create and edit (COMPANY) but not delete.
4. One team per user; several teams per manager; manager need not be a member.
5. `Team.managerId` required.
6. Single `name`.
7. Deactivation revokes sessions and links, keeps owned records, blocked for team managers, users with active direct reports, self and the last active Super Admin.
8. Deactivate only; no hard delete.
9. Reporting loops rejected; manager active and same company; 50-hop cap; advisory lock.
10. Nobody changes their own role or deactivates themselves; non-SA cannot make themselves team or reporting manager.
11. Email globally unique, lowercase; admins may change it; change revokes outstanding links.
12. No admin-triggered reset for active users in 04.
13. **Changed (follows Q2):** make default is Super Admin only.
14. Separate `/settings/teams`.
15. No seeded users or teams.
16. Status changes and resend under `USERS.edit`; team delete under `USERS.delete`.
17. Default list shows Active + Invited.

No new package needed.
