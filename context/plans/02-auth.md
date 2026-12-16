# 02 Auth

Build-plan item: Phase 1, feature 02.
- **Backend:** `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, password change. Passport JWT, global `JwtAuthGuard`, `@Public()`, bcrypt, and rotating hashed refresh sessions in httpOnly cookies.
- **Frontend:** login page, `authApi`, `authSlice`, `/auth/me` rehydration, protected layout.
- **Test:** login → reload keeps session → refresh rotates → logout revokes.

**Status of this contract:** ready to build. The developer answered all 17 open questions on 2026-12-14. The answers are recorded as D1–D17 in section 9, and the sections below already follow them. No blocking questions remain. Developer choices that differ from the planner's recommendation:
- **D6:** password policy is 8+ characters with composition rules.
- **D15:** login rate limiting is built now with `@nestjs/throttler`.

This feature also builds the server infrastructure every later module needs and that does not exist yet:
- `PrismaModule` / `PrismaService`;
- the global `ValidationPipe`, `ResponseInterceptor` and `HttpExceptionFilter`;
- CORS and cookie parsing;
- startup env validation;
- `JwtAuthGuard`, `@Public()`, `@CurrentUser()` and the `AuthUser` type;
- the shared password policy;
- the rate-limit setup.

It also turns on TypeScript strict mode for the server (D5). On the client it builds the Redux store, `baseApi` and the store provider. `PermissionGuard`, `@RequirePermission`, `ownerScope()` and `PermissionGate` stay in feature 03.

---

## 1. Goal

The developer runs the server on :4000 and the client on :3000, then opens `http://localhost:3000/dashboard`:

1. They are redirected to `/login?next=/dashboard`.
2. They sign in with the seeded Super Admin (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).
3. They land on a temporary protected `/dashboard` page (D16) that shows their name, email, role name, a Super Admin badge and a Sign out button.
4. Reloading the page keeps them signed in. The access token lives only in Redux memory; the httpOnly cookies plus `/auth/me` restore the session.
5. If they delete the access cookie in DevTools, or wait more than 15 minutes, and then reload, the client calls `/auth/refresh` once. The refresh cookie changes value, a new `RefreshSession` row appears, and the old row gets `revokedAt` and `replacedById` set.
6. Sign out clears both cookies, sets `revokedAt` on the session and returns to `/login`. Back or reload on `/dashboard` sends them to `/login` again.
7. A deactivated user (`isActive = false`) cannot sign in, and their existing sessions stop working on the very next request (D9).
8. On `/profile`, a signed-in user can change their password. The new password must follow the policy in D6. Their other sessions are revoked and the current one is rotated.
9. Six wrong passwords for the same email within a minute give "Too many attempts. Try again in N seconds." (HTTP 429).

The automated API e2e suite covers the same flow (section 7).

---

## 2. Scope

**In**

Server:
- **Strict TypeScript (D5):**
  - `server/tsconfig.json`: `strict: true`; remove `noImplicitAny: false`, `strictBindCallApply: false` and the now-redundant `strictNullChecks`.
  - `server/eslint.config.mjs`: `@typescript-eslint/no-explicit-any` set to `error`.
  - Fix every error this surfaces in existing feature-01 code (`src/`, `prisma/`, `test/`) before any module code is written.
- **Dependencies:** `cookie-parser`, `@types/cookie-parser` (dev) and `@nestjs/throttler`.
- `server/src/prisma/{prisma.module.ts, prisma.service.ts}`: a global module. `PrismaService` extends the generated `PrismaClient` (`../generated/prisma/client`) with the `PrismaPg` adapter; it connects on module init and disconnects on destroy.
- Global infrastructure in `server/src/common/`:
  - `filters/http-exception.filter.ts`;
  - `interceptors/response.interceptor.ts`;
  - `guards/{jwt-auth.guard.ts, auth-throttler.guard.ts}`;
  - `decorators/{public.decorator.ts, current-user.decorator.ts}`;
  - `validators/meets-password-policy.decorator.ts`;
  - `types/auth-user.ts`;
  - `authorization/{is-super-admin.ts, permission-matrix.ts}`, the pure helpers `/auth/me` needs, reused by 03;
  - `password-policy.ts`, a pure function shared by the DTO and the seed (D6);
  - `config/env.ts`, startup env validation without `@nestjs/config`;
  - new constants in `constants.ts`.
- `server/src/app.setup.ts`: `configureApp(app)` applies `cookieParser()`, CORS and `trust proxy`. `main.ts` and the e2e tests both call it.
- Global providers in `AppModule`: pipe, filter, interceptor and `JwtAuthGuard` as `APP_PIPE`, `APP_FILTER`, `APP_INTERCEPTOR` and `APP_GUARD`, so `Test.createTestingModule` picks them up. `ThrottlerModule` is imported in `AuthModule` only, and the throttler guard applies only to auth routes (section 4).
- `server/src/auth/` module:
  - `auth.module.ts`, `auth.controller.ts`, `auth.service.ts`;
  - `jwt.strategy.ts`;
  - `auth-cookies.ts` (cookie names and options);
  - `token.service.ts` (signs the access JWT, generates and hashes the refresh token);
  - `dto/{login.dto.ts, change-password.dto.ts, empty-body.dto.ts}`.
- Replace the scaffold `AppController` / `AppService` "Hello World" with a `@Public()` `GET /health` route. Otherwise the global guard turns `/` into a 401.
- **Prisma:**
  - the `add_refresh_session_rotation_link` migration (D8);
  - the seed's password check now uses the shared policy (D6).

Client (under `client/src/`, D1):
- Remove `lucide-react` from dependencies (D2). Icons come from Hugeicons (`@hugeicons/react` + `@hugeicons/core-free-icons`).
- `store/index.ts`, `store/slices/authSlice.ts`, `store/api/baseApi.ts`, `store/api/authApi.ts`.
- `components/providers/StoreProvider.tsx`.
- `components/auth/{LoginForm, AuthGate, SignOutButton, ChangePasswordForm}.tsx`.
- Route groups `app/(auth)/login` and `app/(protected)/{layout, dashboard, profile}`; `app/page.tsx` redirects to `/dashboard`.
- `types/index.ts`.
- `lib/constants.ts`.
- `lib/password-policy.ts`: zod schema that mirrors the server rules. The server stays authoritative.
- shadcn primitives installed with the CLI (section 6).

