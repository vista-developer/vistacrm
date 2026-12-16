# 02a Forgot Password

Build-plan item: Phase 1, feature 02a.
- Emailed one-time reset link via SMTP, 30-minute expiry, single use, all sessions revoked on reset.
- Env: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. When SMTP is unset in dev, the reset link is logged to the server console.
- Fills the reserved `data-slot="login-forgot-password"` placeholder in `LoginForm`.

**Status of this contract:** draft. Sections 3 to 6 follow the **recommended** answer of every question in section 9. Wherever a section depends on one of those answers it cites `Q<n>`. If the developer picks a different answer, the cited lines change before building starts. No agent starts work until the developer has answered section 9.

Developer facts this plan already follows (not open):
- nodemailer over SMTP. `nodemailer@^10.6.6` and `@types/nodemailer` are already in `server/package.json` and on the approved list.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` are already set in `server/.env`. No agent reads any `.env` file.
- The link expires after 30 minutes and works once. A successful reset revokes every refresh session of the user.
- Dev fallback: with SMTP unset, the reset link is logged to the server console.
- Brand name in email and pages: "Vista CRM".
- Password policy is the same as feature 02 (D6). Client messages match the server's verbatim.
- Rate limiting uses the existing `@nestjs/throttler` setup.
- No user enumeration: the response is the same whether or not the email exists.

Built on feature 02 as implemented:
- `AuthController` with `AuthThrottlerGuard` and per-route `@SkipThrottle`;
- `TokenService` (32 random bytes, base64url, SHA-256 hex);
- `checkPasswordPolicy` and `@MeetsPasswordPolicy()`;
- `validateEnv()` in `common/config/env.ts`;
- `createTestApp(tx)` in `server/test/helpers/app.ts`;
- client `authApi`, `baseApi` (`AUTH_PATHS`, `NO_REAUTH_PATHS`), `lib/password-policy.ts`, `PasswordInput`, `ChangePasswordForm`, `LoginForm`, and the split auth page layout.

---

## 1. Goal

The developer runs the server on :4000 and the client on :3000.

1. On `/login`, a right-aligned **"Forgot password?"** link appears under the password field, in the reserved slot. It opens `/forgot-password`.
2. `/forgot-password` uses the same split layout as login. The developer enters an email and submits. Whether the email exists, is inactive or is unknown, the page shows the same confirmation: "If an account exists for that email, we've sent a link to reset your password. The link expires in 30 minutes."
3. With SMTP configured, the seeded admin's inbox receives "Reset your Vista CRM password", with a link to `http://localhost:3000/reset-password#token=…`. With SMTP unset in dev, the same link appears in the server console.
4. The link opens `/reset-password`. The developer enters a new password and confirms it, with the same live requirement list as `/profile`. On success they are sent to `/login` with a toast: "Password reset. Sign in with your new password." The reset does not sign them in (Q6).
5. The old password no longer works and the new one does. Any browser that was signed in as that user is signed out on its next request.
6. Opening the same link again, or any link older than 30 minutes, shows "This reset link is invalid or has expired." with a link to request a new one.
7. Repeated requests are rate-limited with the same "Too many attempts. Try again in N seconds." 429 message as login.

---

## 2. Scope

**In**

Server:
- Prisma: the `PasswordResetToken` model and its migration (section 3).
- `server/src/mail/` module (architecture tree: "`mail/` → SMTP transport + templates"):
  - `mail.module.ts`, `mail.service.ts`, `mail.types.ts`;
  - `templates/password-reset.template.ts`, a pure function.
  - The SMTP config comes from env (Q9). `MailService` is the only place that imports nodemailer (code-standards: "Email and PDF code sits behind `MailService` / `PdfService`").
- `server/src/auth/`:
  - `password-reset.service.ts`, which holds all reset logic;
  - `dto/forgot-password.dto.ts` and `dto/reset-password.dto.ts`;
  - two new routes on `AuthController`;
  - new throttlers in `AuthModule`;
  - `AuthModule` imports `MailModule`.
- `AuthService.changePassword`: also revokes the user's outstanding reset tokens (Q3).
- `common/config/env.ts`: SMTP validation through the pure `readSmtpConfig(source)` (Q9, Q10).
- `common/constants.ts`: new constants (section 4).

Client (`client/src/`):
- `authApi`: the `forgotPassword` and `resetPassword` mutations.
- `lib/constants.ts`: add the two paths to `AUTH_PATHS`. `baseApi`: add them to `NO_REAUTH_PATHS`.
- Routes `app/(auth)/forgot-password/page.tsx` and `app/(auth)/reset-password/page.tsx`.
- Components:
  - `AuthPageShell`, extracted from the login page so all three auth pages share it;
  - `ForgotPasswordForm` and `ResetPasswordForm`;
  - `PasswordRequirementList`, extracted from `ChangePasswordForm` with no behaviour change.
- `LoginForm`: fill the `login-forgot-password` slot.

**Out**
- Admin-initiated password reset or "send reset link" from `/settings/users` (04).
- Inviting users or setting a first password by email (04).
- Reading the SMTP transport from the company `MAIL` Setting with encrypted credentials. That comes with the Settings work or feature 17 (Q9).
- Queuing email through BullMQ. Sending is in-process for now (Q8); the queue arrives in 17.
- `AuditLog` writes (08).
- A cleanup job for expired or used `PasswordResetToken` rows (later, with BullMQ).
- Email templates editable in `/settings/templates`.
- An endpoint that checks token validity before submit (Q12).
- MFA, magic-link login, and a "Remember me" option.
- Client unit tests: no client test runner is approved.

---

## 3. Prisma changes

**New model `PasswordResetToken`** (company-scoped; `companyId` comes from the user row, never from input)

