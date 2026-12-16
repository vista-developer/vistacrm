# 03 Roles & Permissions

Build-plan item: Phase 1, feature 03.
- **Backend:** `roles` module, `PermissionGuard`, `@RequirePermission`, `ownerScope()` helper, permission matrix CRUD (Super Admin).
- **Frontend:** `/settings/roles` matrix editor, `PermissionGate`, permission-aware navigation.
- **Test:** guard tests for each built-in role and each scope (Own / Team / Company).

**Status of this contract:** draft. Sections 3 to 8 follow the recommended answer for every open question in section 9. If the developer chooses differently, the affected sections must be edited before `/build-feature 03` runs. Questions Q1 to Q5 change the API contract; answer at least those before building.

**Already decided (feature 01, developer, 2026-12-14), not reopened here:**
- RBAC follows `D:\Afrar\vistahr` (`roles.service.ts`, `permission.guard.ts`, `RolesManagement.tsx`, `RoleEditor.tsx`), minus vistahr's hardcoded per-role fallbacks.
- Super Admin (`CompanyRole.systemRole = SUPER_ADMIN`) has every permission through a code bypass. It has no `RolePermission` rows, is hidden from the matrix and is locked.
- ADMIN, MANAGER, SALES and SERVICE_STAFF are fully configurable built-in roles. Built-in roles cannot be deleted. Custom roles can be deleted only while no users hold them.
- `RolePermission`: 9 capability flags (view, create, edit, delete, import, export, assign, send, configure) and scope OWN / TEAM / COMPANY. 17 `PermissionModule` values. Default role SALES. A missing row means deny.
- Service Staff "Own" on CLIENT_SERVICES means assigned (`assigneeId`), so `ownerScope()` must take a column other than `ownerId`.

**What already exists and is reused (do not rebuild):**
- `server/src/common/authorization/is-super-admin.ts`: `isSuperAdmin(user)`.
- `server/src/common/authorization/permission-matrix.ts`: `buildPermissionMatrix(role, rows)`, which gives Super Admin all-true COMPANY.
- `server/src/common/types/auth-user.ts`: `AuthUser` with `permissions: PermissionMatrix`, `isSuperAdmin` and `managedTeamIds`.
- `AuthService.loadAuthUser` runs once per request, with no cache (plan 02 D9). Permission edits therefore reach the API on the very next request.
- `client/src/types/index.ts` has `PermissionModule`, `PermissionScope`, `PermissionFlags`, `PermissionEntry`, `PermissionMatrix` and `MeResponse`. `getMe` provides `{ type: 'User', id: 'ME' }`. `TAG_TYPES` already contains `Role`.
- `server/prisma/seed/built-in-roles.ts` has `BUILT_IN_ROLES`, `PERMISSION_MODULES` and `ALL_CAPABILITIES`. The tests use them as fixtures.

---

## 1. Goal

The developer signs in as the seeded Super Admin and opens `/settings/roles` (linked from the temporary dashboard):

1. A role list shows Admin, Manager, Sales and Service Staff with a "Built in" badge and a user count. Super Admin is not listed.
2. Selecting a role shows its 17-module permission matrix: one row per module, a scope select (Own / Team / Company) and nine capability checkboxes. Changing cells and pressing **Save changes** persists them. A toast confirms. Reloading shows the saved values.
3. **Add role** creates a custom role, starting blank or copied from an existing role. A custom role with no users can be deleted after a confirmation. A built-in role has no delete action.
4. A user on the edited role sees the change on their next request without signing in again. Their `/auth/me` permissions change at once, and their navigation updates the next time the client refetches `getMe`.
5. Signed in as a seeded **Admin** (ROLES view only by default), the developer sees the same page read-only, with a notice explaining why. Signed in as **Sales**, there is no Settings link, and `/settings/roles` shows an "access denied" panel. `GET /roles` returns 403.

The automated suites prove the guard per built-in role, the Own / Team / Company resolution of `ownerScope()`, cross-company isolation, and one happy path per roles endpoint (section 7).

---

## 2. Scope

**In**

Server:
- `common/authorization/permission-action.ts`: `PermissionAction = keyof PermissionFlags`.
- `common/authorization/has-permission.ts`: `hasPermission(user, module, action)`.
- `common/authorization/owner-scope.ts`: `ownerScope()`, `scopeUserIds()`, `isInScope()`.
- `common/decorators/require-permission.decorator.ts`: `@RequirePermission(module, action)`.
- `common/decorators/authenticated-only.decorator.ts`: `@AuthenticatedOnly()`. This is the explicit opt-out for authenticated routes that need no module permission (Q5).
- `common/guards/permission.guard.ts`: global `PermissionGuard`, registered after `JwtAuthGuard`.
- `AuthUser.teamScopeUserIds`, computed in `loadAuthUser` (Q6).
- Decorate the existing authenticated, non-public routes with `@AuthenticatedOnly()`: `GET /auth/me` and `PATCH /auth/password`. Public routes are untouched.
- `server/src/roles/` module: list, detail, create, update (full matrix replace) and delete.

Client (under `client/src/`):
- `store/api/rolesApi.ts`.
- `lib/permissions.ts` (`can()`), `lib/permission-modules.ts` (labels and groups), `lib/navigation.ts` (nav config with permission requirements).
- `hooks/usePermission.ts`.
- `components/auth/PermissionGate.tsx` and `components/auth/AccessDenied.tsx`.
- `components/settings/SettingsNav.tsx`.
- `components/roles/*` (section 6).
- Routes `app/(protected)/settings/{layout,page}.tsx` and `app/(protected)/settings/roles/page.tsx`.
- A permission-gated Settings link on `DashboardPlaceholder`.
- `getMe` refresh on window focus and after any 403 (Q4).

**Out**
- User create / deactivate / role assignment, team CRUD, and changing which role is the default (`isDefault`). These belong to feature 04 (Q10).
- A role-options endpoint for the user form (04, forward note in section 5).
- `AppShell`, sidebar and mobile bottom nav (05). 03 only provides `lib/navigation.ts`, which 05 renders.
- `AuditLog` writes (08, Q12).
- Any owned business model. `ownerScope()` is proven against the `User` table (section 7) until owned models arrive in 06.
- New `PermissionModule` values (plan-01 Q5 is still open).
- Client test runner (none approved).

---

## 3. Prisma changes

