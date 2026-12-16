# 01 Database Schema

Build-plan item: Phase 1, feature 01. Prisma schema for Company, User, CompanyRole, RolePermission, RefreshSession, Team, plus initial migration and idempotent seed (built-in roles with default permission matrix, admin user from env).

**Status of this contract:** ready to build. The blocking questions (role list, permission matrix, `send` capability, default role) were answered by the developer and are recorded under "Resolved decisions" in section 9. Questions 5 to 15 are open but non-blocking.

RBAC follows the developer's earlier app `D:\Afrar\vistahr` (`server/prisma/schema.prisma` CompanyRole/RolePermission, `server/src/common/authorization/permission.utils.ts`, `server/src/roles/roles.service.ts`, `client/src/components/roles/RolesManagement.tsx`, `RoleEditor.tsx`). Developer instruction: "for superadmin give all permissions and don't show in matrix. other all roles should be configurable."

---

## 1. Goal

After this feature the developer has a migrated Postgres database with the six foundation tables. Running `npx prisma db seed` creates:

- one Company;
- the five built-in company roles, each marked with a stable `systemRole`;
- a full permission matrix for the four configurable built-in roles (one `RolePermission` row per role per `PermissionModule`). Super Admin gets no rows because its access is a code-level bypass;
- a Super Admin user whose email, password and name come from `server/.env`.

Running the seed a second time changes nothing and creates no duplicates. The developer checks this in Prisma Studio (`npx prisma studio`) or with the SQL count queries in section 7. `npm run build` and `npm run lint` in `server/` still pass with the generated client in place.

There is no UI and no HTTP route in this feature. The build plan's "visible and testable" principle is met by the migration, the seed output, Prisma Studio and the automated seed/constraint tests. The first visible UI is feature 02 (login page). The developer should explicitly accept that this feature has no screen.

---

## 2. Scope

**In**

- `server/prisma.config.ts` (Prisma 7 config: schema path, migrations path, seed command, datasource URL from env via `dotenv/config`).
- `server/prisma/schema.prisma`: generator, datasource, enums `SystemRole`, `PermissionModule`, `PermissionScope`, models `Company`, `CompanyRole`, `RolePermission`, `User`, `Team`, `RefreshSession`.
- First migration `init_company_users_roles`, including the raw SQL in section 3.
- `server/prisma/seed.ts` (entry point) plus `server/prisma/seed/` helpers and `server/prisma/seed/built-in-roles.ts` (the role and permission matrix as one typed constant that tests also import).
- `server/src/common/constants.ts` with `BCRYPT_ROUNDS = 12` (library-docs: "bcrypt cost factor in constants (start at 12)"). Only this constant; other constants arrive with their features.
- Build hygiene so the generated client and seed do not break the Nest build or lint (see section 3, "Tooling changes").
- `server/.env.example` listing the variables below with placeholder values only.
- Tests in section 7.

**Out**

- `PrismaModule` / `PrismaService` in `server/src/prisma/` (first needed by feature 02, built there).
- Any NestJS module, controller, DTO, guard, `ownerScope()`, `@RequirePermission` (features 02 and 03).
- The `isSuperAdmin` bypass, role locking and the matrix UI (feature 03; see "Forward notes for feature 03" in section 5).
- Any client code, RTK Query slice, page or shadcn install.
- `Setting` model and the `CURRENCY` / `COMPANY_PROFILE` keys (arrive with settings features; default currency is not needed yet).
- Default pipeline, lead sources, development CRM records, reminder rules (seeded by features 09, 12, 17 and later, which extend `seed.ts`).
- Refresh rotation lineage fields (e.g. `replacedById`, user agent, IP) — feature 02 adds them with its own migration if it needs them.
- Users/teams CRUD rules such as "at least one active Super Admin" (feature 04).

---

## 3. Prisma changes

### Generator and datasource (Prisma 7.10.1, verified against installed `node_modules`)