| Field | Type | Notes |
| --- | --- | --- |
| id | `String @id @default(uuid()) @db.Uuid` | |
| companyId | `String @db.Uuid` | FK → Company, `onDelete: Restrict` |
| userId | `String @db.Uuid` | FK → User, `onDelete: Cascade` (same as RefreshSession) |
| tokenHash | `String @unique` | SHA-256 hex of the raw token (Q1). The raw token is never stored. |
| expiresAt | `DateTime @db.Timestamptz(3)` | `createdAt + PASSWORD_RESET_TOKEN_TTL_MINUTES` (30) |
| usedAt | `DateTime? @db.Timestamptz(3)` | Set when this token successfully resets the password |
| revokedAt | `DateTime? @db.Timestamptz(3)` | Set when the token is superseded by a newer request (Q2), by another token's successful reset, or by a password change (Q3) |
| createdAt | `DateTime @default(now()) @db.Timestamptz(3)` | |

- Relations: add `passwordResetTokens PasswordResetToken[]` to `Company` and to `User`.
- Indexes: `@@index([userId, createdAt])` for the cooldown lookup and "revoke outstanding" (Q4), `@@index([expiresAt])` for a later cleanup job, and `@@index([companyId])`.
- No request IP or user-agent is stored (Q14).

**Raw SQL** appended to the migration. The names are fixed so the schema-constraint tests can assert on them:
```sql
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_token_hash_format_check"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_expires_after_created_check"
  CHECK ("expiresAt" > "createdAt");
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_used_or_revoked_check"
  CHECK ("usedAt" IS NULL OR "revokedAt" IS NULL);
```

**Migration:** `add_password_reset_token`.
1. Create it with `--create-only`, append the SQL, then apply it.
2. Run `prisma generate`.
3. Confirm that the live-DB-vs-schema diff is empty, using the same method as 01 and 02.