None. `CompanyRole`, `RolePermission`, `User` and `Team` already have every column this feature needs.
- No migration.
- No seed change, so `seed.e2e` and `schema-constraints.e2e` are not rerun (section 7).

Integrity rules the database does not enforce, which the roles service must enforce on every write:
- `RolePermission.companyId` must equal its role's `companyId`. The service always writes `companyId = user.companyId`, and only for a role it loaded with `where: { id, companyId: user.companyId }`.
- A configurable role always has exactly 17 rows (one per module). Create and update write all 17.
- The Super Admin role never gets rows.
- Custom role `code` is derived from the name once at creation and never changes. It must satisfy the existing CHECK `CompanyRole_code_format_check` (`^[A-Z][A-Z0-9_]*$`). See section 5, "Code generation".

---

## 4. API contract

Envelope, validation pipe and error filter are as built in 02:
- Success: `{ success: true, data }`.
- Error: `{ success: false, error }`.
- `fieldErrors` appears only on validation 400s.
- There is no route prefix.

### 4.1 Guard behaviour (applies to every route from now on)

`PermissionGuard` is a global `APP_GUARD`, registered in `AppModule` **after** `JwtAuthGuard` so that `request.user` is set. It resolves metadata with `Reflector.getAllAndOverride` (handler first, then class):

| Route metadata | Result |
| --- | --- |
| `@Public()` | allow (no user needed) |
| `@AuthenticatedOnly()` | allow any authenticated user |
| `@RequirePermission(module, action)` | allow when `hasPermission(user, module, action)`; otherwise `403` |
| none of the above | `403`. Default deny (Q5), so a route that forgets its decorator fails closed. |

- 403 body: `{ success: false, error: "You do not have permission to do this." }`. Always 403, never 401, so the client's refresh-on-401 logic does not fire.
- `hasPermission(user, module, action)`:
  1. If `isSuperAdmin(user)`, return `true` before reading the matrix. This is the "immutable recovery bypass".
  2. Otherwise return `user.permissions[module][action]`. `buildPermissionMatrix` already fills every module, deny by default.
- `PermissionAction` = `'view' | 'create' | 'edit' | 'delete' | 'import' | 'export' | 'assign' | 'send' | 'configure'`.
- `@RequirePermission(module: PermissionModule, action: PermissionAction): MethodDecorator & ClassDecorator` takes a single requirement. There is no any-of form.
- `AppController` `GET /health` stays `@Public()`.
- `AuthController`:
  - `GET /auth/me` and `PATCH /auth/password` get `@AuthenticatedOnly()`;
  - login, refresh, logout, forgot-password and reset-password are already `@Public()`.
- `backend-api` greps every controller and confirms each handler carries exactly one of the three decorators.

### 4.2 Shared response types

```ts
type RolePermissionEntry = {
  module: PermissionModule;
  scope: PermissionScope;
  view: boolean; create: boolean; edit: boolean; delete: boolean; import: boolean;
  export: boolean; assign: boolean; send: boolean; configure: boolean;
}; // same flag names as PermissionEntry in /auth/me

type RoleSummary = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  systemRole: SystemRole | null;   // never 'SUPER_ADMIN' in responses (Q9)
  isSystem: boolean;               // built-in
  isDefault: boolean;
  userCount: number;               // all users holding the role, active or not
  updatedAt: string;               // ISO
  editable: boolean;               // caller may PUT this role (server still enforces)
  deletable: boolean;              // caller may DELETE this role now
  lockReason: string | null;       // human text shown when !editable or !deletable, else null
};

type RoleDetail = RoleSummary & {
  permissions: RolePermissionEntry[]; // exactly 17, in PermissionModule enum order
};

type Paginated<T> = { items: T[]; total: number; page: number; limit: number };
```

How `editable`, `deletable` and `lockReason` are computed (first match wins; the same rules the service enforces):

1. Caller lacks `ROLES.edit`: `editable = false`, reason "You can view roles but not change them."
2. Caller is not Super Admin and holds this role: `editable = false`, `deletable = false`, reason "You cannot change the role you hold." (Q3)
3. `deletable`:
   - false if the caller lacks `ROLES.delete`;
   - false if the role is built-in ("Built-in roles cannot be deleted.");
   - false if `userCount > 0` ("Move its N users to another role first.");
   - false if the role is default ("The default role cannot be deleted.").

`lockReason` holds the first reason that applies.

### 4.3 Routes

All routes are under `@Controller('roles')`. Every query filters `companyId: user.companyId`. `:id` uses `ParseUUIDPipe`, so a malformed id → 400.

#### `GET /roles`: `@RequirePermission(ROLES, 'view')`

`ListRolesDto` (query):

| Field | Rules |
| --- | --- |
| page | `@IsOptional() @Type(() => Number) @IsInt() @Min(1)`, default 1 |
| limit | `@IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)`, default 50 |
| search | `@IsOptional() @Transform(trim) @IsString() @MaxLength(80)`. Case-insensitive `contains` on `name`. |
| sort | `@IsOptional() @IsIn(['name', '-name'])`. Default order is `isSystem desc, name asc`. |

Response `200`: `Paginated<RoleSummary>`.
- The Super Admin role is excluded with `OR: [{ systemRole: null }, { systemRole: { not: 'SUPER_ADMIN' } }]`. A bare `not` would also drop custom roles, because SQL `<>` never matches NULL. `total` excludes it too.

Errors: `400` validation, `401`, `403`.

#### `GET /roles/:id`: `@RequirePermission(ROLES, 'view')`

Response `200`: `RoleDetail`. Permissions are built from the rows; a module without a row is reported all false at OWN (same rule as `buildPermissionMatrix`).

Errors:
- `400` bad uuid;
- `401`, `403`;
- `404` "Role not found": unknown id, id from another company, **or the Super Admin role** (hidden, Q9).

#### `POST /roles`: `@RequirePermission(ROLES, 'create')`

`CreateRoleDto`:

| Field | Rules |
| --- | --- |
| name | `@Transform(trim)`, `@IsString()`, `@Length(2, 80)` |
| description | `@IsOptional()`, `@Transform(trim)`, `@IsString()`, `@MaxLength(300)`. An empty string is stored as null. |
| permissions | `@IsArray()`, `@ArrayMinSize(MODULE_COUNT)`, `@ArrayMaxSize(MODULE_COUNT)`, `@ArrayUnique((p) => p.module)`, `@ValidateNested({ each: true })`, `@Type(() => RolePermissionDto)` |