- Generator: `provider = "prisma-client"` (the Prisma 7 generator; `prisma-client-js` is legacy), `output = "../src/generated/prisma"`, `moduleFormat = "cjs"` (server `package.json` has no `"type": "module"` and Nest builds CommonJS). The `db-schema` agent confirms the generated import path (`src/generated/prisma/client`) after the first `prisma generate`.
- Datasource block: `provider = "postgresql"` only. No `url` in the schema; the URL is set in `prisma.config.ts` as `datasource: { url: env('DATABASE_URL') }`.
- `prisma.config.ts` imports `dotenv/config` first (Prisma 7 does not load `.env` on its own), uses `defineConfig` and `env` from `prisma/config`, and sets `schema: 'prisma/schema.prisma'`, `migrations: { path: 'prisma/migrations', seed: 'ts-node prisma/seed.ts' }`.
- Runtime client construction (seed now, `PrismaService` in 02): `new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })` from `@prisma/adapter-pg`. Seed disconnects in `finally`.
- In 7.x `prisma migrate dev` does not run `generate` or the seed. Commands are run explicitly: `migrate dev` → `generate` → `db seed`.

### Conventions set by this migration (later features follow them)

- Primary keys: `String @id @default(uuid()) @db.Uuid`; all FK columns `@db.Uuid`.
- Event timestamps: `DateTime @db.Timestamptz(3)`; `createdAt @default(now())`, `updatedAt @updatedAt`.
- None of these six models is an "owned record": no `ownerId`, `createdById` or `archivedAt`. Users are deactivated with `isActive`, not archived.
- Every model except `Company` carries an indexed `companyId` (db-schema.md "Company-scoped models").

### Enums

```
enum SystemRole { SUPER_ADMIN ADMIN MANAGER SALES SERVICE_STAFF }
enum PermissionModule {
  LEADS CONTACTS ACCOUNTS DEALS QUOTATIONS PROFORMAS BILLING CLIENT_SERVICES
  CATALOG REMINDERS ACTIVITIES TASKS REPORTS USERS ROLES SETTINGS IMPORTS
}
enum PermissionScope { OWN TEAM COMPANY }
```

`SystemRole` marks the five built-in roles. vistahr calls this enum `Role`; it is renamed here so it cannot be confused with the `ROLES` permission module or with `CompanyRole`. Custom roles have `systemRole = null`.

All 17 modules are created now (architecture "Permissions are module rows": adding a module = one enum value + seeded rows). See Open question 5 before finalizing the list.

### Models

**Company**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| name | String | from `SEED_COMPANY_NAME` |
| timezone | String | IANA name, from `SEED_COMPANY_TIMEZONE`; the zone used to interpret all DATE columns (code-standards "Dates ... are DATE (company timezone)"). See Open question 6. |
| createdAt, updatedAt | timestamptz | |

Relations: roles, rolePermissions, users, teams, refreshSessions. All child FKs to Company use `onDelete: Restrict`.

**CompanyRole**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| companyId | uuid FK → Company | |
| code | String | stable machine code, e.g. `SUPER_ADMIN`; never changes after creation. Feature 03 derives codes for custom roles from their names. |
| name | String | display name |
| description | String? | |
| systemRole | SystemRole? | set only on the five built-in roles. It is the stable marker code uses to identify them: Super Admin is identified by `systemRole = SUPER_ADMIN`, never by name or code. |
| isSystem | Boolean @default(false) | true for built-in roles (not deletable); same name as in vistahr |
| isDefault | Boolean @default(false) | role preselected for new users (feature 04) |
| createdAt, updatedAt | timestamptz | |

- Constraints: `@@unique([companyId, code])`, `@@unique([companyId, name])`, `@@unique([companyId, systemRole])` and `@@index([companyId, isSystem])`. Postgres allows many NULLs in a unique column, so custom roles (`systemRole = null`) are unaffected by the `systemRole` unique.
- Raw SQL: partial unique index, at most one default role per company (see below).
- Raw SQL: CHECK `code` matches `^[A-Z][A-Z0-9_]*$`.
- Raw SQL: CHECK `"isSystem" = ("systemRole" IS NOT NULL)`, so a built-in flag and a system marker cannot disagree.
- Why `systemRole` and not `code` + `isBuiltIn`: `code` is a free string that feature 03 also generates for custom roles, so a custom role could collide with or imitate a reserved code. An enum column with a per-company unique constraint gives a typed marker that cannot collide, and the guard compares it with `SystemRole.SUPER_ADMIN`. `code` stays as the readable key.