**Out**
- `PermissionGuard`, `@RequirePermission`, `ownerScope()`, team-member resolution, `PermissionGate`, permission-aware navigation (03).
- User create / deactivate / role assignment (04). This feature only reads `isActive`.
- `AppShell` (05). The protected layout here is a bare `<main>` wrapper.
- Distributed or Redis-backed rate-limit storage. The in-memory store is fine for one server instance; see the forward notes in section 5.
- Security headers, backups and the rest of feature 28.
- Forgot or reset password by email, "remember me", MFA, a session list UI, an absolute session cap (D7).
- `AuditLog` writes (the model arrives in 08).
- Cleanup job for expired `RefreshSession` rows (later, with BullMQ).
- Socket.IO auth.
- Client unit tests: no client test runner is on the approved list.

---

## 3. Prisma changes

**RefreshSession** (D8): add

| Field | Type | Notes |
| --- | --- | --- |
| replacedById | `String? @unique @db.Uuid` | Self FK, relation `RefreshSessionRotation`, `onDelete: SetNull`. Set when this session is rotated into a new one. `revokedAt` set with `replacedById` null means logout, password change, deactivation or reuse revocation. |

- Relations: `replacedBy RefreshSession? @relation("RefreshSessionRotation", fields: [replacedById], references: [id], onDelete: SetNull)` and back-relation `replaces RefreshSession? @relation("RefreshSessionRotation")`.
- Raw SQL appended to the migration (fixed names, so tests can assert on them):
  ```sql
  ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_not_self_replaced_check"
    CHECK ("replacedById" IS NULL OR "replacedById" <> "id");
  ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_replaced_implies_revoked_check"
    CHECK ("replacedById" IS NULL OR "revokedAt" IS NOT NULL);
  ```
- Migration name: `add_refresh_session_rotation_link`.
  1. Create it with `--create-only`, append the SQL, then apply it.
  2. Run `prisma generate`.
  3. Confirm that the live-DB-vs-schema diff is empty (same method as 01).
- `server/test/helpers/db.ts` → `emptyAll`: set `replacedById` to null before `refreshSession.deleteMany()`. This is test-writer's file.

**Seed change (D6, `db-schema` owns `server/prisma/`):**
- `server/prisma/seed/run-seed.ts` → `readSeedEnv`:
  - remove `MIN_ADMIN_PASSWORD_LENGTH = 12`;
  - validate `SEED_ADMIN_PASSWORD` with `checkPasswordPolicy()` from `server/src/common/password-policy.ts`, the same module the change-password DTO uses;
  - on failure, throw `SeedEnvError('SEED_ADMIN_PASSWORD does not meet the password policy: <rule names>')`. The message names the failed rules (e.g. "needs an uppercase letter"), never the value.
- The existing seeded admin is unaffected: a re-run never resets the password, and the policy is checked only on env read. However, a re-run with a `SEED_ADMIN_PASSWORD` that fails the new rules now refuses to start. The developer must make sure `server/.env` holds a compliant value.
- Seed data additions: none.

No other model changes.

---

## 4. API contract

**Envelope.** Every route returns `{ success: true, data: T }` or `{ success: false, error: string, fieldErrors?: Record<string, string[]> }`. `fieldErrors` appears only on validation 400s (D13).

**Base URL.** There is no global route prefix (D17). Routes are relative to `NEXT_PUBLIC_API_BASE_URL`: `http://localhost:4000` in dev, `https://api.<domain>` in production.

**Permissions.** No route here uses `@RequirePermission`. Auth endpoints serve every authenticated user regardless of role; `PermissionGuard` arrives in 03.

### Password policy (`common/password-policy.ts`, D6)

```ts
type PasswordRule = 'minLength' | 'maxBytes' | 'uppercase' | 'lowercase' | 'digit' | 'symbol';
function checkPasswordPolicy(password: string): PasswordRule[]; // empty array = valid
const PASSWORD_RULE_MESSAGES: Record<PasswordRule, string>;     // human text, exhaustive
```

| Rule | Check |
| --- | --- |
| `minLength` | at least `PASSWORD_MIN_LENGTH` (8) characters |
| `maxBytes` | at most `PASSWORD_MAX_BYTES` (72) UTF-8 bytes (`Buffer.byteLength`), the bcrypt input limit |
| `uppercase` | `/\p{Lu}/u` |
| `lowercase` | `/\p{Ll}/u` |
| `digit` | `/\p{Nd}/u` |
| `symbol` | `/[^\p{L}\p{N}]/u`: any character that is not a letter or digit (punctuation, space, emoji) |

- The new password must differ from the current one. That check is in the service, not in the policy function.
- The client mirrors the rules in `client/src/lib/password-policy.ts` for instant feedback. The server stays authoritative.

### Cookies (`auth/auth-cookies.ts`)

| Name | Value | Path | Max-Age | Flags |
| --- | --- | --- | --- | --- |
| `vista_at` | access JWT | `/` | `ACCESS_TOKEN_TTL_SECONDS` (900) | `HttpOnly; SameSite=Lax`, plus `Secure` when `NODE_ENV=production` |
| `vista_rt` | opaque refresh token (base64url of 32 random bytes) | `/auth` | `REFRESH_TOKEN_TTL_DAYS` (7) in seconds | same |

- No `Domain` attribute (host-only on `api.<domain>`).
- Clearing a cookie uses the same name, path and flags with `Max-Age=0`.
- Hosting (D17): `app.<domain>` and `api.<domain>` are the same site, so `SameSite=Lax` cookies are sent on credentialed fetches from the app.

### Access token (D9)

- HS256 via `@nestjs/jwt` with `JWT_ACCESS_SECRET`; `expiresIn` = `ACCESS_TOKEN_TTL_SECONDS`.
- Payload `{ sub: userId, sid: refreshSessionId, cid: companyId }`.
- `JwtStrategy` extracts the token with `ExtractJwt.fromExtractors([(req) => req.cookies?.[ACCESS_COOKIE_NAME] ?? null, ExtractJwt.fromAuthHeaderAsBearerToken()])`: cookie first, then bearer.
- `validate(payload)` → `AuthService.loadAuthUser(payload)` returns `AuthUser`, or throws `UnauthorizedException` when any of these holds:
  - the user is not found;
  - `isActive` is false;
  - the session `sid` is not found, has `revokedAt` set, has `expiresAt <= now`, or has `userId !== sub`;
  - `cid !== user.companyId`.

### `AuthUser` (`common/types/auth-user.ts`), injected by `@CurrentUser()`