`MODULE_COUNT = Object.values(PermissionModule).length` (17), exported from `common/authorization/permission-action.ts`. Never hardcode 17.

`RolePermissionDto`:

| Field | Rules |
| --- | --- |
| module | `@IsEnum(PermissionModule)` |
| scope | `@IsEnum(PermissionScope)` |
| view, create, edit, delete, import, export, assign, send, configure | each `@IsBoolean()`, required |

Additional service validation, returned as a 400 with `fieldErrors` keyed `permissions.<index>.view` so that it reaches the client like DTO errors:
- **View rule (Q8):** if any capability other than `view` is true, `view` must be true. The message is "<Module label> needs View when other actions are on."
- `ArrayUnique` plus the size check guarantee all 17 modules are present.

Response `201`: `RoleDetail` (`isSystem = false`, `systemRole = null`, `isDefault = false`, `userCount = 0`).

Errors:
- `400` validation;
- `401`;
- `403` guard;
- `403` escalation (Q3): "You cannot grant access you do not have: <Module label> <Action>". Only for non-Super-Admin callers;
- `409` "A role with this name already exists". The name check is case-insensitive in the service, with Prisma `P2002` on `(companyId, name)` as a backstop.

#### `PUT /roles/:id`: `@RequirePermission(ROLES, 'edit')`

Full replace of name, description and the full matrix. Body `UpdateRoleDto` has the same fields and rules as `CreateRoleDto`; all three are required on every call, and description may be omitted to clear it.

Response `200`: `RoleDetail`.

Errors:
- `400` validation or the view rule;
- `401`;
- `403` guard;
- `403` "The Super Admin role cannot be changed." (Super Admin id; checked before validation of the matrix);
- `403` "You cannot change the role you hold." (non-Super-Admin caller whose `companyRole.id === id`, Q3);
- `403` escalation (Q3);
- `404` unknown or other company;
- `409` duplicate name.

#### `DELETE /roles/:id`: `@RequirePermission(ROLES, 'delete')`

No body, so no DTO is needed. The "every POST/PATCH/DELETE has a DTO" invariant is met by `ParseUUIDPipe` on the only input.

Response `200`: `{ id: string }`.

Errors (checked in this order):
1. `404` unknown or other company;
2. `403` "The Super Admin role cannot be deleted.";
3. `403` "Built-in roles cannot be deleted.";
4. `403` "You cannot delete the role you hold." (non-Super-Admin);
5. `409` "The default role cannot be deleted.";
6. `409` "Move its N users to another role before deleting it.".

---

## 5. Service rules

### `RolesService`

- **Company scope:** every read and write uses `where: { id, companyId: user.companyId }` or `companyId: user.companyId`. `companyId` never comes from input (db-schema: "authenticated services derive `companyId` from the server-verified user, never from request input"). A role of another company is indistinguishable from a missing one (404).
- **`ownerScope()` does not apply:** roles are company configuration, not owned records. ROLES scope has no effect on these endpoints; the capability flags alone decide.
- **Super Admin lock:** identified only by `systemRole === SystemRole.SUPER_ADMIN`, never by name or code.
  - Excluded from the list.
  - 404 on detail.
  - 403 on PUT and DELETE.
  - The service never creates `RolePermission` rows for it.
- **Self-edit and escalation (Q3),** applies only when the caller is not Super Admin:
  - The caller cannot PUT or DELETE the role they hold (`user.companyRole.id`).
  - On POST and PUT, every capability set to true for a module must also be true in the caller's own `user.permissions[module]`.
  - Scope may not be wider than the caller's scope for that module (OWN < TEAM < COMPANY), but only where the submitted row has `view = true`. An all-false row carries no access, so its scope is ignored.
  - Comparison runs against the submitted matrix, not the diff. A caller can never save a role that exceeds their own access, even for cells they did not touch.
- **Create** (`$transaction`, callback form only, plan 02 D14):
  1. Case-insensitive name check.
  2. `code = nextCode(companyId, name)`.
  3. Create the `CompanyRole` with `isSystem = false`, `systemRole = null`, `isDefault = false`.
  4. `createMany` the 17 rows with `companyId = user.companyId`.
  5. Re-read the role as `RoleDetail`.
- **Update** (`$transaction`):
  1. Load the role with company scope.
  2. Apply the lock, self-edit and escalation checks.
  3. Update `name` and `description` (built-in roles may be renamed; `code` and `systemRole` are never changed).
  4. `deleteMany` the role's rows, then `createMany` the 17 submitted rows.
  5. Re-read.
  This is the "Saving a matrix rewrites the role's 17 rows in one `$transaction`" rule from plan 01.
- **Delete:** run the checks in section 4 order, then `companyRole.delete`. Rows cascade (`onDelete: Cascade`). The `User.companyRoleId` FK (`Restrict`) is the backstop: Prisma `P2003` → 409 with the same "Move its users" message.
- **Code generation** (`nextCode`, adapted from vistahr):
  1. `base` = name uppercased, with runs of non `[A-Z0-9]` replaced by `_` and leading/trailing `_` trimmed.
  2. If `base` is empty or does not start with `A-Z`, prefix it with `ROLE_`.
  3. Truncate to 60 characters.
  4. If `base` equals a `SystemRole` value (possible once a built-in role has been renamed), treat it as taken so it gets a suffix.
  5. Find existing codes with `startsWith: base` and append `_2`, `_3` and so on until the code is free.
  Code never changes after creation.
- **Errors:**
  - Prisma `P2002` on name → 409.
  - Anything else is logged as `[roles:<method>]` (Prisma name and code only, as the filter does) and rethrown as `InternalServerErrorException('Failed to save role')`.
  - Raw Prisma text is never returned.
- **Last write wins** on concurrent edits of the same role (Q14).

### `ownerScope()` and friends (`common/authorization/owner-scope.ts`), pure and synchronous (Q7)

```ts
type ScopeFilter<F extends string> = { [K in F]?: string | { in: string[] } };

/** Owner ids visible to the user for a module; null means the whole company. */
function scopeUserIds(user: AuthUser, module: PermissionModule): string[] | null;

/** Prisma where-fragment. Callers add companyId and archivedAt themselves (code-standards example). */
function ownerScope<F extends string = 'ownerId'>(user: AuthUser, module: PermissionModule, field?: F): ScopeFilter<F>;

/** Single-record check for detail/update paths after a company-scoped load. */
function isInScope(user: AuthUser, module: PermissionModule, ownerValue: string | null): boolean;
```