**RolePermission**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| companyId | uuid FK → Company | must equal the role's companyId (enforced by seed / feature 03 service) |
| roleId | uuid FK → CompanyRole, `onDelete: Cascade` | |
| module | PermissionModule | |
| scope | PermissionScope @default(OWN) | |
| canView, canCreate, canEdit, canDelete, canImport, canExport, canAssign, canSend, canConfigure | Boolean @default(false) | nine capability flags; `canSend` confirmed by the developer |
| createdAt, updatedAt | timestamptz | |

- `@@unique([roleId, module])` (db-schema.md), `@@index([companyId, module])`, `@@index([roleId])`.
- A configurable role with no access to a module still has a row: scope `OWN`, all flags false. Every role except Super Admin has exactly 17 rows. The Super Admin role has zero rows; the code-level bypass is the only source of its access.
- A missing row means no access (deny). Do not copy vistahr's hardcoded per-role fallbacks in `hasPermission` / `getPermissionScope`. vistacrm has no `User.role` enum, so every permission decision comes from rows or the Super Admin bypass.

**User**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| companyId | uuid FK → Company | |
| companyRoleId | uuid FK → CompanyRole, required, `onDelete: Restrict` | exactly one role per user |
| teamId | uuid? FK → Team, `onDelete: SetNull` | at most one team in v1 |
| reportingManagerId | uuid? self FK → User, `onDelete: Restrict` | named relation `UserReportingManager` |
| email | String `@unique` | globally unique in v1; stored lowercase and trimmed |
| name | String | single display name (Open question 10) |
| passwordHash | String | bcrypt |
| isActive | Boolean @default(true) | |
| createdAt, updatedAt | timestamptz | |

- Indexes: `@@index([companyId, isActive])`, `@@index([companyRoleId])`, `@@index([teamId])`, `@@index([reportingManagerId])`.
- Raw SQL: CHECK `email = lower(btrim(email))`.
- Raw SQL: CHECK `"reportingManagerId" IS NULL OR "reportingManagerId" <> id`.
- Back-relations: `directReports`, `managedTeams` (relation `TeamManager`), `refreshSessions`.

**Team**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| companyId | uuid FK → Company | |
| name | String | company-unique |
| managerId | uuid FK → User, required, `onDelete: Restrict` | relation `TeamManager`; a user may manage several teams (architecture: "users in teams the user manages"). See Open question 8. |
| createdAt, updatedAt | timestamptz | |

- `@@unique([companyId, name])`, `@@index([managerId])`.
- Members are `User.teamId` (relation `TeamMembers`). The manager does not need to be a member.

**RefreshSession**
| Field | Type | Notes |
| --- | --- | --- |
| id | uuid PK | |
| companyId | uuid FK → Company | |
| userId | uuid FK → User, `onDelete: Cascade` | |
| tokenHash | String `@unique` | SHA-256 hex of the refresh token; the raw token is never stored |
| expiresAt | timestamptz | |
| revokedAt | timestamptz? | |
| createdAt | timestamptz | no `updatedAt` needed |

- `@@index([userId, revokedAt])`, `@@index([expiresAt])` (cleanup), `@@index([companyId])`.
- Raw SQL: CHECK `"tokenHash" ~ '^[0-9a-f]{64}$'`.

### Raw SQL appended to the migration

Create with `npx prisma migrate dev --create-only --name init_company_users_roles`, append the SQL below, then `npx prisma migrate dev` to apply. Constraint names are fixed so tests can assert on them.

```sql
CREATE UNIQUE INDEX "CompanyRole_one_default_per_company"
  ON "CompanyRole" ("companyId") WHERE "isDefault" = true;

ALTER TABLE "CompanyRole" ADD CONSTRAINT "CompanyRole_code_format_check"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

ALTER TABLE "CompanyRole" ADD CONSTRAINT "CompanyRole_system_flag_check"
  CHECK ("isSystem" = ("systemRole" IS NOT NULL));

ALTER TABLE "User" ADD CONSTRAINT "User_email_normalized_check"
  CHECK ("email" = lower(btrim("email")));

ALTER TABLE "User" ADD CONSTRAINT "User_not_own_manager_check"
  CHECK ("reportingManagerId" IS NULL OR "reportingManagerId" <> "id");

ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_token_hash_format_check"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');
```