```ts
type PermissionFlags = {
  view: boolean; create: boolean; edit: boolean; delete: boolean; import: boolean;
  export: boolean; assign: boolean; send: boolean; configure: boolean;
};
type PermissionEntry = PermissionFlags & { scope: PermissionScope };
type PermissionMatrix = Record<PermissionModule, PermissionEntry>;

type AuthUser = {
  id: string;
  companyId: string;
  email: string;
  name: string;
  teamId: string | null;
  reportingManagerId: string | null;
  sessionId: string;
  company: { id: string; name: string; timezone: string };
  companyRole: { id: string; code: string; name: string; systemRole: SystemRole | null };
  isSuperAdmin: boolean;
  permissions: PermissionMatrix;
  managedTeamIds: string[];
};
```

- `buildPermissionMatrix(role, rows)` (D11) is a pure function that loops over every `PermissionModule` value.
  - Super Admin: every module gets all nine flags true and scope `COMPANY`. Any rows are ignored.
  - Other roles: a module with a row copies it. A module with no row gets all flags false and scope `OWN` (deny).
- `isSuperAdmin(user)` checks only `companyRole.systemRole === SystemRole.SUPER_ADMIN`.
- `loadAuthUser` is one Prisma query: the session by id, with the user (deliberate `select`, never `passwordHash`), the company, `companyRole` with `permissions`, and `managedTeams { select: { id } }`.

### Rate limits (D15, `@nestjs/throttler`)

- `ThrottlerModule.forRoot` is configured inside `AuthModule` with in-memory storage (the default) and three named throttlers.
- Auth routes use `AuthThrottlerGuard` (extends `ThrottlerGuard`) through `@UseGuards` on the controller. Each route turns on only its own throttler; the others are skipped with `@SkipThrottle({ <name>: true })`. No other module is throttled.
- `backend-api` must read the installed `@nestjs/throttler` README / typings for the named-throttler, per-throttler `getTracker` and `skipIf` APIs before writing the guard. Do not rely on memory.

| Throttler name | Route | Limit / window | Tracker key |
| --- | --- | --- | --- |
| `loginAccount` | `POST /auth/login` | `LOGIN_ACCOUNT_LIMIT` 5 per `LOGIN_WINDOW_SECONDS` 60 | `req.ip` + `:` + trimmed lowercased `body.email` (or `''`) |
| `loginIp` | `POST /auth/login` | `LOGIN_IP_LIMIT` 30 per 60 s | `req.ip` |
| `refresh` | `POST /auth/refresh` | `REFRESH_IP_LIMIT` 30 per 60 s | `req.ip` |
| `passwordChange` | `PATCH /auth/password` | `PASSWORD_CHANGE_LIMIT` 5 per `PASSWORD_CHANGE_WINDOW_SECONDS` 900 | authenticated `user.id`. The global `JwtAuthGuard` runs first, so the user is set. |

- Every request counts, successful or not. Successful logins are rare, so simplicity wins over "count failures only".
- Logout, `/auth/me` and `/health` are not throttled.
- On limit:
  - status `429`;
  - header `Retry-After: <seconds>` (throttler default);
  - body through `HttpExceptionFilter`: `{ success: false, error: "Too many attempts. Try again in <N> seconds." }`. `N` is the remaining block time; if the installed version does not expose it, the error is `"Too many attempts. Try again later."` and only the header carries the time.
- `trust proxy`: `configureApp` sets `app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 0))`.
  - Production behind a reverse proxy must set `TRUST_PROXY_HOPS=1` (or the real hop count). Otherwise every user shares the proxy's IP and the IP limits lock everyone out.
  - Dev leaves it at 0.
  - `env.ts` validates it as an integer ≥ 0 when present.

### `POST /auth/login`: `@Public()`, throttled `loginAccount` + `loginIp`

`LoginDto`
| Field | Rules |
| --- | --- |
| email | `@Transform(trim + toLowerCase)`, `@IsEmail()`, `@MaxLength(254)` |
| password | `@IsString()`, `@IsNotEmpty()`, `@MaxLength(128)`. No policy check on login: it would reveal the policy and block passwords created before it. |

Response `200`, sets `vista_at` and `vista_rt`:
```ts
type LoginResponse = { accessToken: string; accessTokenExpiresAt: string /* ISO */; me: MeResponse };
```
Errors:
- `400` validation (with `fieldErrors`).
- `401` `"Invalid email or password"`. Unknown email, wrong password and `isActive = false` all get the identical body (D12).
- `429` rate limit.

### `POST /auth/refresh`: `@Public()`, throttled `refresh`

Body `EmptyBodyDto` (no fields; `forbidNonWhitelisted` rejects any). Reads only the `vista_rt` cookie.

Response `200`, sets both cookies with new values:
```ts
type RefreshResponse = { accessToken: string; accessTokenExpiresAt: string };
```
Errors:
- `401` `"Session expired"`: missing cookie, unknown hash, expired or revoked session, inactive user, or reuse (section 5). Both cookies are cleared on every 401 from this route.
- `429`: cookies are not cleared.

### `POST /auth/logout`: `@Public()`, not throttled

Body `EmptyBodyDto`. If the `vista_rt` cookie matches a session with `revokedAt` null, the session's `revokedAt` is set to now. Both cookies are always cleared.

Response `200`, `data: null`. Idempotent: no cookie or an unknown cookie still returns 200.

### `GET /auth/me`: authenticated

```ts
type MeResponse = {
  user: { id: string; email: string; name: string; teamId: string | null; reportingManagerId: string | null };
  company: { id: string; name: string; timezone: string };
  role: { id: string; code: string; name: string; systemRole: SystemRole | null };
  isSuperAdmin: boolean;
  permissions: PermissionMatrix; // all 17 modules; Super Admin all-true COMPANY (D11)
};
```
Errors: `401`.

### `PATCH /auth/password`: authenticated, throttled `passwordChange`

`ChangePasswordDto`
| Field | Rules |
| --- | --- |
| currentPassword | `@IsString()`, `@IsNotEmpty()`, `@MaxLength(128)` |
| newPassword | `@IsString()`, `@MeetsPasswordPolicy()`. This custom class-validator decorator calls `checkPasswordPolicy` and returns one message per failed rule, e.g. "Password must contain an uppercase letter". |

Response `200`, sets both cookies (rotated): `RefreshResponse`.

Errors:
- `400` validation; `fieldErrors.newPassword` lists every failed rule.
- `400` `"Current password is incorrect"` with `fieldErrors.currentPassword`. Deliberately not 401, so the client's refresh-on-401 logic does not fire.
- `400` `"New password must be different from the current password"` with `fieldErrors.newPassword`.
- `401` not authenticated.
- `429` rate limit.

### `GET /health`: `@Public()`

`data: { status: 'ok' }`.