| Effective scope | `scopeUserIds` | `ownerScope(user, m, f)` |
| --- | --- | --- |
| Super Admin (any module) | `null` | `{}` |
| COMPANY | `null` | `{}` |
| TEAM | `user.teamScopeUserIds` | `{ [f]: { in: user.teamScopeUserIds } }` |
| OWN | `[user.id]` | `{ [f]: user.id }` |

- Architecture: "Every service method that lists or mutates owned records takes the current user and applies the permission row's scope:"
  - "**Own** → `ownerId = user.id`";
  - "**Team** → `ownerId IN (user.id + users in teams the user manages + users whose reportingManagerId is the user)`";
  - "**Company** → company only".
- `field` lets a module resolve Own by another column, as plan-01 R2 requires (CLIENT_SERVICES → `'assigneeId'`, feature 24). That is no wider than Own.
- `isInScope` with a `null` owner value returns true only for COMPANY scope or Super Admin.
- Code-standards: "`ownerScope(user, module)` (in `common/`) is the single place that turns Own / Team / Company scope into a Prisma `where` fragment. Never re-implement it inline."
- `ownerScope` does not check capabilities; the guard does that.

### `AuthUser.teamScopeUserIds` (Q6)

- Added to `AuthUser` in `common/types/auth-user.ts` as `teamScopeUserIds: string[]`. It is deduplicated and always contains `user.id`.
- `loadAuthUser` extends `AUTH_USER_SELECT` with:
  - `managedTeams: { select: { id: true, members: { select: { id: true, companyId: true } } } }`;
  - `directReports: { select: { id: true, companyId: true } }`.
  The ids are `[user.id, ...members of managed teams, ...direct reports]`, keeping only entries whose `companyId === user.companyId` (cross-company FKs are not blocked by the DB; plan 01 section 5). It stays one Prisma call per request.
- The ids are **direct** only: not transitive, not reports-of-reports (architecture wording). Deactivated users are included, so a manager still sees records owned by someone who left.
- `managedTeamIds` stays as it is.
- `MeResponse` is unchanged: the client does not need the ids.

### Invariants that apply (quoted from `architecture.md`)

- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." Roles are not owned records, but company scope applies.
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." This also applies to PUT here.
- "`PermissionGuard` + `@RequirePermission(module, action)` protects every module route. Super Admin keeps an immutable recovery bypass."
- "Titles such as Manager or Director carry no hardcoded authority; the company role decides." Only `SUPER_ADMIN` is special-cased; the other four built-in roles have no code-level authority.
- "Frontend mirrors this with `PermissionGate` and permission-aware navigation — UX only, never the boundary."
- "Permissions are module rows. Adding a module = one `PermissionModule` value + seeded permission rows; guards and UI gates are generic." Nothing in 03 may hardcode the module list. Server code uses `Object.values(PermissionModule)`; the client uses the `PERMISSION_MODULE_META` record, which is typed `Record<PermissionModule, …>` so a new enum value fails typecheck until it is labelled.

### Events and audit

- Domain events: none emitted or consumed.
- AuditLog: none, because the model arrives in 08 (Q12). Instead, after every successful create, update and delete, log one structured line at `log` level: `[roles:<method>] actor=<userId> role=<roleId> code=<code>`. Updates also get `changedModules=<comma list>`. No user data beyond ids.
- Forward note for 08: add `AuditLog` writes (`role.created`, `role.updated` with before/after matrix, `role.deleted`) inside the same transactions.

### Forward notes

- **04 Users & Teams:**
  - The user form needs a role picker for callers with `USERS.create` or `USERS.edit` but not `ROLES.view`. Add `GET /users/role-options` under `USERS` permissions there; do not loosen `GET /roles`.
  - Only a Super Admin may assign the Super Admin role.
  - Changing `isDefault` is built in 04 (Q10); the Super Admin role can never be default.
- **05 AppShell:** render the nav from `client/src/lib/navigation.ts` with `visibleNavItems(me)`; do not re-derive permissions.
- **06 onward:** every owned-record service uses `ownerScope` / `isInScope`; every controller handler carries `@RequirePermission`.

---

## 6. Frontend contract

All paths are under `client/src/`. `frontend-ui` reads `client/node_modules/next/dist/docs/` for nested layouts and `redirect` before writing routes (per `client/AGENTS.md`).

### Types (`types/index.ts`, additions)

- `PermissionAction = keyof PermissionFlags`.
- `RolePermissionEntry`, `RoleSummary`, `RoleDetail` and `Paginated<T>` exactly as in section 4.2.
- `SaveRoleRequest = { name: string; description?: string; permissions: RolePermissionEntry[] }`.
- `ListRolesParams = { page?: number; limit?: number; search?: string; sort?: 'name' | '-name' }`.

### `store/api/rolesApi.ts` (`baseApi.injectEndpoints`)

| Endpoint | Kind | Request | Response | Tags |
| --- | --- | --- | --- | --- |
| `listRoles` | query | `GET /roles` with `ListRolesParams` (the editor calls `{ limit: 100 }`) | `Paginated<RoleSummary>` | `providesTags: (r) => [{ type: 'Role', id: 'LIST' }, ...(r?.items.map(({ id }) => ({ type: 'Role', id })) ?? [])]` |
| `getRole` | query | `GET /roles/:id` | `RoleDetail` | `providesTags: (_r, _e, id) => [{ type: 'Role', id }]` |
| `createRole` | mutation | `POST /roles` `SaveRoleRequest` | `RoleDetail` | `invalidatesTags: [{ type: 'Role', id: 'LIST' }]` |
| `updateRole` | mutation | `PUT /roles/:id` `{ id } & SaveRoleRequest` | `RoleDetail` | `invalidatesTags: (_r, _e, { id }) => [{ type: 'Role', id }, { type: 'Role', id: 'LIST' }, { type: 'User', id: 'ME' }]` |
| `deleteRole` | mutation | `DELETE /roles/:id` | `{ id: string }` | `invalidatesTags: (_r, _e, id) => [{ type: 'Role', id }, { type: 'Role', id: 'LIST' }]` |

`updateRole` invalidates `ME` because the editor's own matrix could be affected in future answers to Q3. This is cheap.

### Permission freshness (Q4)