After applying, run `npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script` (shadow DB required) and confirm it is empty. If the diff tries to `DROP INDEX "CompanyRole_one_default_per_company"`, stop and report. The fix is the `partialIndexes` preview feature that ships in 7.10.1 (Open question 9), not deleting the index.

### Tooling changes (outside `server/prisma/`, assigned to `db-schema` for this feature only)

- `server/tsconfig.build.json`: add `"prisma"` and `"prisma.config.ts"` to `exclude` so `nest build` still emits `dist/main.js` (otherwise `rootDir` widens to `server/` and `start:prod` breaks).
- `server/.gitignore`: add `/src/generated/`.
- `server/eslint.config.mjs`: add `src/generated/**` to `ignores` (lint runs with `--fix` over `src`).
- `server/package.json`: add script `"prisma:generate": "prisma generate"` and `"postinstall": "prisma generate"` so a fresh clone builds. No new dependencies.
- `server/.env.example`: placeholders only.

### Environment variables (developer creates `server/.env`)

| Variable | Required | Used by | Example / rule |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | `prisma.config.ts`, seed, later `PrismaService` | `postgresql://<user>:<password>@localhost:5432/vistacrm?schema=public`. The Postgres role needs `CREATEDB` for the shadow DB used by `migrate dev` / `migrate diff`. |
| `SEED_ADMIN_EMAIL` | yes (seed) | seed | lowercased + trimmed by the seed before use |
| `SEED_ADMIN_PASSWORD` | yes (seed) | seed | min 12 characters, seed refuses shorter (Open question 11) |
| `SEED_ADMIN_NAME` | yes (seed) | seed | display name of the Super Admin |
| `SEED_COMPANY_NAME` | yes (seed) | seed | company display name (product/firm name is an open decision, so no default) |
| `SEED_COMPANY_TIMEZONE` | yes (seed) | seed | IANA zone, validated with `Intl.DateTimeFormat(undefined, { timeZone })` |

Test runs use a separate database through `server/.env.test` with its own `DATABASE_URL` (Open question 12). `docs-keeper` adds the `SEED_*` variables to the env table in `code-standards.md`.

### Seed (`server/prisma/seed.ts`)

The seed runs these steps in order. Each step is idempotent, and they all run inside one interactive `$transaction` so a failure leaves nothing half-seeded:

1. Validate env; on a missing/invalid value print a clear message naming the variable (never its value) and exit non-zero before touching the DB.
2. **Company**: `findFirst` ordered by `createdAt`; create only if none exists (one company per deployment in v1). An existing company's name/timezone is not overwritten.
3. **Roles**: for each entry in `BUILT_IN_ROLES`, upsert on `(companyId, systemRole)`. Create sets `code`, `name`, `description`, `systemRole`, `isSystem = true`, `isDefault = false`. Update sets only `isSystem = true` (renames by the admin survive).
4. **Permissions**: for ADMIN, MANAGER, SALES and SERVICE_STAFF × each of the 17 modules, create the row only if missing (`upsert` on `(roleId, module)` with an empty `update`). Existing rows edited in `/settings/roles` are never overwritten. **No rows are created for SUPER_ADMIN.** Its access comes from the code-level bypass (architecture: "Super Admin keeps an immutable recovery bypass"). If a Super Admin row is ever found, the seed leaves it alone and logs a warning. The bypass ignores such rows anyway.
5. **Default role**: if no role in the company has `isDefault = true`, set it on `SALES` (developer decision). Never unset an existing default.
6. **Admin user**: look up by normalized `SEED_ADMIN_EMAIL`. If missing, create with `companyRoleId` = the role whose `systemRole = SUPER_ADMIN`, `name`, `passwordHash = bcrypt.hash(password, BCRYPT_ROUNDS)`, `isActive = true`. If present, change nothing (no password reset by re-seeding) and log that it was skipped.
7. Log a summary: company id, role codes, permission row count, admin email, created vs skipped counts. Never log the password or hash.