**Test helper (test-writer's file):** `server/test/helpers/db.ts` → `emptyAll` deletes `passwordResetToken` rows before users. `counts()` gains `passwordResetTokens`.

**Seed additions:** none.

---

## 4. API contract

The envelope, base URL, validation pipe and filter are unchanged from feature 02. Neither route uses `@RequirePermission`. Both are `@Public()`, because the caller is not signed in.

### New constants (`server/src/common/constants.ts`)

```ts
export const BRAND_NAME = 'Vista CRM';
export const PASSWORD_RESET_TOKEN_TTL_MINUTES = 30;
export const PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS = 60;   // Q4
export const FORGOT_ACCOUNT_LIMIT = 3;                      // per ip+email
export const FORGOT_IP_LIMIT = 10;                          // per ip
export const FORGOT_WINDOW_SECONDS = 900;
export const RESET_IP_LIMIT = 10;
export const RESET_WINDOW_SECONDS = 900;
export const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
export const SMTP_SOCKET_TIMEOUT_MS = 20_000;
```

### Rate limits (added to `ThrottlerModule.forRoot` in `AuthModule`)

| Throttler name | Route | Limit / window | Tracker key |
| --- | --- | --- | --- |
| `forgotAccount` | `POST /auth/forgot-password` | 3 per 900 s | `ipOf(req) + ':' + trimmed lowercased body.email` (the same shape as `accountTracker`) |
| `forgotIp` | `POST /auth/forgot-password` | 10 per 900 s | `ipOf(req)` |
| `resetIp` | `POST /auth/reset-password` | 10 per 900 s | `ipOf(req)` |

- **Every throttler applies to every route under the guard unless that route skips it.** So:
  - every existing `@SkipThrottle({...})` on `login`, `refresh`, `logout`, `me` and `changePassword` must add `forgotAccount: true, forgotIp: true, resetIp: true`;
  - `forgot-password` skips `loginAccount`, `loginIp`, `refresh`, `passwordChange` and `resetIp`;
  - `reset-password` skips everything except `resetIp`.
- `backend-api` re-reads the installed `@nestjs/throttler` typings before the edit. Test 15 in section 7 proves no route picked up a foreign limit.
- A 429 goes through `AuthThrottlerGuard`, so the body and `Retry-After` header are unchanged: "Too many attempts. Try again in N seconds."
- A 429 on `forgotAccount` does not enumerate accounts, because it fires for unknown emails exactly as for known ones.

### `POST /auth/forgot-password`: `@Public()`, throttled `forgotAccount` + `forgotIp`

`ForgotPasswordDto`

| Field | Rules |
| --- | --- |
| email | `@Transform(trim + toLowerCase)`, `@IsEmail()`, `@MaxLength(254)` (identical to `LoginDto.email`) |

Response `200`, `data: null`. The status and body are identical in every case: unknown email, inactive user, cooldown hit, SMTP failure, or success (Q5, Q7).

Errors:
- `400`: validation, with `fieldErrors.email` (missing or malformed email, extra field). This reveals nothing about accounts.
- `429`: rate limit.

Sets or clears no cookies.

### `POST /auth/reset-password`: `@Public()`, throttled `resetIp`

`ResetPasswordDto`

| Field | Rules |
| --- | --- |
| token | `@IsString()`, `@Matches(/^[A-Za-z0-9_-]{43}$/, { message: INVALID_RESET_LINK })`. This is the 43-character base64url form of 32 random bytes. |
| newPassword | `@IsString()`, `@MeetsPasswordPolicy()` (the decorator from 02) |

`INVALID_RESET_LINK = 'This reset link is invalid or has expired.'`, a constant exported from `password-reset.service.ts` or `auth.types.ts`.

Response `200`, `data: null`. No cookies are set (Q6).

Errors:
- `400` `INVALID_RESET_LINK`, with **no** `fieldErrors`, when the token is unknown, expired, already used, revoked, or belongs to an inactive user, or when it loses a concurrent-use race. A malformed token is also `400`; it carries `fieldErrors.token`, but its `error` text is the same `INVALID_RESET_LINK`.
- `400` validation, `fieldErrors.newPassword` listing every failed policy rule. The policy is checked by the DTO before the token is looked up, so the token is **not** consumed.
- `400` `'New password must be different from the current password'` with `fieldErrors.newPassword` (Q13). This is checked only after the token is valid, and the token is **not** consumed.
- `429`: rate limit.

Never `401`: the client's refresh-on-401 logic must not fire on these routes.

### Shared types

Server `auth.types.ts` and client `types/index.ts`:
```ts
type ForgotPasswordRequest = { email: string };
type ResetPasswordRequest = { token: string; newPassword: string };
// both responses: null
```

### Env (`common/config/env.ts`, Q9 and Q10)

Add `readSmtpConfig(source)`, a pure function that returns `SmtpConfig | null` or pushes problems. `validateEnv` calls it and adds `smtp: SmtpConfig | null` to `Env`.

```ts
type SmtpConfig = {
  host: string;
  port: number;            // 1..65535
  secure: boolean;         // port === 465 (Q10)
  auth: { user: string; pass: string } | null;
  from: string;            // e.g. "Vista CRM <no-reply@example.com>"
};
```

| Condition | Result |
| --- | --- |
| None of the five `SMTP_*` set | `smtp: null`. Allowed only when `NODE_ENV !== 'production'`. In production this fails with "SMTP_HOST, SMTP_PORT and SMTP_FROM are required in production" (Q11). |
| Any of `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` set | All three are required: "SMTP_HOST, SMTP_PORT and SMTP_FROM must be set together" |
| `SMTP_PORT` not an integer 1..65535 | "SMTP_PORT must be an integer between 1 and 65535" |
| Only one of `SMTP_USER` / `SMTP_PASS` set | "SMTP_USER and SMTP_PASS must be set together". Both unset means an unauthenticated relay. |

Messages name the variable and never its value (feature 02 rule).

### `MailService` (`server/src/mail/`)

```ts
type MailMessage = { to: string; subject: string; text: string; html: string };
class MailNotConfiguredError extends Error {}

@Injectable() class MailService {
  isConfigured(): boolean;
  send(message: MailMessage): Promise<void>; // throws MailNotConfiguredError when smtp is null; rethrows transport errors
}
```

- The transport is created once, lazily, with `nodemailer.createTransport` and these options:
  - `host` and `port`;
  - `secure`, derived from the port (Q10);
  - `requireTLS: !secure && NODE_ENV === 'production'`;
  - `auth` when present;
  - `connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS`, `greetingTimeout: SMTP_CONNECTION_TIMEOUT_MS`, `socketTimeout: SMTP_SOCKET_TIMEOUT_MS`.
- The `from` address is `SmtpConfig.from`.
- `backend-api` reads the installed nodemailer 10 typings for these option names before writing the service.
- `MailModule` is a plain module that exports `MailService`. Its config comes from a factory provider that calls `readSmtpConfig(process.env)`; problems were already caught by `validateEnv` at startup.
- `MailService` never logs message bodies. On failure it logs `[mail:send] <error.message>` with the recipient domain only, and rethrows. The caller owns the try/catch, per the architecture rule "External calls (storage, queue, email) are wrapped in try/catch".

### Email content (`templates/password-reset.template.ts`, Q15)

```ts
function passwordResetEmail(input: { name: string; resetUrl: string; expiresInMinutes: number }): { subject: string; text: string; html: string };
```

- Subject: `Reset your Vista CRM password`, from `BRAND_NAME`.
- Body, in both text and HTML:
  - "Hi {name},"
  - one sentence saying a reset was requested for their Vista CRM account;
  - the link;
  - "This link expires in 30 minutes and can be used once.";
  - "If you didn't ask for this, you can ignore this email. Your password won't change.";
  - signed "Vista CRM".
- The HTML is minimal inline markup: a paragraph, a plain `<a>`, no images, no external CSS, no tracking. `name` and `resetUrl` are HTML-escaped, and the `href` is the same escaped URL.
- Reset URL: `${env.clientUrl}/reset-password#token=${rawToken}` (Q16, Q17). `clientUrl` is already trimmed of trailing slashes by `validateEnv`.

---

## 5. Service rules

**Scope.** `ownerScope()` does not apply: no owned records are involved. `companyId` on the token comes from the user row (db-schema: "authenticated services derive `companyId` from the server-verified user, never from request input"). `PasswordResetService` reads `User` and writes `PasswordResetToken`, `User.passwordHash` and `RefreshSession.revokedAt`.

**Transactions.** Use only the callback form `prisma.$transaction(async (tx) => …)` (02 D14).

### `PasswordResetService.requestReset(email)` (called by the controller; returns at once)

Q5 and Q8 apply.
1. The controller awaits `requestReset`, and `requestReset` only schedules the work: it pushes the promise of `processRequest(email)` into an in-flight set and returns `void`. The promise is not awaited on the request path, so a known email and an unknown email return in the same time.
2. The promise has a `.catch` that logs `[auth:forgotPassword] <message>` and never rethrows, so it is not a floating promise under lint. `whenIdle(): Promise<void>` resolves when the in-flight set is empty. Tests use it, and it is harmless in production.
3. `processRequest(email)`:
   1. Find the user by normalized email, selecting `id`, `companyId`, `name`, `email` and `isActive`. If the user is not found or is inactive, return without sending anything (Q7).
   2. **Cooldown (Q4).** If the user has a token with `createdAt > now - PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS`, return. This stops many IPs from mail-bombing one inbox.
   3. Generate the token with `TokenService` (32 random bytes, base64url, SHA-256 hex hash). Add a generic `generateOpaqueToken()` that wraps the existing code, or reuse `generateRefreshToken()`; `backend-api` picks one, and no new crypto is written.
   4. In one `$transaction`:
      - set `revokedAt = now` on every token of the user where `usedAt IS NULL AND revokedAt IS NULL` (Q2);
      - create the new row with `expiresAt = now + 30 min`.
   5. If `mail.isConfigured()`, send `passwordResetEmail(...)` to `user.email`, inside try/catch. On failure, log `[auth:forgotPassword] reset email failed for user <id>` and keep the token row; it expires on its own.
   6. If it is not configured, the env check has already guaranteed that `NODE_ENV !== 'production'`. Log with `Logger.warn`: `[auth:forgotPassword] SMTP not configured; reset link for <email>: <resetUrl>`. **This dev log is the only place the raw token may appear.** It never appears in responses, the DB or other logs.

### `PasswordResetService.resetPassword(dto)`

1. Hash `dto.token` with SHA-256, then find the token by `tokenHash` with its user (`id`, `companyId`, `isActive`, `passwordHash`).
2. Reject with `400 INVALID_RESET_LINK` if any of these holds:
   - no row;
   - `usedAt` or `revokedAt` is set;
   - `expiresAt <= now`;
   - the user is inactive.
3. If `bcrypt.compare(newPassword, passwordHash)` is true → `400` "must be different" (Q13). The token stays unused.
4. `bcrypt.hash(newPassword, BCRYPT_ROUNDS)`, outside the transaction.
5. In one `$transaction`:
   - conditional `updateMany` with `where { id, usedAt: null, revokedAt: null, expiresAt: { gt: now } }`, setting `usedAt = now`. If that matched 0 rows, throw inside the transaction so it rolls back, then return `400 INVALID_RESET_LINK` (a concurrent use won);
   - update `User.passwordHash`;
   - set `revokedAt = now` on every `RefreshSession` of the user where `revokedAt IS NULL`. Because access tokens are bound to their session (02 D9), every open access token fails on its next request;
   - set `revokedAt = now` on every other `PasswordResetToken` of the user where `usedAt IS NULL AND revokedAt IS NULL`.
6. Return `null`. No session is created and no cookies are set (Q6).

### `AuthService.changePassword` (feature 02, extended, Q3)

Inside its existing transaction, also set `revokedAt = now` on the user's outstanding reset tokens (`usedAt IS NULL AND revokedAt IS NULL`). To keep module boundaries, the auth module owns both models, so a direct `tx.passwordResetToken.updateMany` is fine here.

### Invariants that apply (quoted from `architecture.md`)

- "Controllers contain no Prisma calls and no business logic." The two new handlers only call the service.
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." `ForgotPasswordDto` and `ResetPasswordDto` cover this.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." The SMTP send is caught in `processRequest`, and the request path never awaits it.
- "Passwords are hashed with bcrypt. Refresh tokens are stored only as SHA-256 hashes…". The same rule now covers reset tokens: only `tokenHash` is stored.
- "`JwtAuthGuard` is global; opt out per route with `@Public()`." Both routes are `@Public()`.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." `auth` uses `mail` only through the exported `MailService`.
- code-standards: "Email and PDF code sits behind `MailService` / `PdfService` so templates and transports can change without touching business modules."
- code-standards: "Never hardcode keys, URLs or secrets." The link base comes from `CLIENT_URL`, and SMTP settings come from env.

**Domain events:** none. **AuditLog:** none (the model arrives in 08). Forward note for 08: record `PASSWORD_RESET_REQUESTED` and `PASSWORD_RESET_COMPLETED` once `AuditLog` exists.

---

## 6. Frontend contract

All paths are under `client/src/`. Before writing code, `frontend-ui` reads `client/node_modules/next/dist/docs/` for `metadata` (including `referrer`), `useRouter` and Client Components. `useSearchParams` is not needed, because the token is read from `window.location.hash`.

### `store/api/authApi.ts` (additions)

| Endpoint | Kind | Request | Response | Tags / side effects |
| --- | --- | --- | --- | --- |
| `forgotPassword` | mutation | `POST /auth/forgot-password` `{ email }` | `null` | `invalidatesTags: []`, explicitly empty, because no cached server data changes |
| `resetPassword` | mutation | `POST /auth/reset-password` `{ token, newPassword }` | `null` | `invalidatesTags: [{ type: 'User', id: 'ME' }]`. If this browser was signed in as that user, the next `getMe` gets a 401, the refresh fails, and the user is signed out through the existing `baseApi` path. |

Export `useForgotPasswordMutation` and `useResetPasswordMutation`.

- `lib/constants.ts`: `AUTH_PATHS` gains `forgotPassword: "/auth/forgot-password"` and `resetPassword: "/auth/reset-password"`.
- `baseApi`: `NO_REAUTH_PATHS` gains both paths. They are public and never return 401, so this is defensive.
- `types/index.ts`: `ForgotPasswordRequest` and `ResetPasswordRequest`.

### Routes (`client/src/app/(auth)/`)

| Route | File | Notes |
| --- | --- | --- |
| `/forgot-password` | `forgot-password/page.tsx` | Server Component. `metadata.title` "Forgot password \| Vista CRM". Renders `AuthPageShell` with `ForgotPasswordForm`. |
| `/reset-password` | `reset-password/page.tsx` | Server Component. `metadata.title` "Reset password \| Vista CRM", plus `metadata.referrer: 'no-referrer'`. Renders `AuthPageShell` with `ResetPasswordForm`. |
| `/login` | `login/page.tsx` | Refactored to use `AuthPageShell`, with no visual change |

None of these use `AuthGate`.

### Components (`client/src/components/auth/`, named exports)

- **`AuthPageShell`** (Server Component):
  - Props: `{ ariaLabel: string; children: ReactNode }`.
  - It is the login page's current markup moved verbatim: `main#main` grid, `LoginBrandPanel`, mobile logo, the "Staff sign-in" label, the centred form area and the "Authorised users only." footer.
  - `children` goes where `<Suspense><LoginForm/></Suspense>` sits today. Each page supplies its own `Suspense` if it needs one.
  - The login page must look and behave exactly as before.
- **`PasswordRequirementList`**:
  - Props: `{ password: string; touched: boolean; id?: string }`.
  - It is the `<ul>` rule checklist from `ChangePasswordForm`, moved verbatim: `PASSWORD_RULE_ORDER` and `PASSWORD_RULE_LABELS`, Tick/Cancel Hugeicons, and `sr-only` "(met)" / "(not met)".
  - `ChangePasswordForm` switches to it with no behaviour change.
  - The `id` lets the new-password input reference it through `aria-describedby`.
- **`LoginForm`**: fill the slot. Keep `data-slot="login-forgot-password"`, and inside it render `<Link href="/forgot-password" className={cn(buttonVariants({ variant: "link", size: "sm" }))}>Forgot password?</Link>`, following the `DashboardPlaceholder` link pattern. If `size: "sm"` does not exist in the installed `buttonVariants`, use the nearest existing size and report it. Nothing else in `LoginForm` changes. Do not pass the typed email in the URL (Q18).
- **`ForgotPasswordForm`** (`"use client"`):
  - Header, in the `LoginForm` style:
    - eyebrow "Account recovery";
    - `h1` "Forgot your password?" (`text-4xl font-semibold tracking-tight`, the auth-page exception in `ui-rules.md`);
    - body "Enter your work email and we'll send you a link to reset it."
  - React Hook Form + zod: `email`, trimmed, with "Email is required" / "Enter a valid email address" (same as login). The input is `type="email"`, `autoComplete="username"`, `autoCapitalize="none"`, `spellCheck={false}`.
  - Submit: Button `size="lg"`, full width. It shows "Sending link..." while pending and is disabled while pending or during a 429 countdown. The form has `aria-busy`.
  - On success, replace the form with a confirmation panel inside a `role="status"` live region:
    - heading "Check your email";
    - "If an account exists for {email}, we've sent a link to reset your password. The link expires in 30 minutes.";
    - a "Back to sign in" link to `/login`;
    - a secondary "Send another link" button that re-submits the same email and respects 429 the same way.
    - The same panel shows for every 200; no branch depends on whether the account exists.
  - Errors:
    - server `fieldErrors.email` goes under the field with `role="alert"`;
    - 429 shows the server message in `Alert variant="destructive"` inside `aria-live="polite"` and starts the `retryAfterSeconds` countdown, the same as `LoginForm`;
    - anything else shows "Something went wrong. Try again." through `isApiError`.
  - A "Back to sign in" link to `/login` sits under the form at all times.
- **`ResetPasswordForm`** (`"use client"`):
  - On mount, read `window.location.hash` and parse `token` with `URLSearchParams(hash.slice(1))`. Then strip the fragment with `history.replaceState(null, '', window.location.pathname)`, so the token does not stay in the address bar or history.
  - Until the hash has been read, render a `Skeleton` block with `aria-busy`. This avoids a hydration mismatch.
  - If there is no token, or it fails `/^[A-Za-z0-9_-]{43}$/`, show the invalid state: `Alert variant="destructive"` "This reset link is invalid or has expired." plus a link "Request a new link" to `/forgot-password` and a link "Back to sign in".
  - Header:
    - eyebrow "Account recovery";
    - `h1` "Set a new password";
    - body "Choose a new password for your Vista CRM account. You'll be signed out everywhere else."
  - Fields:
    - "New password": `PasswordInput`, `autoComplete="new-password"`, followed by `PasswordRequirementList`;
    - "Confirm new password": `PasswordInput`, `autoComplete="new-password"`, checked client-side and never sent.
  - zod uses `newPasswordSchema` from `lib/password-policy.ts`, so the messages match the server verbatim. The confirm mismatch message is "Passwords do not match", the same text `ChangePasswordForm` uses (`frontend-ui` checks it).
  - Submit: "Reset password", showing "Resetting..." and disabled while pending or during a 429 countdown.
  - On success: `toast.success("Password reset. Sign in with your new password.")`, then `router.replace("/login")`. The root `Toaster` persists across navigation.
  - Errors:
    - `400` with `fieldErrors.newPassword` goes under the new-password field;
    - `400` whose message is `INVALID_RESET_LINK` (any `fieldErrors.token`, or a 400 with no `fieldErrors`) switches to the invalid state above;
    - `429` shows the Alert and countdown;
    - anything else shows "Something went wrong. Try again."

### shadcn primitives

None to install. `button`, `input`, `field`, `label`, `alert`, `skeleton` and `sonner` are already installed. Never edit `components/ui/*`.

### States

| Surface | Loading | Empty | Error |
| --- | --- | --- | --- |
| Forgot password | button disabled with "Sending link..." | n/a | field error inline; 429 or unexpected error in the Alert (live region) |
| Forgot password, sent | n/a | n/a | "Send another link" 429 in the Alert |
| Reset password | Skeleton while reading the hash; button disabled with "Resetting..." | missing token → invalid state | invalid or expired token → invalid state; policy errors inline; 429 or unexpected error in the Alert |

### PermissionGate

Not used. The pages are public, and `PermissionGate` arrives in 03.

---

## 7. Tests

### Guard tests per built-in role and scope

- Not applicable: both routes are `@Public()`, and no permission or owner scope is involved.
- Assert:
  - both routes answer without any auth cookie or bearer;
  - a request carrying a valid access cookie of each of the five built-in roles gets the same response as an anonymous request. The forgot response must never depend on who is calling.

### Unit tests (`npm test`, no DB)

1. `passwordResetEmail`:
   - the subject contains "Vista CRM";
   - text and HTML both contain the URL and "30 minutes";
   - a `name` with `<script>` and `&` is escaped in the HTML;
   - the HTML has no `<img` or `http` URL other than the reset URL.
2. `readSmtpConfig` / `validateEnv`:
   - all unset in dev → `null`;
   - all unset with `NODE_ENV=production` → throws, naming `SMTP_HOST`;
   - only `SMTP_HOST` set → throws "must be set together";
   - `SMTP_PORT=0`, `70000` or `abc` → throws;
   - `SMTP_USER` without `SMTP_PASS` → throws;
   - port 465 → `secure: true`; ports 587 and 25 → `secure: false`;
   - the `SMTP_PASS` value never appears in any error message.
3. `MailService`, with `nodemailer.createTransport` mocked through `jest.mock`:
   - the transport options include the timeouts, `secure` from the port, and `requireTLS` only in production on non-465 ports;
   - `send` with `smtp: null` throws `MailNotConfiguredError`;
   - transport errors are rethrown and the log line holds no message body.
4. Reset URL builder: `CLIENT_URL` with a trailing slash still gives exactly one slash, and the token is in the fragment, not in the query.
5. `ResetPasswordDto`:
   - a 42- or 44-character token, or one with `+` or `/`, fails with the `INVALID_RESET_LINK` message;
   - a weak `newPassword` gives one message per rule.

### API e2e (`server/test/password-reset.e2e-spec.ts`, under `npm run test:db`, rolled-back tx)

Setup:
- `createTestApp(tx, options?)` gains `.overrideProvider(MailService).useValue(fakeMail)`, **by default for every DB e2e suite**, so the auth tests never reach a real SMTP server.
- `fakeMail` records messages. Its configured state is toggled per test, and it can be made to reject or hang.
- Tests call `app.get(PasswordResetService).whenIdle()` before asserting on mail or DB.
- `jest-db.json` `testRegex` includes the suite; `jest-e2e.json` excludes it.
- Dev DB `counts()` must be identical before and after the run.

Flow and invariant tests:
1. **Known active email** → 200, `data: null`.
   - Exactly one token row exists: a 64-hex hash, `expiresAt` = created + 30 min (±5 s), `usedAt` and `revokedAt` null.
   - One message went to the user's email, with the subject "Reset your Vista CRM password".
   - The link matches `^<CLIENT_URL>/reset-password#token=[A-Za-z0-9_-]{43}$`, and the SHA-256 of that token equals the stored hash.
   - The raw token appears neither in the response nor in the DB.
2. **Unknown email** → a status and body byte-identical to case 1. No row is created and no mail is sent.
3. **Inactive user** → identical response. No row, no mail (Q7).
4. **Response does not wait for SMTP**: with `fakeMail.send` hanging (a never-settling deferred), the request still returns 200 in under 2 s. Release the deferred before `whenIdle()` (Q5, Q8).
5. **SMTP failure**: `fakeMail.send` rejects → still 200; the error is logged with `[auth:forgotPassword]`; the token row exists.
6. **SMTP unconfigured (dev)**: `fakeMail.isConfigured()` returns false → 200; no send; `Logger.warn` (spied) received a line containing the reset URL.
7. **Cooldown (Q4)**: two requests within 60 s → one row and one mail. With the first row's `createdAt` moved back 61 s, the second request creates a new row and sets the first row's `revokedAt` (Q2).
8. **Reset success**:
   - setup: the user has two active refresh sessions (log in twice) and one other outstanding reset token;
   - result: 200, `data: null`, and no `Set-Cookie`;
   - the token has `usedAt` set; the other token has `revokedAt` set; every refresh session has `revokedAt` set;
   - an old access token on `/auth/me` → 401, and an old refresh cookie on `/auth/refresh` → 401;
   - login with the old password → 401 and with the new password → 200.
9. **Reuse**: the same token again → 400 `INVALID_RESET_LINK`, and the password is unchanged from case 8.
10. **Expired**: `expiresAt` moved into the past → 400, password unchanged, `usedAt` still null.
11. **Revoked, unknown and malformed tokens**: each → 400. All four bodies have the same `error` text.
12. **Inactive user with a valid token** → 400 `INVALID_RESET_LINK`.
13. **Policy failure**: `'abcdefgh'` → 400 with `fieldErrors.newPassword` listing uppercase, digit and symbol. The token is still unused, and a compliant retry with it succeeds.
14. **Same as current (Q13)** → 400 with `fieldErrors.newPassword` "New password must be different from the current password". The token is still unused.
15. **Rate limits**:
    - 3 forgot requests for `a@x.test` → 200; the 4th → 429 with the envelope and `Retry-After`;
    - `b@x.test` from the same IP → 200;
    - 10 requests across different emails → the 11th → 429;
    - 10 resets → the 11th → 429;
    - **cross-talk**: after hitting the forgot limits, `POST /auth/login` (wrong password) still returns 401, not 429; `/auth/me` and `/auth/logout` are never 429; and 6 forgot requests never affect `passwordChange`.
16. **Concurrency**: two resets with the same token → exactly one 200 and one 400 (or, if the single tx connection serializes them, assert the conditional-update path, as in 02 test 13), and exactly one password hash change.
17. **Password change revokes reset tokens (Q3)**: request a reset, then `PATCH /auth/password` succeeds, then the reset with that token → 400.
18. **Validation**: an extra body field on either route → 400; an invalid email → 400 `fieldErrors.email`.
19. **Response hygiene**: no response body from forgot or reset contains `tokenHash`, `passwordHash` or the raw token.

### Schema-constraint tests (`schema-constraints.e2e-spec.ts`)

- `PasswordResetToken_token_hash_format_check` rejects `'abc'`.
- `PasswordResetToken_expires_after_created_check` rejects `expiresAt <= createdAt`.
- `PasswordResetToken_used_or_revoked_check` rejects a row with both set.

### Invariant checks

- `auth.controller.ts` imports no Prisma.
- Only `server/src/mail/` imports `nodemailer` (grep).
- No `any` in new code.
- The raw token is logged only in the dev-fallback branch (grep for the `Logger.warn` line, and confirm it is guarded by `!mail.isConfigured()`).

### Client

There is no test runner. Typecheck, lint, `next build` (which must list `/forgot-password` and `/reset-password`) and the manual test cover the client.

### Manual test (developer), from build-plan 02a

1. **Dev fallback.** Temporarily comment out the `SMTP_*` lines in `server/.env`, keeping `NODE_ENV` not `production`.
   - Start both apps. On `/login`, click "Forgot password?" and submit the seeded admin email.
   - The confirmation shows, and the server console prints the reset link.
   - Submit an unknown email: the same confirmation shows and nothing is printed.
2. **Real SMTP.** Restore the `SMTP_*` lines and restart.
   - Request a reset for an inbox you can read. The email "Reset your Vista CRM password" arrives with a working link.
3. **Sessions are revoked.** Sign in as that user in a second browser.
   - Open the link and try `password`: the requirement list and server messages match `/profile`.
   - Set a compliant password. You are redirected to `/login` with the toast.
   - The second browser is sent to `/login` on its next navigation or reload.
4. **Old and new passwords.** The old password fails and the new one works.
5. **Single use.** Open the same link again → "This reset link is invalid or has expired."
6. **Superseded link.** Request two links (more than 60 s apart). The first link is now invalid and the second works.
7. **Expiry.** In Prisma Studio, move a fresh token's `expiresAt` into the past (or wait 30 minutes) → the link is invalid.
8. **Rate limit.** Four requests for the same email within 15 minutes → "Too many attempts…" on the fourth.

---

## 8. Work split

The developer answers section 9 first, and the orchestrator applies any changed answers to sections 3 to 6. Agents never read `.env` files.

1. **`db-schema`** (first; the backend code needs the generated client): the `add_password_reset_token` migration with the raw SQL, then `prisma generate` and the empty-diff check. No seed change.
2. **In parallel, after step 1** (sections 3 to 6 are complete):
   - **`backend-api`:**
     - `common/constants.ts`;
     - `common/config/env.ts` (`readSmtpConfig`, `Env.smtp`);
     - the `mail/` module;
     - `auth/password-reset.service.ts`, the DTOs, the controller routes, the throttlers and the `@SkipThrottle` updates on **every** existing auth route;
     - the `AuthService.changePassword` revocation;
     - `AuthModule` imports `MailModule`.
     - Before writing, read the installed nodemailer 10 typings and the `@nestjs/throttler` 6 typings.
   - **`frontend-ui`:**
     - `AuthPageShell` (refactor login), `PasswordRequirementList` (refactor `ChangePasswordForm`);
     - `ForgotPasswordForm`, `ResetPasswordForm` and the two routes;
     - the `LoginForm` slot;
     - the `authApi` endpoints, `AUTH_PATHS`, `NO_REAUTH_PATHS` and types.
     - Read the Next 16 docs first.
3. **`test-writer`**, after step 2:
   - `helpers/app.ts` (default `MailService` fake and an options argument), `helpers/db.ts` (`emptyAll`, `counts`);
   - the unit specs, `password-reset.e2e-spec.ts`, the schema-constraint additions, and the `jest-db.json` / `jest-e2e.json` updates;
   - then re-run the whole `npm run test:db`, because the existing auth suites now also run with the fake mail and the new `@SkipThrottle` lists.
4. **`invariant-reviewer`**, then **`docs-keeper`**. `docs-keeper` edits only its own files:
   - `build-plan.md`: mark 02a.
   - `progress-tracker.md`: record the answers to Q1–Q18 and the verification. Add open decisions:
     - "move SMTP config to the `MAIL` Setting" (Q9);
     - "cleanup job for expired reset tokens and refresh sessions".
   - `ui-registry.md`: register `AuthPageShell` (it replaces the "Split auth page layout" entry, or updates it to point at the component), `PasswordRequirementList`, `ForgotPasswordForm` and `ResetPasswordForm`. Update the `LoginForm` note: the slot is now filled.

**Doc edits outside docs-keeper's files (for the orchestrator to make or delegate):**
- `context/code-standards.md` → Environment Variables table, add:
  - `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | `server`: mail transport. Set together; required in production. Port 465 uses implicit TLS, other ports use STARTTLS.
  - `SMTP_USER` / `SMTP_PASS` | `server`: SMTP auth, optional, set together.
  - Change the `CLIENT_URL` row to "`server`: CORS, cookies and links in emails".
- `context/code-standards.md` → Constants: no change needed; the new values live in `constants.ts`.
- `context/architecture.md`:
  - Auth section, add: "Forgot password emails a single-use reset link (SHA-256-hashed token, 30-minute expiry). A successful reset revokes every refresh session and outstanding reset token; the response never reveals whether the email exists."
  - In the repo tree, `auth/` line: add "forgot/reset password".
- `context/db-schema.md`:
  - add `PasswordResetToken` to the company-scoped model list;
  - in "Authentication and roles", add: "`PasswordResetToken` stores only a SHA-256 token hash, expiry, `usedAt` and `revokedAt`; at most one is usable per user at a time."
- `context/library-docs.md` → nodemailer: add "v1 transport comes from `SMTP_*` env vars (developer decision, 2026-12-14); the `MAIL` Setting with encrypted credentials replaces it later. Port 465 → `secure: true`; otherwise STARTTLS, with `requireTLS` in production. Connection, greeting and socket timeouts are set from constants." (Q9, Q10)
- `CLAUDE.md` Known conflicts, add a row: "library-docs says the nodemailer transport comes from the company `MAIL` Setting → use `SMTP_*` env vars until the Settings feature moves it (developer decision)". Add it only if the developer confirms Q9.

---

## 9. Open questions

**Resolved 2026-12-14:** the developer accepted every recommended answer (Q1–Q21) and confirmed Q9: use the `SMTP_*` env vars now; the `MAIL` Setting replaces them later. Doc edits in section 8 are applied.

Each question has a recommended answer, and sections 3 to 7 already follow it.

1. **Token storage.**
   - Option (a), recommended: a dedicated `PasswordResetToken` table storing a SHA-256 hash of 32 random bytes (the same method as `RefreshSession`). This gives single use, revocation and auditability.
   - Option (b): a signed JWT with a password-hash fingerprint and no table. Single use and revocation are weaker.
2. **Does a new request invalidate older unused links?** Recommended yes: only the newest link works. Every other outstanding token gets `revokedAt` when a new one is issued and when a reset succeeds.
3. **Does a password change on `/profile` also revoke outstanding reset links?** Recommended yes: a small addition to `AuthService.changePassword`'s existing transaction.
4. **Per-user email cooldown?**
   - Recommended: 60 s (`PASSWORD_RESET_EMAIL_COOLDOWN_SECONDS`). A repeat inside the window silently sends nothing but returns the same 200.
   - This stops mail-bombing one inbox from many IPs, which the per-IP throttles do not stop.
   - Alternative: no cooldown, relying on the throttles only.
5. **Response timing equalization.**
   - Recommended: return before any DB write or SMTP work. The lookup, token write and send all run detached, tracked by `whenIdle()` for tests, so known and unknown emails take the same time.
   - Alternatives: (b) await everything and pad to a fixed minimum such as 1.5 s; (c) await everything, which leaks timing.
6. **Does a successful reset sign the user in?** Recommended no. Redirect to `/login` with a toast. Every session is revoked and the user signs in fresh, which also proves the new password works. Alternative: issue a session and cookies on success.
7. **Inactive users.** Recommended: same 200 response, no email, no token, and the reset endpoint also rejects a token whose user became inactive. Alternative: email them "your account is disabled, contact an admin". That is friendlier but leaks account state to whoever controls the inbox.
8. **Sync send vs queue.** Recommended: in-process detached send now, with try/catch and logging and no retry. Move it to BullMQ when feature 17 builds `EmailChannel`. Accepted risk: a server restart in the ~seconds between response and send loses that email, and the user simply requests again.
9. **SMTP config source.**
   - `library-docs.md` says "Transport from company `MAIL` setting (SMTP credentials stored encrypted…)". The developer has chosen env vars for this feature.
   - Recommended: env vars now (this plan), with the `MAIL` Setting later. Add the `CLAUDE.md` Known-conflicts row and the library-docs note listed in section 8.
   - Please confirm. This is a doc contradiction and is not silently resolved.
10. **TLS from port.**
    - Recommended: derive `secure` from the port (465 → implicit TLS; anything else → STARTTLS, with `requireTLS: true` in production), and add no `SMTP_SECURE` variable.
    - Alternative: an explicit optional `SMTP_SECURE=true|false` override. That would be a new env var for code-standards.
11. **Production without SMTP.** Recommended: the server refuses to start in production when `SMTP_HOST`, `SMTP_PORT` or `SMTP_FROM` is missing, and a partial SMTP config fails in every environment. Alternative: start anyway, and forgot-password silently sends nothing in production. That is easy to miss.
12. **A token pre-check endpoint** (`GET /auth/reset-password/validate`) so an expired link shows the error before the user types a password? Recommended no. The error shows on submit, and the policy errors do not consume the token. That means one fewer public endpoint.
13. **"Must differ from current" on reset?** Recommended yes, for consistency with D6 ("The new password must differ from the current one"). It is checked after the token is validated, without consuming it. Alternative: skip it on reset, since the user claims not to know the current password.
14. **Store the request IP or user-agent on the token?** Recommended no (data minimisation). `AuditLog` in 08 can record request metadata if needed.
15. **Email format.**
    - Recommended: multipart text plus minimal inline HTML (one link, no images, no external CSS, no tracking), from `SMTP_FROM`, subject "Reset your Vista CRM password", signed "Vista CRM".
    - Alternative: text only.
    - Also confirm the brand string. "Final product name" is still an open decision in `progress-tracker.md`; this plan uses `BRAND_NAME = 'Vista CRM'` as a single constant.
16. **Link format and token placement.**
    - Recommended: `${CLIENT_URL}/reset-password#token=<43 chars>`. A fragment is never sent to any server, so the token stays out of the Next host's access logs and Referer headers. The page strips it from the address bar after reading it.
    - Alternative: `?token=` in the query, which is simpler but logged by proxies.
17. **Which base URL for the link?** Recommended: the existing `CLIENT_URL` (already validated, trailing slash trimmed). Alternative: a separate `APP_PUBLIC_URL` var, for the case where the CORS origin and the public app URL could differ (they do not under D17).
18. **Prefill the email on `/forgot-password` from the login form?** Recommended no. Passing it in the URL puts an email address in browser history and logs, and the user simply retypes it.
19. **Reset routes and copy.** Recommended:
    - routes `/forgot-password` and `/reset-password` inside the `(auth)` group, sharing an extracted `AuthPageShell`;
    - confirmation copy "If an account exists for that email, we've sent a link to reset your password. The link expires in 30 minutes.";
    - invalid-link copy "This reset link is invalid or has expired."
    - Confirm, or give preferred wording.
20. **Rate-limit values.** Recommended starting values: forgot 3 per 15 min per IP+email and 10 per 15 min per IP; reset 10 per 15 min per IP. As in 02, they live in constants and can be tuned without a contract change.
21. **Tests with a mail transport mock.**
    - Recommended: override `MailService` with a recording fake **by default for every DB e2e suite** (in `createTestApp`), and unit-test `MailService` with `jest.mock('nodemailer')`. No real SMTP is used in any automated test, and no new dependency is needed.
    - Alternative: nodemailer's built-in `jsonTransport` / `streamTransport` in tests. That exercises the real `MailService` but still needs no network.