- `store/index.ts`: call `setupListeners(store.dispatch)` once in `StoreProvider` and mark `getMe` with `refetchOnFocus: true`.
- `store/api/baseApi.ts`: when any request returns **403**, dispatch `baseApi.util.invalidateTags([{ type: 'User', id: 'ME' }])`. The UI then catches up to a permission change made by someone else. The original 403 error is still returned to the caller.

### Lib and hooks

- `lib/permissions.ts`: `can(me: MeResponse | undefined, module, action): boolean`. Returns `false` when `me` is undefined. For Super Admin it returns `true` straight away. The server already sends an all-true matrix for Super Admin, so this short-circuit is defensive only.
- `hooks/usePermission.ts`: `usePermission(module, action): boolean` reads `useGetMeQuery()` and calls `can`.
- `lib/permission-modules.ts`:
  - `PERMISSION_MODULE_META: Record<PermissionModule, { label: string; description: string; group: ModuleGroup }>`.
  - `MODULE_GROUPS` in display order:
    - Sales: Leads, Contacts, Accounts, Deals, Quotations, Proformas;
    - Finance: Billing;
    - Delivery: Client services, Catalog, Reminders;
    - Work: Activities, Tasks;
    - Administration: Reports, Users, Roles, Settings, Imports.
  - `CAPABILITIES: { action: PermissionAction; label: string }[]` with the project-overview labels: View, Add, Edit, Delete, Import, Export, Assign, Send, Configure.
  - `SCOPE_LABELS`: OWN "Own", TEAM "Team", COMPANY "Company".
  - `emptyPermissions()` and `normalizePermissions(entries)`, which always return 17 entries in enum order.
  - Descriptions are one line each. ACCOUNTS says "All outside companies; also gates the Clients view" (db-schema).
- `lib/navigation.ts` (Q11):
  - `NAV_ITEMS: { label; href; icon; requires: { module; action } | null }[]`. It holds only destinations whose pages exist. In 03 these are Dashboard (`requires: null`) and Settings (visible when the user can view any settings sub-page).
  - `SETTINGS_ITEMS` holds Roles (`ROLES.view`). Profile is reached from the header in 05, not from the nav.
  - `visibleNavItems(me)` and `visibleSettingsItems(me)` filter by `can`.
  - Each later feature appends its own item when its page ships. No dead links.

### Components (named exports)

| Component | File | Notes |
| --- | --- | --- |
| `PermissionGate` | `components/auth/PermissionGate.tsx` | Props `{ module; action; fallback?: ReactNode; children }`. Renders `children` when `usePermission` is true, otherwise `fallback ?? null`. While `getMe` is loading it renders nothing (AuthGate already shows the skeleton). Comment: UX only. |
| `AccessDenied` | `components/auth/AccessDenied.tsx` | `Alert` with title "You don't have access to this page" and a line telling the user to ask an administrator. Includes a link back to `/dashboard`. |
| `SettingsNav` | `components/settings/SettingsNav.tsx` | `nav` with `aria-label="Settings"`; vertical list of `visibleSettingsItems(me)` links. Active item uses foreground emphasis plus `bg-muted` (ui-rules). Horizontal scroll row below `lg`. |
| `RolesManagement` | `components/roles/RolesManagement.tsx` | Page body. Holds `listRoles({ limit: 100 })`, the selected role id (in URL query `?role=<id>` per ui-rules "filter state lives in the URL query"), the "Add role" button (shown when `usePermission('ROLES','create')`) and the two-pane layout. |
| `RoleList` | `components/roles/RoleList.tsx` | Card listing roles as buttons with `aria-current`, name, user count and Badges "Built in" / "Default". Ghost and secondary Button variants, as in vistahr. |
| `RoleEditor` | `components/roles/RoleEditor.tsx` | `getRole(id)`. react-hook-form + zod: name (2–80), description (≤300), `permissions` (17). Header: name, badges, Save changes / Discard buttons shown when `editable`. Read-only `Alert` with `lockReason` when not editable. Role details Card (Input, Textarea). Then `PermissionMatrixTable`. Delete button (destructive outline) shown when `deletable`, opens `DeleteRoleDialog`. Server field errors map onto fields; 409 maps to `name`; 403 and others go to a destructive `Alert` in an `aria-live="polite"` wrapper. Success: sonner toast "Role saved". |
| `PermissionMatrixTable` | `components/roles/PermissionMatrixTable.tsx` | Detailed below. |
| `RoleCreateDialog` | `components/roles/RoleCreateDialog.tsx` | `Dialog` with name, description and a "Start from" `Select` (Blank, or any listed role). Choosing a role fetches it and copies its permissions client-side; there is no server parameter. Submit sends the full 17-entry matrix. On success, select the new role and show a toast. The form resets on close. |
| `DeleteRoleDialog` | `components/roles/DeleteRoleDialog.tsx` | `AlertDialog` with "Delete the <name> role? This cannot be undone." and a destructive confirm that is disabled while pending. 409/403 messages show inside the dialog. |
| `UnsavedChangesDialog` | `components/roles/UnsavedChangesDialog.tsx` | `AlertDialog` shown when the user selects another role while the editor is dirty: "Discard unsaved changes?" with Keep editing / Discard. |

`PermissionMatrixTable` details:
- shadcn `Table` in an `overflow-x-auto` wrapper; tables scroll horizontally on small screens.
- Columns: Module (label plus `text-xs text-muted-foreground` description), Scope, then the nine capability columns. Group header rows per `MODULE_GROUPS`, as a `TableRow` with one `TableCell colSpan`, `text-xs font-medium text-muted-foreground`.
- Each cell is a `Checkbox` with `aria-label="<Module> – <Capability>"`. Scope is a `Select` (`h-8`) with `aria-label="<Module> data scope"`.
- **View rule in the UI (Q8):** checking any capability also checks View. Unchecking View clears the other eight. The server enforces the same rule.
- When the row has no View, the Scope select is disabled, and the stored scope is kept as it is.
- All controls are disabled when `!editable`.
- The column header for each capability has a visible text label; colour is never the only signal.
- The module column may be `sticky left-0 bg-card` via `className` on the cells. Never edit `components/ui/table.tsx`.

### Routes