The seed logic lives in an exported `runSeed(prisma: PrismaClient, env: SeedEnv): Promise<SeedSummary>` so tests call it directly; `seed.ts` only builds the client, reads env, calls it and disconnects.

### Built-in roles and seeded starting defaults (APPROVED, configurable later)

There are five built-in roles. Each has `systemRole` equal to its code and `isSystem = true`:

| Code | Display name |
| --- | --- |
| `SUPER_ADMIN` | Super Admin |
| `ADMIN` | Admin |
| `MANAGER` | Manager |
| `SALES` | Sales |
| `SERVICE_STAFF` | Service Staff |

The default role for new users is `SALES`.

The four configurable roles get the matrix below as their **starting defaults**, seeded only if a row is missing. After that they are fully editable in `/settings/roles` (feature 03). Super Admin has no rows. The SUPER_ADMIN column only describes the effective result of the bypass and is never seeded.

Legend: V view, C create, E edit, D delete, Im import, Ex export, As assign, Se send, Cf configure. Scope in brackets. "—" = row exists, all false, scope OWN.

| Module | SUPER_ADMIN (bypass, no rows) | ADMIN | MANAGER | SALES | SERVICE_STAFF |
| --- | --- | --- | --- | --- | --- |
| LEADS | all [COMPANY] | V C E D Im Ex As Cf [COMPANY] | V C E Ex As [TEAM] | V C E [OWN] | — |
| CONTACTS | all [COMPANY] | V C E D Im Ex As [COMPANY] | V C E Ex As [TEAM] | V C E [OWN] | V [COMPANY] |
| ACCOUNTS | all [COMPANY] | V C E D Im Ex As [COMPANY] | V C E Ex As [TEAM] | V C E [OWN] | V [COMPANY] |
| DEALS | all [COMPANY] | V C E D Ex As Cf [COMPANY] | V C E Ex As [TEAM] | V C E [OWN] | — |
| QUOTATIONS | all [COMPANY] | V C E D Ex As Se Cf [COMPANY] | V C E Se [TEAM] | V C E Se [OWN] | — |
| PROFORMAS | all [COMPANY] | V C E D Ex As Se Cf [COMPANY] | V C E Se [TEAM] | V C E Se [OWN] | — |
| BILLING | all [COMPANY] | V C E D Ex As Se Cf [COMPANY] | V [TEAM] | V [OWN] | — |
| CLIENT_SERVICES | all [COMPANY] | V C E D Ex As Cf [COMPANY] | V E As [TEAM] | V [OWN] | V E [OWN = assigned] |
| CATALOG | all [COMPANY] | V C E D Cf [COMPANY] | V [COMPANY] | V [COMPANY] | — |
| REMINDERS | all [COMPANY] | V C E D Cf [COMPANY] | V [COMPANY] | — | — |
| ACTIVITIES | all [COMPANY] | V C E D Ex As [COMPANY] | V C E As [TEAM] | V C E [OWN] | V C [OWN] |
| TASKS | all [COMPANY] | V C E D Ex As [COMPANY] | V C E As [TEAM] | V C E [OWN] | V C E [OWN] |
| REPORTS | all [COMPANY] | V Ex [COMPANY] | V Ex [TEAM] | V [OWN] | — |
| USERS | all [COMPANY] | V C E As [COMPANY] | V [TEAM] | — | — |
| ROLES | all [COMPANY] | V [COMPANY] | — | — | — |
| SETTINGS | all [COMPANY] | V [COMPANY] | — | — | — |
| IMPORTS | all [COMPANY] | V C Im [COMPANY] | — | — | — |

Notes on the defaults:

- Manager has no BILLING create/edit ("approves nothing financial").
- Sales payment recording is off by default ("records payments ... if permitted").
- Service Staff has no CATALOG, QUOTATIONS or BILLING access ("no pricing access").
- The developer decided that for SERVICE_STAFF, **Own on CLIENT_SERVICES means assigned services**: `ClientService.assigneeId = user.id` and the cycles under them.
  - Feature 24 must implement that in the client-services scope.
  - Feature 03's `ownerScope()` must let a module resolve Own by a column other than `ownerId`.
  - This defines what Own means for the module; it does not loosen it, because it is no wider than Own.