### Global behaviour (applies to all later modules)

- `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`. Its `exceptionFactory` builds `fieldErrors` keyed by dotted property path; `error` is the first message.
- `HttpExceptionFilter`:
  - `HttpException` (including the throttler's 429) → its status and message.
  - Anything else (including Prisma errors) → `500` `"Something went wrong"`, logged with a `[module:method]` or `[http] <METHOD> <path>` prefix. Raw Prisma or Postgres text is never sent.
- `ResponseInterceptor` wraps results in `{ success: true, data }`; `undefined` becomes `null`.
- CORS: `origin: CLIENT_URL` (exact string), `credentials: true`, methods `GET,POST,PATCH,PUT,DELETE`, allowed headers `Content-Type, Authorization`.
- `common/config/env.ts` is called first in `main.ts`. It fails fast, naming the variable and never its value, when:
  - `DATABASE_URL` or `CLIENT_URL` is missing;
  - `JWT_ACCESS_SECRET` is missing or shorter than 32 characters;
  - `TRUST_PROXY_HOPS` is present but not an integer ≥ 0.
  `JWT_REFRESH_SECRET` is no longer used (D10).
- New constants in `server/src/common/constants.ts`:
  - `ACCESS_TOKEN_TTL_SECONDS = 900`, `REFRESH_TOKEN_TTL_DAYS = 7`, `REFRESH_REUSE_GRACE_SECONDS = 30`;
  - `PASSWORD_MIN_LENGTH = 8`, `PASSWORD_MAX_BYTES = 72`;
  - `ACCESS_COOKIE_NAME = 'vista_at'`, `REFRESH_COOKIE_NAME = 'vista_rt'`;
  - `LOGIN_ACCOUNT_LIMIT = 5`, `LOGIN_IP_LIMIT = 30`, `LOGIN_WINDOW_SECONDS = 60`, `REFRESH_IP_LIMIT = 30`, `PASSWORD_CHANGE_LIMIT = 5`, `PASSWORD_CHANGE_WINDOW_SECONDS = 900`.

---

## 5. Service rules

**Scope.** `ownerScope()` does not apply: auth touches no owned records. `companyId` always comes from the verified user or session (db-schema: "authenticated services derive `companyId` from the server-verified user, never from request input"). Auth reads `User`, `Company`, `CompanyRole`, `RolePermission` and `Team`, and writes only `RefreshSession` and `User.passwordHash`. User create and update stay in `users` (04).

**Transactions.** Auth uses only the callback form `prisma.$transaction(async (tx) => …)`, never the array form (D14; the test override depends on it).

**Login** (`AuthService.login`)
1. Find the user by normalized email, selecting `id`, `companyId`, `passwordHash` and `isActive`.
2. If the user is missing, still run `bcrypt.compare` against a constant dummy hash created once at module init with `BCRYPT_ROUNDS`, to even out timing. Then return 401.
3. `bcrypt.compare` the password. On mismatch, or when `isActive` is false, return the identical 401 (D12).
4. Create the session:
   - `token = randomBytes(32).toString('base64url')`;
   - `tokenHash = createHash('sha256').update(token).digest('hex')`;
   - `expiresAt = now + REFRESH_TOKEN_TTL_DAYS`;
   - insert `RefreshSession { companyId, userId, tokenHash, expiresAt }`.
5. Sign the access JWT with `sid = session.id`, set the cookies, and return the token, its expiry and `me`.
- "Refresh tokens are stored only as SHA-256 hashes in `RefreshSession` with expiry and revocation time." The raw token never goes to the DB, the logs or a response body.

**Refresh** (`AuthService.refresh`, D7, D8)
1. Hash the cookie value and find the session by `tokenHash`, including the user. If none is found → 401.
2. If the session already has `revokedAt` set:
   - `replacedById` set **and** `now - revokedAt > REFRESH_REUSE_GRACE_SECONDS`: likely token theft. Set `revokedAt = now` on **every** session of that user with `revokedAt IS NULL`, log `[auth:refresh] refresh token reuse detected for user <id>` (never the token), and return 401.
   - Otherwise (within the 30 s grace, or a logout revocation): return 401 without revoking anything.
3. If `expiresAt <= now` or the user is inactive: set `revokedAt` if it is not set yet, then return 401.
4. In one `$transaction`:
   - create a new session with a new token and `expiresAt = now + REFRESH_TOKEN_TTL_DAYS` (sliding, no absolute cap);
   - update the old session with the conditional `where: { id, revokedAt: null }`, setting `revokedAt = now, replacedById = new.id`.
   - If that matched 0 rows, a concurrent refresh won: throw inside the transaction so it rolls back, then return 401.
5. Sign the new access JWT with the new `sid` and set the cookies.
- library-docs: "rotate on every refresh and revoke the old session".

**Logout**: revoke the cookie's session only if `revokedAt` is null. Always clear the cookies. Never throw for a missing or unknown cookie.

**Me**: map the `AuthUser` the guard already loaded to `MeResponse`. No extra query.

**Password change** (`AuthService.changePassword(user, dto)`)
- Architecture: "Password change requires the current password, rotates the active session and revokes the user's other sessions."
1. Load `passwordHash`. If `bcrypt.compare(currentPassword)` fails → 400 with `fieldErrors.currentPassword`.
2. If `bcrypt.compare(newPassword, passwordHash)` is true → 400 (must differ).
3. Hash the new password with `BCRYPT_ROUNDS`.
4. In one `$transaction`:
   - update `passwordHash`;
   - set `revokedAt = now` on every session of the user with `revokedAt IS NULL`, the current one included;
   - create one new session.
5. Sign a new access JWT and set the cookies. The old `sid` is revoked, so the old access token fails at once (D9).
6. This works the same with or without a refresh cookie on the request.

**`JwtStrategy` / `loadAuthUser`**: one query per authenticated request, with no cross-request cache (D9).

**Invariants that apply** (quoted from `architecture.md`):
- "Controllers contain no Prisma calls and no business logic." The controller only calls the service and the `auth-cookies.ts` helpers on `@Res({ passthrough: true })`.
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." Refresh and logout use `EmptyBodyDto`.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." There are no external calls here. DB failures become a generic 500 through the filter, with `[auth:<method>]` logs.
- "`JwtAuthGuard` is global; opt out per route with `@Public()`." `JwtAuthGuard` extends `AuthGuard('jwt')` and checks `IS_PUBLIC_KEY` with `Reflector.getAllAndOverride` on handler and class.
- "Super Admin keeps an immutable recovery bypass." Here this only means `/auth/me` reports the full matrix for `systemRole = SUPER_ADMIN`. The guard bypass itself is 03.
- "Titles such as Manager or Director carry no hardcoded authority; the company role decides." Only `SUPER_ADMIN` is special-cased.
- Code standards: "Strict mode on; never `any`". Enforced from this feature on (D5).

**Domain events**: none. **AuditLog**: none (08). Reuse revocations are written to the server log only.

### Forward notes

- **Feature 28 (Hardening):** basic auth rate limiting now ships in 02. Feature 28 keeps:
  - security headers;
  - backups;
  - role e2e smoke tests;
  - the accessibility pass;
  - deployment notes;
  - **moving throttler storage to Redis** before running more than one API instance. Each instance's in-memory store counts separately, so limits multiply by the instance count and reset on restart. This needs an approved Redis storage adapter, or a small custom `ThrottlerStorage` on the existing `ioredis`.
  - Also: tune the limits from production logs and set `TRUST_PROXY_HOPS` on the deployed host.
- **Feature 03:** reuse `AuthUser.permissions`, `isSuperAdmin()` and `buildPermissionMatrix()`. Do not reload permissions in the guard.
- **Feature 04:** creating a user or resetting a password must validate with `checkPasswordPolicy` / `@MeetsPasswordPolicy()`. Deactivating a user should also revoke their sessions. Even if it does not, D9 already blocks them on the next request.

---

## 6. Frontend contract

All paths are under `client/src/` (D1). Next.js 16.5.1 is installed. Its `middleware` file is deprecated and renamed `proxy`. This plan uses **no** `proxy.ts`: the API's host-only cookies on `api.<domain>` are not visible to the Next server on `app.<domain>`. Route protection is therefore the client `AuthGate` that rehydrates through `/auth/me`, as library-docs requires ("Keep layouts as Server Components; auth gate in a client provider that rehydrates through `/auth/me`"). Before writing code, `frontend-ui` must read `client/node_modules/next/dist/docs/` for route groups, `redirect`, `useRouter`, `usePathname` and `useSearchParams` (which needs a Suspense boundary), per `client/AGENTS.md`.

### Dependencies

Uninstall `lucide-react` (`npm uninstall lucide-react` in `client/`). All icons in app code come from `@hugeicons/react` with `@hugeicons/core-free-icons`, matching `components.json` `iconLibrary: hugeicons` (D2). Grep to confirm nothing imports `lucide-react`.

### Store

- `store/slices/authSlice.ts`: client-only state.
  ```ts
  type AuthState = { accessToken: string | null; accessTokenExpiresAt: string | null };
  ```
  Actions: `tokenReceived({ accessToken, accessTokenExpiresAt })` and `signedOut()`. The slice never holds the user, role or permissions; those come from the `getMe` cache. It is never persisted.
- `store/api/baseApi.ts`:
  - `fetchBaseQuery({ baseUrl: API_BASE_URL, credentials: 'include', prepareHeaders })`. `prepareHeaders` sets `Authorization: Bearer <accessToken>` when present.
  - It unwraps `{ success, data }` to `data`. Errors map to `{ status: number; message: string; fieldErrors?: Record<string, string[]>; retryAfterSeconds?: number }`, where `retryAfterSeconds` comes from the `Retry-After` header on 429.
  - `baseQueryWithReauth`: on a **401** from any URL except `/auth/login`, `/auth/refresh` and `/auth/logout`:
    1. Run one single-flight `/auth/refresh`, sharing a module-level promise (no `async-mutex`, which is not approved).
    2. Refresh 200: dispatch `tokenReceived`, then retry the original request once.
    3. Refresh 401: retry the original request once anyway, because another tab may already have rotated the cookies (D8). If that retry is 401 again, dispatch `signedOut()` and `baseApi.util.resetApiState()`.
    4. Refresh 429 or another error: return the original error **without** signing out. `AuthGate` shows its Retry state.
  - `tagTypes`: the code-standards list, unchanged. Auth uses `{ type: 'User', id: 'ME' }`.
- `store/api/authApi.ts` (`baseApi.injectEndpoints`):

| Endpoint | Kind | Request | Response | Tags / side effects |
| --- | --- | --- | --- | --- |
| `login` | mutation | `POST /auth/login` `{ email, password }` | `LoginResponse` | `invalidatesTags: [{ type: 'User', id: 'ME' }]`; `onQueryStarted` dispatches `tokenReceived` and `authApi.util.upsertQueryData('getMe', undefined, me)` |
| `refresh` | mutation | `POST /auth/refresh` | `RefreshResponse` | no tags; `onQueryStarted` dispatches `tokenReceived` |
| `logout` | mutation | `POST /auth/logout` | `null` | `invalidatesTags: [{ type: 'User', id: 'ME' }]`; on settle (success or error) dispatches `signedOut()` then `resetApiState()` |
| `getMe` | query | `GET /auth/me` | `MeResponse` | `providesTags: [{ type: 'User', id: 'ME' }]` |
| `changePassword` | mutation | `PATCH /auth/password` `{ currentPassword, newPassword }` | `RefreshResponse` | `invalidatesTags: [{ type: 'User', id: 'ME' }]`; `onQueryStarted` dispatches `tokenReceived` |

- `store/index.ts`: `makeStore()`, `RootState`, `AppDispatch`, typed `useAppDispatch` / `useAppSelector`.
- `components/providers/StoreProvider.tsx` (`"use client"`) creates the store once with `useRef`. The root `app/layout.tsx` (stays a Server Component) wraps `children` in it and renders `<Toaster />` from sonner. Do not change the fonts or the theme.
- `types/index.ts`: `ApiEnvelope<T>`, `ApiError`, `MeResponse`, `PermissionMatrix`, `PermissionModule` and `PermissionScope` string unions (mirroring the Prisma enums), `LoginResponse`, `RefreshResponse`.
- `lib/constants.ts`: `API_BASE_URL` from `NEXT_PUBLIC_API_BASE_URL`; throws a clear error if it is missing.
- `lib/password-policy.ts`: a zod refinement producing the same rule messages as the server (8+ characters, ≤ 72 bytes via `new TextEncoder().encode(v).length`, upper, lower, digit, symbol).

### Routes (`client/src/app/`)

| Route | File | Notes |
| --- | --- | --- |
| `/` | `app/page.tsx` | Server Component calling `redirect('/dashboard')` |
| `/login` | `app/(auth)/login/page.tsx` | Single focused card, no protected navigation; `LoginForm` inside Suspense |
| protected group | `app/(protected)/layout.tsx` | Server Component: `<main id="main" className="w-full px-4 py-6 sm:px-6 lg:px-8"><AuthGate>{children}</AuthGate></main>`. Replaced by AppShell in 05. |
| `/dashboard` | `app/(protected)/dashboard/page.tsx` | Temporary (D16): Card with "Signed in as {name}", email, role name, a Badge "Super Admin" when `isSuperAdmin`, a link to `/profile`, and `SignOutButton`. Replaced by 26. |
| `/profile` | `app/(protected)/profile/page.tsx` | Page title "Profile" (`text-2xl font-semibold tracking-tight`) + `ChangePasswordForm` |

### Components (named exports, `client/src/components/auth/`)

- **`LoginForm`**:
  - React Hook Form + zod: email (trimmed, valid) and password (non-empty; the policy is not applied on login).
  - Uses Card, Field/Label, Input (`type="email"` with `autoComplete="username"`; `type="password"` with `autoComplete="current-password"`) and a full-width Button. The button is disabled and shows a Spinner while submitting, which blocks duplicate submits.
  - Server `fieldErrors` appear under their fields with `role="alert"`.
  - 401 and 429 messages appear in an Alert in a live region. For 429 the message comes from the server, and the button stays disabled for `retryAfterSeconds` when known.
  - On success: `router.replace(next)`. `next` is accepted only when it starts with `/` and not `//`; otherwise `/dashboard`.
  - If `getMe` succeeds on mount, redirect to `next` straight away.
- **`AuthGate`** (`"use client"`): `useGetMeQuery()`.
  - Loading: a full-height centred Skeleton block with `aria-busy="true"`.
  - Error 401 (after the base query's refresh attempt): `router.replace('/login?next=' + encodeURIComponent(pathname))` and render nothing.
  - Any other error (incl. 429 or a network error): Alert "We couldn't load your session" with a Retry Button that calls `refetch`.
  - Success: render children.
  - This is UX only; the API is the boundary.
- **`SignOutButton`**: Button variant `outline` that calls `logout` and then `router.replace('/login')`. Disabled while pending.
- **`ChangePasswordForm`**:
  - Fields: current password (`autoComplete="current-password"`), new password and confirm new password (`autoComplete="new-password"`).
  - zod uses `lib/password-policy.ts` on the new password, checks the confirm field client-side (it is never sent), and checks new ≠ current.
  - Shows a requirements list under the new-password field (text plus a Hugeicons check/cross icon per rule, not color alone).
  - Server `fieldErrors` are shown inline; 429 shows in an Alert.
  - On success: sonner toast "Password changed. Other sessions were signed out." and the form resets.

### shadcn primitives to install (CLI, existing `components.json`; never edit the generated files)

`card`, `input`, `label`, `field`, `alert`, `skeleton`, `spinner`, `badge`, `sonner`.
- If `field` or `spinner` is not available for `base-maia`, fall back to `label` + `input` + an inline `role="alert"` paragraph, and to a disabled Button with "Signing in…" text. Report the fallback.

### States

| Surface | Loading | Empty | Error |
| --- | --- | --- | --- |
| Login | button disabled + spinner | n/a | field errors inline; 401/429 in Alert |
| AuthGate | Skeleton | n/a | 401 → redirect; other → Alert + Retry |
| Dashboard placeholder | via AuthGate | n/a | via AuthGate |
| Change password | button disabled + spinner | n/a | field errors inline; 429/unexpected in Alert |

### PermissionGate

Not used (03). The only role-dependent UI is the Super Admin badge, which reads `me.isSuperAdmin`.

### Env

`client/.env.local`: `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`. The developer creates this file.

---

## 7. Tests

**Strict-mode and seed-policy fallout (test-writer, early pass; see section 8):**
- Make `server/test/**` compile and lint under `strict` and `no-explicit-any`. For example, `helpers/db.ts` uses `Record<string, unknown>` spreads and `e as Error`; keep any assertion only where it is unavoidable, with a comment.
- `seed.e2e-spec.ts`: the shared env fixture `adminPassword: 'a-long-test-password-123'` has no uppercase letter. Change it to a compliant value such as `'Test-Password-123'`.
- Replace the case `['short password', { adminPassword: 'short' }]` with table-driven policy failures, each rejecting before any row is written:
  - 7 characters (`'Ab1!xyz'`);
  - no uppercase;
  - no lowercase;
  - no digit;
  - no symbol;
  - over 72 bytes (e.g. `'Aa1!' + 'é'.repeat(40)` = 84 bytes).
- Add one passing edge case: exactly 8 characters with all four classes is accepted.
- `emptyAll`: null `replacedById` before deleting sessions.

**Guard tests per built-in role and scope:**
- There are no permission-guarded routes yet (03).
- For each of the five built-in roles, a user can log in, and `GET /auth/me` returns:
  - Super Admin: `isSuperAdmin: true` and all 17 modules all-true at `COMPANY`.
  - Each other role: a matrix equal to `BUILT_IN_ROLES` (table-driven).
- A custom role with a missing row gets that module all false at `OWN`.
- Own / Team / Company scope tests are not applicable (03).

**Unit tests** (`npm test`, `server/src/**/*.spec.ts`, no DB):
1. `checkPasswordPolicy`:
   - each rule fails on its own;
   - `'Abcdef1!'` (8) passes and `'Abcde1!'` (7) fails;
   - 72 ASCII characters with all classes pass; 73 fail;
   - multibyte input over 72 bytes fails `maxBytes`;
   - a space counts as a symbol;
   - non-ASCII upper/lower letters count (`'Ä'`, `'ß'`).
2. `@MeetsPasswordPolicy` with `validate()` returns one message per failed rule.
3. `buildPermissionMatrix`: Super Admin gets everything even when stray rows exist; a missing row means deny; every `PermissionModule` key is present.
4. JWT extractor: the cookie wins over bearer; bearer is used when there is no cookie; neither → null.
5. `TokenService`: the token is 43 base64url characters; the hash is 64 lowercase hex and deterministic.
6. `auth-cookies`: `HttpOnly`, `SameSite=Lax`, paths `/` and `/auth`, and `Secure` only when `NODE_ENV=production`.
7. `HttpExceptionFilter`: a Prisma-like error → 500, generic message, no raw text; a validation error → 400 with `fieldErrors`; `ThrottlerException` → 429 envelope.
8. `env.ts`: a missing `JWT_ACCESS_SECRET`, a short secret or a negative `TRUST_PROXY_HOPS` throws an error naming the variable without its value.

**API e2e tests** (`server/test/auth.e2e-spec.ts`, under `npm run test:db`), D14:
- `server/test/helpers/app.ts` builds the Nest app from `AppModule` plus `configureApp`, with `.overrideProvider(PrismaService).useValue(txBound(tx))`.
  - Model delegates go to the `withRollback` transaction client.
  - `$transaction(fn)` calls `fn(tx)`; the array form throws "not supported in tests".
- A **new app per test** inside `withRollback`. This also gives each test a fresh in-memory throttler store, so tests never trip limits by accident.
- Each test creates its own company, roles (from `BUILT_IN_ROLES`), users (bcrypt with `BCRYPT_ROUNDS`) and sessions. Requests within a test run sequentially.
- `jest-db.json` `testRegex` gains `auth`, and `jest-e2e.json` excludes it.
- Dev DB `counts()` must be identical before and after the suite.

Flow tests:
1. **Login** → 200, `success: true`, `accessToken` and `me` in the body.
   - `Set-Cookie` has `vista_at` (Path=/; HttpOnly; SameSite=Lax) and `vista_rt` (Path=/auth; HttpOnly; SameSite=Lax).
   - One `RefreshSession` exists; its 64-hex hash is not equal to the cookie value.
2. **Reload keeps session**: `/auth/me` with only the `vista_at` cookie → 200. With only bearer → 200. With neither → 401 envelope.
3. **Refresh rotates** → 200.
   - Both cookies change.
   - The old session has `revokedAt` and `replacedById` = new id; the new session is active.
   - The new access cookie works on `/auth/me`.
   - The **old access token → 401**, because its `sid` is revoked (D9).
4. **Old refresh token within grace** → 401, and the new session is still active.
5. **Old refresh token after grace** (old `revokedAt` moved back by 31 s) → 401, and every session of the user is revoked.
6. **Logout revokes** → 200, `data: null`.
   - `revokedAt` is set; both cookies are cleared (`Max-Age=0`).
   - The previous access token → 401; the old `vista_rt` on refresh → 401.
   - Logout again with no cookie → 200.
7. **Deactivated user**: login → 401 with a body identical to a wrong password; an existing access token → 401; refresh → 401.
8. **Unknown email vs wrong password**: identical 401 bodies.
9. **Expired refresh session** → 401.
10. **Password change**:
    - wrong current → 400 `fieldErrors.currentPassword`;
    - same as current → 400;
    - `'abcdefgh'` → 400 with `fieldErrors.newPassword` listing uppercase, digit and symbol;
    - success → 200 with new cookies; all other sessions revoked; the old access token → 401; login with the old password → 401 and with the new one → 200.
11. **Validation**: login with an extra body field → 400; invalid email → 400 with `fieldErrors.email`; refresh with a body field → 400.
12. **Health**: `/health` 200 without auth; an unknown route without auth → 401.
13. **Concurrency**: two refreshes with the same token → exactly one 200 and one new session. If the single tx connection serializes them, assert the conditional update path instead; test-writer notes which.
14. **Rate limits** (D15):
    - 5 logins for `a@x.test` with a wrong password → 401 each; the 6th → 429, envelope `{ success: false, error }`, `Retry-After` header present.
    - A login for `b@x.test` from the same IP still → 401 (not 429), which proves the per-account key.
    - 30 logins across different emails → the 31st → 429 (per-IP).
    - 6 password changes → the 6th → 429.
    - 31 refreshes → the 31st → 429, and cookies are not cleared.
    - `/auth/me` and `/auth/logout` are never 429.

**Invariant checks:**
- `auth.controller.ts` imports no Prisma.
- The refresh token and `passwordHash` never appear in any response body (login, refresh, password, me).
- No `any` in new code (lint `error`).

**Client:** no test runner is approved, so there are no `*.test.tsx` files. Typecheck, lint, build and the manual test cover the client.

**Manual test** (developer), from build-plan 02:
1. `server/.env` has:
   - `JWT_ACCESS_SECRET` (32+ characters);
   - `CLIENT_URL=http://localhost:3000`;
   - `PORT=4000`;
   - a `SEED_ADMIN_PASSWORD` that meets the new policy;
   - no `JWT_REFRESH_SECRET` needed.
   Create `client/.env.local` with `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`.
2. `cd server && npm run start:dev`; `cd client && npm run dev`.
3. Open `http://localhost:3000/dashboard` → redirected to `/login?next=%2Fdashboard`.
4. Wrong password → "Invalid email or password". Correct seeded admin credentials → `/dashboard` with name, role "Super Admin" and the badge.
5. **Reload keeps session**: reload → still on `/dashboard`. Local and session storage hold no token.
6. **Refresh rotates**: delete the `vista_at` cookie in DevTools and reload → still signed in.
   - Network shows `/auth/me` 401 → `/auth/refresh` 200 → `/auth/me` 200.
   - The `vista_rt` value has changed.
   - In Prisma Studio, the old session row has `revokedAt` and `replacedById` set.
7. **Logout revokes**: Sign out → `/login`. Cookies are gone and the session row has `revokedAt`. Reloading `/dashboard` → `/login`.
8. `/profile`:
   - `password` is rejected with the requirement list;
   - a compliant new password succeeds;
   - sign out → the old password fails and the new one works.
9. Six wrong passwords for one email within a minute → "Too many attempts…" on the sixth.

---

## 8. Work split

Dependency installs are listed per agent. Agents never read `.env` files. Before step 2, the developer makes sure `server/.env` has `JWT_ACCESS_SECRET`, `CLIENT_URL` and a policy-compliant `SEED_ADMIN_PASSWORD`, and removes `JWT_REFRESH_SECRET`.

1. **`backend-api`: foundation (first, sequential):**
   - In `server/`: `npm install cookie-parser @nestjs/throttler` and `npm install -D @types/cookie-parser`.
   - Strict mode (D5): `server/tsconfig.json` `strict: true` (drop `noImplicitAny: false`, `strictBindCallApply: false`, the redundant `strictNullChecks`); `eslint.config.mjs` `no-explicit-any: 'error'`.
   - Fix the fallout in `server/src/**` (`main.ts`, app controller/service, `common/`).
   - Add `common/password-policy.ts` and the new constants, so the seed can import them in step 2.
   - Report the remaining `prisma/` and `test/` errors to the orchestrator; they belong to other agents.
2. **In parallel, after step 1:**
   - **`db-schema`:**
     - the `add_refresh_session_rotation_link` migration + `prisma generate`;
     - switch `readSeedEnv` to `checkPasswordPolicy` (section 3);
     - fix strict-mode errors in `server/prisma/**` and `prisma.config.ts`;
     - run the seed once on the dev DB: it must report "skipped" for everything and leave the admin password hash unchanged.
   - **`test-writer`: fallout pass:** make `server/test/**` strict- and lint-clean, apply the seed-test policy changes and the `emptyAll` change (section 7). Run `npm run test:db` for the 01 suites once `db-schema` is done.
3. **In parallel, after step 2:**
   - **`backend-api`: feature:**
     - `server/src/prisma/`, the rest of `common/`, `app.setup.ts`;
     - `AppModule` providers, `main.ts` (`validateEnv()` first, then `configureApp`, listen on `PORT`);
     - `auth/` with throttling;
     - the `/health` replacement.
     - Read the installed `@nestjs/throttler` docs/typings first.
   - **`frontend-ui`:**
     - in `client/`: `npm uninstall lucide-react`;
     - shadcn CLI installs (section 6);
     - store, `baseApi`, `authApi`, `authSlice`, `StoreProvider`, `types`, `lib/constants.ts`, `lib/password-policy.ts`, routes and components.
     - Read the Next 16 docs first.
4. **`test-writer`: feature tests:** unit specs, `test/helpers/app.ts`, `auth.e2e-spec.ts`, and the `jest-db.json` / `jest-e2e.json` / `app.e2e-spec.ts` updates.
5. **`invariant-reviewer`**, then **`docs-keeper`**. `docs-keeper` (its files only):
   - `build-plan.md`: mark 02. Update item 28's text to "Auth rate limiting storage on Redis for multi-instance, limit tuning" in place of "Auth rate limiting".
   - `progress-tracker.md`: record D1–D17 and the verification. Mark plan-01 questions 11 (password policy, now D6), 13 (strictness, D5) and 14 (client layout, D1) as resolved.
   - `ui-registry.md`: register `LoginForm`, `AuthGate`, `SignOutButton`, `ChangePasswordForm`.

**Doc edits outside docs-keeper's files (for the orchestrator to make or delegate):**
- `CLAUDE.md` Known conflicts: add the row "Docs say `client/app/`, `client/components/`, `client/store/` → use `client/src/app/`, `client/src/components/`, `client/src/store/`" (D1).
- `context/code-standards.md`:
  - Dependencies, backend: add `cookie-parser`, `@types/cookie-parser` and `@nestjs/throttler`.
  - Dependencies, frontend: replace `lucide-react` with `@hugeicons/react` and `@hugeicons/core-free-icons`; add `@base-ui/react`, `class-variance-authority`, `cn`, `tw-animate-css` and `shadcn` (D2).
  - Env table: remove `JWT_REFRESH_SECRET`; add `NODE_ENV` (server, cookie `Secure`) and `TRUST_PROXY_HOPS` (server, optional, default 0). Change the `SEED_ADMIN_PASSWORD` note from "≥ 12 chars" to "must meet the password policy (8+ chars, upper, lower, digit, symbol, ≤ 72 bytes)".
  - API Response Shape: document the optional `fieldErrors` on validation 400s (D13).
  - Import Aliases: "In `server`, relative imports for now; no alias is configured" (D4).
- `context/ui-rules.md`: change "Lucide icons at the size inherited from the primitive" to "Hugeicons (from the shadcn preset) at the size inherited from the primitive" (D2).
- `context/library-docs.md`:
  - Auth section: refresh tokens are opaque and the access token carries `sid`.
  - Add a `@nestjs/throttler` section: named throttlers on auth routes only, in-memory store, `TRUST_PROXY_HOPS`, Redis storage before multi-instance.
- `context/architecture.md` Auth: add "Access tokens are bound to their refresh session; revoking a session ends its access token immediately" and the rate-limit note.

---

## 9. Open questions

None. All questions were answered by the developer on 2026-12-14.

### Resolved decisions (developer, 2026-12-14)

- **D1. Client layout:** keep `client/src/`. The orchestrator adds the Known-conflicts row to `CLAUDE.md`.
- **D2. Icons and scaffold packages:**
  - Icons are Hugeicons.
  - Approved: `@hugeicons/react`, `@hugeicons/core-free-icons`, `@base-ui/react`, `class-variance-authority`, `cn` (confirmed intended; shadcn's own package), `tw-animate-css` and `shadcn`.
  - `lucide-react` is removed from client dependencies.
- **D3. Cookie parsing:** `cookie-parser` + `@types/cookie-parser` approved.
- **D4. Server imports:** relative imports for now.
- **D5. TypeScript strict:** on now (`strict: true`, `no-explicit-any` as error) before module code. Existing feature-01 errors are fixed as part of 02.
- **D6. Password policy** *(differs from the planner's recommendation)*:
  - at least 8 characters, with at least one uppercase letter, one lowercase letter, one digit and one symbol;
  - at most 72 UTF-8 bytes;
  - the new password must differ from the current one.
  - One shared helper is used by the change-password DTO and the seed. The seed validation and its test are updated. The existing seeded admin is unaffected.
- **D7. Lifetimes:** access token 15 min; refresh 7 days, sliding (reset on rotation); no absolute cap.
- **D8. Reuse detection:** add `replacedById`. A replay more than 30 s after rotation revokes all of the user's sessions; within 30 s it gets a plain 401.
- **D9. Session-bound access tokens:** every request checks that the session and the user are still active (immediate revocation).
- **D10.** `JWT_REFRESH_SECRET` is removed.
- **D11.** `/auth/me` returns the full permission object; the server fills it in as all-true `COMPANY` for Super Admin.
- **D12.** A deactivated user gets the same 401 "Invalid email or password".
- **D13.** `fieldErrors` on validation 400s.
- **D14.** HTTP tests swap `PrismaService` for a client bound to the `withRollback` transaction; auth uses only callback-form `$transaction`.
- **D15. Rate limiting** *(differs from the planner's recommendation)*:
  - implemented now with `@nestjs/throttler` (approved), on login, refresh and password change;
  - responses are 429 in the envelope;
  - storage is in-memory for now; Redis storage is needed before multi-instance (feature 28 forward note).
- **D16. Screens:** temporary `/dashboard` (current user, role, sign out) and `/profile` with change password.
- **D17. Hosting:** same site via subdomains (`app.<domain>` + `api.<domain>`), `SameSite=Lax`, no `/api` prefix.

### Non-blocking notes (no answer needed to build)

- Plan-01 question 10 (single `name` field) is unchanged; `/auth/me` returns `name`.
- The throttler limit values (5/min per account, 30/min per IP, 30/min refresh, 5 per 15 min password change) are starting values in constants. They can be tuned without a contract change.