| Route | File | Notes |
| --- | --- | --- |
| settings layout | `app/(protected)/settings/layout.tsx` | Server Component: page title "Settings" (`text-2xl font-semibold tracking-tight`), then `lg:grid-cols-[14rem_minmax(0,1fr)] gap-6` with `<SettingsNav />` (a client component) and `children`. |
| `/settings` | `app/(protected)/settings/page.tsx` | Client component. If `visibleSettingsItems(me)` is non-empty, `router.replace` to the first item. Otherwise `<AccessDenied />`. |
| `/settings/roles` | `app/(protected)/settings/roles/page.tsx` | Server Component shell: section title "Roles & permissions" (`text-base font-semibold`) plus supporting text, then `<PermissionGate module="ROLES" action="view" fallback={<AccessDenied />}><RolesManagement /></PermissionGate>`. `RolesManagement` reads `useSearchParams`, so it is wrapped in `Suspense`. |

`DashboardPlaceholder` gains a "Settings" secondary link inside `PermissionGate`-equivalent logic (`visibleSettingsItems(me).length > 0`). The developer can then reach the page until 05 adds the shell.

### shadcn primitives to install (CLI with the existing `components.json`; never edit generated files)

`table`, `checkbox`, `select`, `dialog`, `alert-dialog`, `textarea`.

Already installed: alert, badge, button, card, field, input, label, separator, skeleton, sonner.

If a primitive is unavailable for `base-maia`, report it. Do not hand-roll a replacement.

Icons are Hugeicons only (`@hugeicons/react`, `@hugeicons/core-free-icons`). Choose the closest names after checking the package: e.g. `UserShield01Icon` for roles, `Add01Icon`, `Delete02Icon`, `LockIcon`, `FloppyDiskIcon`.

### States

| Surface | Loading | Empty | Error |
| --- | --- | --- | --- |
| Role list | `Skeleton` rows (4 × `h-10`) with `aria-busy` | "No roles yet." plus Add role when permitted. With only Super Admin, the list is empty. | Destructive `Alert` "Roles could not be loaded." with a Retry button (`refetch`) |
| Role editor | Skeleton card plus matrix skeleton | "Select a role to view its permissions." when nothing is selected | Destructive `Alert` with Retry. A 404 (role deleted elsewhere) shows "This role no longer exists." and clears `?role` |
| Save / create / delete | Button disabled with "Saving…" / "Creating…" / "Deleting…" | n/a | Field errors inline with `role="alert"`; other errors in an `Alert` in a live region |
| Page access | via `AuthGate` | n/a | `AccessDenied` when lacking `ROLES.view` |

### `PermissionGate` usage in 03

- Page gate on `/settings/roles` (`ROLES.view`).
- Add role (`ROLES.create`).
- Save and delete visibility come from the server's `editable` and `deletable`, which also cover the self-role and built-in rules. Do not recompute them client-side.
- Settings link on the dashboard and `SettingsNav` via `visibleSettingsItems`.

---

## 7. Tests

Lean set, per the developer's preference: permission and scope guard tests per built-in role and per scope, cross-company isolation, and one happy path per new endpoint.

### Unit (`npm test`, no DB), `test-writer`

1. `PermissionGuard` (`server/src/common/guards/permission.guard.spec.ts`), with a real `Reflector` and a fake `ExecutionContext`:
   - `@Public()` → allowed with no user;
   - `@AuthenticatedOnly()` → allowed;
   - no metadata → `ForbiddenException`;
   - handler metadata overrides class metadata.
   - For each built-in role, table-driven from `BUILT_IN_ROLES`: for each of the 17 modules × 9 actions, the result equals the seeded flag. SUPER_ADMIN → always allowed, even when given an all-false `permissions` object. This proves the bypass is checked first.
2. `ownerScope` / `scopeUserIds` / `isInScope` (`owner-scope.spec.ts`):
   - OWN → `{ ownerId: user.id }`;
   - TEAM → `{ ownerId: { in: teamScopeUserIds } }`;
   - COMPANY → `{}`;
   - Super Admin → `{}` even when its row says OWN;
   - a custom field (`'assigneeId'`) is used as the key;
   - `isInScope` with a null owner → true only for COMPANY or Super Admin.

### DB suites (`npm run test:db`, rolled-back transactions on the dev DB), `test-writer`

Add `roles` and `owner-scope` to the `jest-db.json` `testRegex`, and exclude them from `jest-e2e.json`. Use `createTestApp`, `mkBuiltInRole`, `mkLoginUser` and `login` from `test/helpers/app.ts`. Each test builds its own company.

**`server/test/roles.e2e-spec.ts`**

- *Guard per built-in role* (table-driven, seeded default matrix):

  | Role | `GET /roles`, `GET /roles/:id` | `POST`, `PUT`, `DELETE` |
  | --- | --- | --- |
  | SUPER_ADMIN | 200 | 2xx |
  | ADMIN | 200 | 403 |
  | MANAGER | 403 | 403 |
  | SALES | 403 | 403 |
  | SERVICE_STAFF | 403 | 403 |

  Every 403 has the envelope `{ success: false, error: "You do not have permission to do this." }`.

- *Delegation and self-edit (Q3):* a custom role "Role Admin" with ROLES view/create/edit/delete at COMPANY plus LEADS V C E at OWN.
  - It can PUT the SALES role → 200.
  - It cannot PUT its own role → 403.
  - It cannot grant LEADS delete or LEADS TEAM on SALES → 403 escalation.
  - It cannot DELETE its own role → 403.
- *Super Admin lock:*
  - not in `GET /roles` items or `total`;
  - `GET /roles/<superAdminId>` → 404;
  - `PUT` → 403;
  - `DELETE` → 403;
  - after any successful PUT on another role, the Super Admin role still has 0 rows.
- *Edits take effect next request:* the Super Admin PUTs SALES with ROLES.view on. A Sales user's existing access token then gets `GET /roles` → 200 without re-login, and their `/auth/me` shows `ROLES.view = true`.
- *Cross-company isolation:* company B has its own roles and its own Super Admin user.
  - Company A's Super Admin: `GET /roles` never lists B's roles.
  - `GET`, `PUT` and `DELETE /roles/<B role id>` → 404, and B's rows are unchanged.
- *Happy path per endpoint* (as Super Admin):
  1. `GET /roles` → `{ items, total, page: 1, limit: 50 }`, 4 built-in items, `userCount` correct.
  2. `GET /roles/:id` → 17 permissions in enum order, equal to `BUILT_IN_ROLES` for that role.
  3. `POST /roles` "Senior Sales" → 201:
     - `code = 'SENIOR_SALES'`, `isSystem = false`;
     - exactly 17 rows in the DB with `companyId` equal to the role's;
     - a second POST with "senior sales" → 409.
  4. `PUT /roles/:id` on MANAGER → 200: rename kept; the changed row persisted; still 17 rows; `code` unchanged.
  5. `DELETE /roles/:id` on the custom role with no users → 200 `{ id }`, and its rows are gone. With one user → 409. On a built-in role → 403.