---

## 4. API contract

None. This feature adds no routes.

---

## 5. Service rules

No NestJS services in this feature. Rules that bind the seed and every later service using these tables:

- Company: "authenticated services derive `companyId` from the server-verified user, never from request input" (db-schema.md). The seed is the only code that creates a Company.
- Built-in roles: feature 03 recognises Super Admin only by `CompanyRole.systemRole = SUPER_ADMIN`, never by name or code. "Titles such as Manager or Director carry no hardcoded authority; the company role decides." The other four built-in roles carry no code-level authority at all. Their `systemRole` only marks them as built-in (not deletable) and gives the seed a stable key.
- "Passwords are hashed with bcrypt. Refresh tokens are stored only as SHA-256 hashes in `RefreshSession` with expiry and revocation time." The seed hashes with `BCRYPT_ROUNDS` from `server/src/common/constants.ts`.
- Cross-company integrity is not a DB constraint in this migration: a user's role, team, manager and permission rows must all belong to the user's company. Services in 03/04 must check it on every write. Single company in v1 makes this low risk, but the check is still required.
- Team scope resolution (implemented in 03, data model here): "Team → `ownerId IN (user.id + users in teams the user manages + users whose reportingManagerId is the user)`".
- Transactions: the whole seed runs in one `$transaction`.
- Domain events: none emitted or consumed.
- AuditLog: none (the `AuditLog` model arrives in feature 08). Seed output is the record.

### Forward notes for feature 03 (Roles & Permissions), from the vistahr pattern