- *Validation* (one case each):
  - 16 entries → 400;
  - a duplicate module → 400;
  - `create = true` with `view = false` → 400 with `fieldErrors["permissions.<i>.view"]`;
  - an unknown body field → 400.

**`server/test/owner-scope.e2e-spec.ts`** (each scope against real data, using the `User` table and `field = 'id'` as the stand-in owned column)

- Fixture in one company:
  - manager M;
  - team T managed by M with members A and B;
  - C, who reports directly to M and is not in T;
  - D, who is unrelated;
  - E, an inactive member of T;
  - D2, who reports to A (tests non-transitivity).
  - Company B has user X with `reportingManagerId` pointing at M. This is a cross-company FK planted directly to prove the company filter.
- Load `AuthUser` through `AuthService.loadAuthUser` for a real session. Then run `prisma.user.findMany({ where: { companyId: user.companyId, ...ownerScope(user, 'USERS', 'id') } })`:
  - **Own** (role with USERS OWN) → `[M]`;
  - **Team** → `{M, A, B, C, E}`: not D, not D2 (not transitive), not X (other company);
  - **Company** → every user of company A, none of company B;
  - **Super Admin** → every user of company A.
- `isInScope` agrees with the query result for each user id in the fixture.

### Suites to run

- `cd server && npm test`: all unit suites, including the existing ones.
- `cd server && npm run test:db -- roles owner-scope auth password-reset`:
  - the two new suites;
  - `auth` and `password-reset` again, because the global `PermissionGuard` and the `@AuthenticatedOnly()` change touch their routes, and `loadAuthUser` changed.
  - Not `seed.e2e` or `schema-constraints.e2e`: no schema or seed change.
- Client: no runner is approved. `npx tsc --noEmit`, `npm run lint` and `npm run build` cover it.

### Manual test (developer), from build-plan 03

1. Sign in as the seeded Super Admin → dashboard shows a Settings link → `/settings/roles`. Four roles are listed; Super Admin is absent.
2. Select Sales. Turn on Reports Export, then Save → toast. Reload → the change is still there.
3. Add role "Senior Sales", starting from Sales → it appears with 0 users. Delete it → it is gone.
4. Using a Sales user created in Prisma Studio (users UI arrives in 04), sign in in a second browser. There is no Settings link, and `/settings/roles` shows the access-denied panel.
5. As Super Admin, give Sales ROLES View and save. In the Sales browser, focus the window → the Settings link appears and the matrix opens read-only, with the notice.
6. As Admin, the page is read-only with "You can view roles but not change them."

---

## 8. Work split

Prisma section is "None", so `db-schema` does not run. Sections 3 to 6 are complete for the recommended answers, so backend and frontend can run in parallel once the developer has answered section 9 (at least Q1 to Q5).

1. **In parallel:**
   - **`backend-api`:**
     - `common/authorization/{permission-action, has-permission, owner-scope}.ts`;
     - `common/decorators/{require-permission, authenticated-only}.decorator.ts`;
     - `common/guards/permission.guard.ts` registered as the second `APP_GUARD`;
     - `AuthUser.teamScopeUserIds` and the `loadAuthUser` select change;
     - `@AuthenticatedOnly()` on `GET /auth/me` and `PATCH /auth/password`;
     - `server/src/roles/{roles.module, roles.controller, roles.service}.ts` with `dto/{list-roles, create-role, update-role, role-permission}.dto.ts` and `roles.types.ts`;
     - import `RolesModule` in `AppModule`;
     - grep that every handler has exactly one of `@Public`, `@AuthenticatedOnly` or `@RequirePermission`.
   - **`frontend-ui`:**
     - shadcn CLI installs;
     - types, `rolesApi`, `baseApi` 403 → invalidate ME, `setupListeners` and `refetchOnFocus`;
     - lib files and hook;
     - `PermissionGate`, `AccessDenied`, `SettingsNav` and the roles components;
     - settings routes;
     - the dashboard link.
     It builds against section 4 and does not need the server running to typecheck.
2. **`test-writer`** (after 1): unit specs and the two DB suites; `jest-db.json` / `jest-e2e.json` regex updates. It runs the suites listed in section 7.
3. **`invariant-reviewer`**, then **`docs-keeper`**. `docs-keeper`:
   - marks build-plan 03;
   - records the decisions from section 9 and the verification in `progress-tracker.md`;
   - registers `PermissionGate`, `AccessDenied`, `SettingsNav`, `PermissionMatrixTable`, `RoleList` / `RoleEditor` (two-pane settings editor) and the settings layout in `ui-registry.md`;
   - adds the forward notes to build-plan 04 (role options endpoint, `isDefault`), 05 (`lib/navigation.ts`) and 08 (role audit writes).

**Doc edits outside docs-keeper's files** (for the orchestrator):
- `architecture.md` Auth section:
  - "`@CurrentUser()` injects … managed team ids" → add "and `teamScopeUserIds`".
  - Add: routes without `@Public`, `@AuthenticatedOnly` or `@RequirePermission` are denied.
- `code-standards.md` NestJS conventions: add `@AuthenticatedOnly()` beside `@Public()`.

---

## 9. Open questions

**Resolved 2026-12-14:** the developer accepted every recommended answer (Q1–Q15). Q1 confirmed: admins can create and delete custom roles; built-in roles cannot be deleted. Single company per deployment (v1); "companies" means the one firm.

Every item has a recommended answer, which sections 3 to 8 already follow. Q1 to Q5 change routes or authorization and should be answered before building. The others can be accepted as recommended.

1. **Custom roles: can they be created and deleted, or are only the built-ins editable?**
   Recommended: **yes, create and delete custom roles.**
   - project-overview says "Companies can add roles", and plan-01 R5 already defines custom-role deletion (only with no users).
   - Built-ins stay editable but not deletable.

2. **Who may edit the matrix: Super Admin only, or anyone with ROLES permissions?**
   Recommended: **gate by capability.** `ROLES.view` lists and reads, `ROLES.create` creates, `ROLES.edit` saves, `ROLES.delete` deletes. `ROLES.configure` stays unused.
   - Super Admin passes through the bypass. Admin is seeded with ROLES View only, so out of the box only Super Admin can edit, which matches build-plan "(Super Admin)".
   - Super Admin can still delegate by granting ROLES edit, which keeps "all other roles are configurable" true.
   - Alternative: a hard Super-Admin-only check in code that ignores ROLES flags.

3. **Can a non-Super-Admin editor change their own role, and how is escalation prevented?**
   Recommended:
   - **(a)** Nobody except Super Admin can edit or delete the role they hold. This prevents both self-escalation and self-lockout.
   - **(b)** A non-Super-Admin editor can never save a role with any capability, or any scope on a viewable module, beyond their own.
   - **(c)** Super Admin itself stays locked. The Super Admin bypass is the permanent recovery path, so no lock-out guard beyond (a) is needed.

4. **Are permissions cached in the JWT or read per request, and how do edits take effect?**
   Recommended: **per request, as built in 02 (D9).** `loadAuthUser` reads the role's rows on every request, so the API enforces an edit on the next request with no re-login. Nothing goes into the JWT.
   - Client: `getMe` refetches on window focus.
   - Any 403 invalidates `ME`.
   - Saving a role invalidates `ME`.
   - Alternative: accept staleness until reload.

5. **What happens to a route that has no `@RequirePermission`?**
   Recommended: **default deny (403),** with an explicit `@AuthenticatedOnly()` opt-out, applied in 03 to `GET /auth/me` and `PATCH /auth/password`.
   - This fails closed if a later feature forgets the decorator.
   - Alternative: vistahr's behaviour (allow when no metadata), which is simpler but fails open.

6. **Team scope semantics now, before Teams have a UI (04).**
   Recommended:
   - Team = the user, plus members of teams they manage, plus **direct** reports only (not transitive), as the architecture wording says. Members and reports in other companies are dropped. Deactivated users are included.
   - The ids are precomputed once per request into `AuthUser.teamScopeUserIds` inside the existing `loadAuthUser` query.
   - The `Team` table already exists; tests insert teams directly.
   - Alternatives: an async resolver service, or a Prisma relation filter on `owner` (no extra data, but every owned model must name its relation `owner` / `assignee`).
   - Also confirm whether "reports of reports" should ever count. The architecture says no.

7. **`ownerScope` helper shape.**
   Recommended:
   - synchronous `ownerScope(user, module, field = 'ownerId')` returning `{}` / `{ [field]: id }` / `{ [field]: { in: ids } }`;
   - plus `scopeUserIds()` and `isInScope()` for single-record checks;
   - `companyId` and `archivedAt` stay explicit at the call site, as in the code-standards example.
   - Alternative: `ownerScope` also injects `companyId`, which is harder to forget but deviates from the documented example.

8. **Must View be on when any other capability is on?**
   vistahr did not enforce this. Recommended: **yes.** The server returns 400 and the UI auto-checks View, and clearing View clears the row. A role that can "edit" leads it cannot see is meaningless and confuses guards in later features.

9. **How is Super Admin hidden in the API?**
   Recommended: **omitted from `GET /roles`**; `GET /roles/:id` → 404; `PUT` / `DELETE` → 403 (as plan-01 forward notes say).
   - Alternative: return it with `locked: true` and filter in the UI, as vistahr did. Showing a disabled "Super Admin, full access" row would be informative, but the developer said "don't show in matrix".

10. **Is changing the default role (`isDefault`) part of 03?**
    Recommended: **defer to 04,** where the default is used to preselect a role for new users. Rule for 04: Super Admin can never be default, and the default role cannot be deleted. 03 already blocks deleting the default role.

11. **Navigation before modules and the AppShell exist.**
    Recommended:
    - 03 ships `lib/navigation.ts` with requirements per item, listing only destinations whose pages exist: Dashboard and Settings → Roles.
    - It also ships `SettingsNav` and a gated Settings link on the temporary dashboard.
    - 05 renders the same config in the shell, and each later feature adds its item when its page ships, so there are no dead links.
    - Alternative: list every future destination now, hidden behind a `built` flag.

12. **Audit logging of matrix changes when `AuditLog` arrives only in 08.**
    Recommended:
    - a structured server log line per create, update and delete now (actor, role, changed modules);
    - a forward note so 08 adds `AuditLog` rows (before/after matrix) to the roles service.
    - Alternative: pull the `AuditLog` model and `audit` writer forward into 03, which needs a migration and widens scope.

13. **Matrix UI layout.**
    Recommended: vistahr's two-pane layout.
    - Role list (16rem) on the left; editor on the right. They stack on mobile.
    - Matrix as one `Table`: rows grouped by area (Sales / Finance / Delivery / Work / Administration), a Scope `Select` per row, then the nine capability checkboxes with text headers, horizontal scroll on small screens and a sticky module column.
    - Explicit Save / Discard, and an unsaved-changes confirmation when switching roles.
    - The selected role lives in `?role=`.
    - No bulk "select all" in v1.
    - Alternatives: one card per module (better on mobile, longer page), or tabs per group.

14. **Concurrent edits of the same role.**
    Recommended: **last write wins** in v1. The admin audience is small. An `updatedAt` precondition (409 on mismatch) can be added later without changing the matrix shape.

15. **Scope on modules that have no owned records** (CATALOG, REMINDERS, ROLES, SETTINGS, IMPORTS).
    Recommended: show the Scope select for every module, so the matrix stays generic (architecture "guards and UI gates are generic"). Those modules ignore scope, and their module description says "Scope does not apply". Revisit when plan-01 Q5 (pipelines, lead sources, audit, dashboard and templates modules) is answered.
    - Alternative: hide or disable the Scope select per module through a `scoped: boolean` flag in `PERMISSION_MODULE_META`.

### Non-blocking notes

- **Feature 02a status.** Forgot / reset password code is present in `server/src/auth` and `client/src/app/(auth)`, but `build-plan.md` still shows 02a as `[ ]` and `progress-tracker.md` lists it as next. 03 assumes 02a's routes exist and are `@Public()`. The orchestrator should confirm that 02a is finished before 03 starts (one feature at a time).
- **Plan-01 Q5 is still open** (missing permission modules for pipelines, lead sources, audit log, dashboard and templates). Adding modules later stays additive: one enum value, seeded rows and one `PERMISSION_MODULE_META` entry. The typecheck forces the last one.
- **Approved packages.** No new package is needed. `react-hook-form`, `zod`, `@hookform/resolvers` and `sonner` are already approved, and the shadcn primitives come through the CLI.