- **Bypass:** `isSuperAdmin(user)` in `server/src/common/authorization/` returns true when `user.companyRole.systemRole === SystemRole.SUPER_ADMIN`. For Super Admin, `hasPermission()` returns true, and the scope helper / `ownerScope()` returns COMPANY scope (company filter only), before any `RolePermission` row is read. This is the "immutable recovery bypass".
- **Other users:** a missing row means deny and an existing row decides. There are no per-role hardcoded fallbacks (unlike vistahr's `user.role` branches).
- **Super Admin is locked:** the roles service rejects any change to the Super Admin role (name, permissions, default flag) with 403, and rejects deleting it.
- **Built-in roles** (`isSystem = true`) can be edited (permissions, name) but never deleted (403 "Built-in roles cannot be deleted").
- **Custom roles** can be deleted only when no users hold them (409 with the user count otherwise). Their permission rows cascade.
- **Saving a matrix** rewrites the role's 17 rows in one `$transaction`.
- **`/settings/roles` UI** (equivalents of vistahr's `RolesManagement` / `RoleEditor`) filters the Super Admin role out of the list and matrix entirely. Built-in roles show a "Built in" badge and no delete action.
- **`AuthUser`** must carry `companyRole.systemRole` so the guard needs no extra query.
- **Feature 04:** the users service must not let a user who is not Super Admin assign the Super Admin role.

---

## 6. Frontend contract

None. No `client/` changes, no RTK Query slice, no shadcn installs, no `PermissionGate` usage. First UI is the login page in feature 02.

---

## 7. Tests

`test-writer` writes these in `server/test/` (e2e config, `.e2e-spec.ts`) against the test database from `server/.env.test`, never the dev database. Each test file applies migrations (`prisma migrate deploy`) to the test DB in setup and truncates the six tables between tests.

**Guard tests per role and scope:** not applicable (no routes). They belong to feature 03, including the Super Admin bypass and the lock on editing/deleting the Super Admin role.

**Seed tests** (`server/test/seed.e2e-spec.ts`, calling `runSeed` directly):
1. First run on an empty DB creates:
   - 1 company;
   - 5 built-in roles, each with `isSystem = true` and `systemRole` equal to its code;
   - 4 × 17 = 68 `RolePermission` rows;
   - 1 user whose role has `systemRole = SUPER_ADMIN`, with `isActive = true` and `bcrypt.compare(SEED_ADMIN_PASSWORD, passwordHash)` true.
2. Second run: all counts identical, ids unchanged, admin `passwordHash` unchanged.
3. Customisation survives re-seed:
   - Setup: change a MANAGER row (e.g. `canDelete = true` on LEADS), delete one SALES row, rename the ADMIN role, then re-run.
   - Expected: the MANAGER edit and the rename are kept, and only the missing SALES row is recreated with its default.
4. Super Admin has zero `RolePermission` rows after the first and second runs, and the seeded admin user's `companyRoleId` points to the role with `systemRole = SUPER_ADMIN`.
5. Exactly one role has `isDefault = true`, and it is `SALES`.
6. The seeded matrix for ADMIN, MANAGER, SALES and SERVICE_STAFF equals the `BUILT_IN_ROLES` constant for every module (table-driven).
7. Missing `SEED_ADMIN_EMAIL`, short `SEED_ADMIN_PASSWORD`, or invalid `SEED_COMPANY_TIMEZONE` → rejects before any row is written (table counts stay 0).
8. Admin email given with uppercase and spaces is stored lowercase and trimmed.

**Constraint / invariant tests** (`server/test/schema-constraints.e2e-spec.ts`, Prisma calls expecting rejection):
1. Second `RolePermission` for the same `(roleId, module)` fails (unique).
2. Second role with `isDefault = true` in the same company fails (`CompanyRole_one_default_per_company`).
3. `CompanyRole` rules:
   - duplicate `(companyId, code)`, `(companyId, name)` or `(companyId, systemRole)` fails;
   - a lowercase `code` fails the format CHECK;
   - `isSystem = true` with `systemRole = null`, or the reverse, fails `CompanyRole_system_flag_check`;
   - two custom roles with `systemRole = null` in one company succeed.
4. Duplicate user email fails; an email with uppercase letters or surrounding spaces fails `User_email_normalized_check`.
5. A user set as their own reporting manager fails `User_not_own_manager_check`.
6. Duplicate `(companyId, name)` on `Team` fails.
7. `RefreshSession.tokenHash` that is not 64 lowercase hex chars fails; duplicate hash fails.
8. Deleting a `CompanyRole` that still has users fails (Restrict); deleting a role with no users cascades its permission rows.
9. Deleting a Team sets members' `teamId` to null.

**Build checks:** `cd server && npm run build` (confirm `dist/main.js` exists), `npm run lint`, `npx prisma migrate diff ...` empty, `npm test` still green.

**Manual test (developer):** build-plan 01 has no explicit test line, so:
1. Create `server/.env` from `server/.env.example` with real credentials.
2. `cd server && npx prisma migrate dev` then `npx prisma generate`.
3. `npx prisma db seed` → summary shows 5 roles, 68 permission rows (none for Super Admin), admin created.
4. `npx prisma db seed` again → summary shows everything skipped, no errors.
5. `npx prisma studio` → one Company, 5 roles with `systemRole` set, 68 permission rows, one admin user on the Super Admin role with a bcrypt hash (starts with `$2`), no plaintext password anywhere.
6. Optional SQL: `SELECT r.code, count(p.id) FROM "CompanyRole" r LEFT JOIN "RolePermission" p ON p."roleId" = r.id GROUP BY r.code;` → 17 each for ADMIN, MANAGER, SALES, SERVICE_STAFF; 0 for SUPER_ADMIN.

---

## 8. Work split

Sections 4 and 6 are "None", so `frontend-ui` does not run.

1. **`backend-api`** (first, small): create `server/src/common/constants.ts` with `BCRYPT_ROUNDS = 12`. Nothing else.
2. **`db-schema`** (after 1). It does the following, then runs the seed twice and reports both summaries:
   - writes `prisma.config.ts` and `schema.prisma`;
   - creates the migration with the raw SQL and checks that `migrate diff` is empty;
   - runs `generate`;
   - writes the seed: `built-in-roles.ts`, `runSeed` and `seed.ts`;
   - makes the tooling changes in section 3 and writes `.env.example`.

   It needs `server/.env` from the developer first, because agents do not know the credentials and may not read `.env`.
3. **`test-writer`** (after 2): seed and constraint tests in section 7. Needs `server/.env.test` and a test database from the developer.
4. **`invariant-reviewer`**, then **`docs-keeper`**. `docs-keeper`:
   - adds the `SEED_*` env vars to `code-standards.md`;
   - corrects "four built-in roles" to five in `build-plan.md` and `db-schema.md`;
   - adds `send` to the RolePermission capability list in `db-schema.md` and `architecture.md`;
   - records verification in `progress-tracker.md` and marks build-plan 01.

No parallelism: each step depends on the previous one.

---

## 9. Open questions

### Resolved decisions (developer, 2026-12-14)

- R1. Five built-in roles: `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `SALES`, `SERVICE_STAFF`.
- R2. The draft matrix is approved as the seeded starting defaults for the four configurable roles, all configurable afterwards. Service Staff Own on CLIENT_SERVICES means assigned services.
- R3. `canSend` is a separate capability (nine flags).
- R4. Default role for new users: `SALES`.
- R5. RBAC follows vistahr:
  - a `systemRole` marker on built-in roles;
  - Super Admin gets every permission through a code bypass, has no rows, cannot be edited and is hidden from the matrix;
  - every other role is configurable;
  - built-in roles cannot be deleted, and custom roles can be deleted only when no users hold them.

### Open (non-blocking)

Questions 1 to 4 are kept for traceability and are answered by R1 to R4.

1. *(Resolved by R1.)* Four or five built-in roles? `build-plan.md` and `db-schema.md` said four; `project-overview.md` and `test-writer.md` listed five. The docs still need correcting (section 8).
2. *(Resolved by R2.)* Default permission matrix and the meaning of Own for Service Staff on CLIENT_SERVICES.
3. *(Resolved by R3.)* Is `send` a capability column? The docs still need correcting (section 8).
4. *(Resolved by R4.)* Default role for new users.
5. **PermissionModule completeness.** Admin "manages pipelines" (overview) but there is no `PIPELINES` module. Pipelines could be gated by `DEALS.configure` (as in the defaults) or by a new module. The same question applies to lead sources/tags (09), the audit log viewer (27), dashboard (26) and templates (`/settings/templates`). Adding modules later is allowed, but the enum is created now.
6. **Company timezone.** Not defined anywhere, but code-standards require DATE values "in company timezone". The plan stores it as `Company.timezone` (required seed env, no default). Confirm the column (vs a `Setting` key) and the value (e.g. `Asia/Dubai`). Default currency (open decision in progress-tracker) is not needed until the `Setting` model exists.
7. **Seed re-run behaviour.** On a re-run the seed never overwrites edited permission rows or role renames, only recreates missing rows, and never resets an existing admin's password. Confirm.
8. **`Team.managerId` required or optional?** `db-schema.md` says a Team "has a `managerId` user"; feature 04 "set team manager" could imply teams exist without one. The plan makes it required.
9. **Partial unique index drift.** `library-docs.md` says to use raw SQL for partial unique indexes. Prisma may try to drop such an index in later migrations. Prisma 7.10.1 includes a `partialIndexes` preview feature. Is enabling that preview feature acceptable if `migrate diff` shows drift?
10. **User name shape.** A single `name` (planned) or `firstName` / `lastName` like `Contact`?
11. **Password policy.** Not defined. The plan requires 12 or more characters for the seeded admin. Feature 02 will need the same rule for password change.
12. **Test database.** What is the name and where are the credentials (`server/.env.test`)? The Postgres role must also have `CREATEDB` for the Prisma shadow database. The developer must provide both `server/.env` and `server/.env.test`, because agents cannot read `.env` files.
13. **Server TypeScript strictness (not 01-specific).** `server/tsconfig.json` has no `strict` and sets `noImplicitAny: false`. `server/eslint.config.mjs` turns off `no-explicit-any`. This contradicts code-standards "Strict mode on; never `any`". When should this be fixed? Fixing it now, before any feature code exists, is the cheapest point.
14. **Client folder layout (not 01-specific, for the Known conflicts table).** The client uses `client/src/app` and `client/src/components`, but `architecture.md` and `ui-rules.md` say `client/app`, `client/components`, `client/store`. Should `store/`, `lib/` and `types/` live under `client/src/`?
15. **Id and timestamp conventions.** The plan sets UUID primary keys (`@db.Uuid`) and `timestamptz` for every model from now on. Confirm, since every later feature inherits these.
