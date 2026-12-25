# Library Notes

Short, verified notes on installed libraries. Add a section after reading the installed version's docs; do not rely on training data for API surface.

## NestJS
- Read the installed major version's docs before using a decorator, lifecycle hook or module option.
- Global pipes: `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Global `ResponseInterceptor` and `HttpExceptionFilter` produce the `{ success, data | error }` envelope.

## Prisma
- Verify the installed major version's client/adapter setup (`@prisma/adapter-pg`, `pg`, `prisma.config`) before writing `PrismaService`.
- Use `$transaction` for conversion, stage moves, reassignment and import batches.
- Prisma 7 field references work on DATE columns, comparing one column with another in a `where` without raw SQL: `completedOn: { lte: prisma.serviceCycle.fields.dueDate }`, typed `Prisma.FieldRef<'ServiceCycle', 'DateTime'>` (verified on the dev DB, 2026-12-24, feature 26 Part B).
- Partial unique indexes (e.g. unique normalized email where not null) need raw SQL in the migration; verify with an empty `migrate diff` afterwards.

## Auth: Passport JWT + bcrypt
- bcrypt cost factor in constants (start at 12); compare with `bcrypt.compare`, never string equality.
- Passport strategy reads the access cookie first, then the bearer header.
- Refresh token: random 256-bit value, only its SHA-256 hash is stored; rotate on every refresh and revoke the old session.

## BullMQ and ioredis
- Installed but unused (feature 17): reminders run on a database-polled timer (`ReminderDispatcherService`, like `FileCleanupService`), with no Redis. These notes apply if imports or more servers bring BullMQ in later.
- One queue per concern (`imports`, later others). Processors are idempotent.
- Repeatable jobs are registered on module init; use stable job ids so restarts do not duplicate schedules.
- `ioredis` connections for BullMQ need `maxRetriesPerRequest: null`.

## Scheduled jobs without a queue (feature 17)
- `setTimeout` for the first run, then `setInterval`, both `unref()`'d; the running promise is kept so only one run happens at a time; `onModuleDestroy` clears the timers and waits briefly for a run in progress, and `main.ts` calls `app.enableShutdownHooks()` so this happens on shutdown. Not started under tests (`isTestRun()`).
- Claim rows in one short transaction with `SELECT … FOR UPDATE SKIP LOCKED` and a lease (`nextAttemptAt`), then do the slow work (email) outside it; write the result back guarded by the attempt number taken.
- Per-subject serialisation uses `pg_advisory_xact_lock(hashtext(...))` inside the transaction.

## csv-parse and google-libphonenumber
- Parse as a stream with a row cap (`IMPORT_MAX_ROWS`); trim headers; map known header aliases to fields.
- Phones are validated with `google-libphonenumber` (`isValidNumber`, default region AE until Settings provides one) and stored as E.164. The server decides; the client (`PhoneInput`, `react-phone-input-2`) checks the same way and loads the library lazily because it is large.

## Next.js
- Read the installed version's docs before using routing, caching or metadata APIs.
- Keep layouts as Server Components; auth gate in a client provider that rehydrates through `/auth/me`.

## Redux Toolkit and RTK Query
- Kanban moves use `onQueryStarted` with `updateQueryData` for the optimistic update and `patchResult.undo()` on failure.
- Use `providesTags` with ids (`{ type: 'Deal', id }` plus `LIST`) so single-record edits do not refetch whole lists.

## shadcn and Tailwind CSS v4
- Add components only through the shadcn CLI with the project preset; never copy-edit primitives.
- Tailwind v4 uses CSS-first config in `globals.css`; define `status-*` tokens there.

## @dnd-kit
- Pair with a keyboard-accessible stage change control; configure `KeyboardSensor` and `PointerSensor` with an activation distance so clicks still open the card.

## Recharts
- Colors from `var(--chart-n)` only. Wrap in a responsive container with a fixed-height parent.

## Socket.IO
- Same `CLIENT_URL` origin allowlist as HTTP CORS; authenticate with the access cookie first, then handshake `auth.token` (same order as HTTP); `Origin` must equal `CLIENT_URL`; sessions re-checked every 15 s and before every emit, socket closed at token expiry; client retries with capped backoff (feature 28c).
- Behind Nginx Proxy Manager the API host needs Websockets Support on; the 25 s ping keeps idle sockets open.

## web-push (browser push, feature 28c)
- `web-push` 4.x is ESM-only (`"type": "module"`); the CommonJS server loads it through Node 24 `require(esm)`, so Node 24 or later is required. `@types/web-push` is 3.6.x (types written for v3; the API used here is unchanged).
- Imported only by `notifications/push/push.service.ts`. Endpoints are allowed only on known push-service hosts, checked when a device is saved and again before each send.

## puppeteer (headless Chromium PDF, feature 19a)
- Replaced pdfkit (developer decision, 2026-12-19). `server/src/document-html/` builds the HTML: everything escaped, strict CSP, no scripts, links or remote URLs, images and fonts as data URIs. `server/src/pdf/chromium-pool.ts` prints it. The same HTML is stored at send for the 19b customer page. Proformas (20) reuse it and add the "PROFORMA - NOT A TAX INVOICE" label.
- One shared browser, loaded through `createRequire`. JavaScript is off and every non-`data:` request is aborted. 2 renders at once, a queue of 20 with a 20 s wait (`PdfBusyError` → 503), a 30 s render timeout, a fresh context per render closed in `finally`, recycle after 200 renders, idle close, recovery on `disconnected`. Never render inside a DB transaction.
- Print layout (verified with Chromium 160, 2026-12-20): a `position: fixed` element is placed against the page box including the margin, so the footer uses `bottom: 9mm`. Content cannot paint into the page margin. `counter(page)` and `counter(pages)` work in `@page` margin boxes. The cover uses `@page :first { margin: 0 }`.
- Env: `PUPPETEER_CACHE_DIR`, `PUPPETEER_EXECUTABLE_PATH`, and `PDF_CHROMIUM_NO_SANDBOX=true` only inside containers. Chromium (~150 MB) downloads in puppeteer's postinstall. Linux needs the usual Chromium shared libraries.
- Fonts: Noto Sans Regular and Bold in `server/assets/fonts/` with `OFL.txt`. Arabic shaping is not promised.
- Debug: open a PDF in Chrome's viewer with `#page=N&view=Fit&toolbar=0` to look at one page.
- Profile pictures (plan 28d, verified on Chromium 160.0.8195.19 with puppeteer 26.3.0, 2026-12-25, by `server/src/pdf/square-image.int-spec.ts`): `PdfService.squareImage` draws the centre square of an `<img>` onto a 256 x 256 canvas. A JPEG with EXIF Orientation 6 comes out upright (Chromium applies the tag when it draws and reports post-rotation `naturalWidth`/`naturalHeight`). `canvas.toDataURL('image/webp', 0.86)` returns real WebP (about 800 bytes for a flat sample); the PNG fallback is coded but was not needed. The output has no `Exif` bytes, because only pixels are read back. `img.decode()` rejects for bytes it cannot decode, which becomes null (a 400 for the person). Run: `node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-pdf.json square-image`.

## stripe (hosted Checkout, feature 19b)
- 23.4.0, checked 2026-12-21 in the installed types and Stripe's docs. `require('stripe')` gives the constructor in this CommonJS build; the SDK pins API version `2026-12-16.endive`, so none is passed. Imported only by `online-payments/stripe.gateway.ts`.
- Checkout Session: `status` is `open`, `complete` or `expired`; `payment_status` is `paid`, `unpaid` or `no_payment_required`. Only `paid` counts as money. `url` exists only while open. `expires_at` is 30 minutes to 24 hours ahead. Only an `open` session can be expired; otherwise Stripe answers an error, so retrieve it.
- `adaptive_pricing: { enabled: false }` on every session: the client pays the exact quoted currency.
- Idempotency keys last at least 24 hours and replay the first answer, 500s included. A parallel request on the same key is HTTP 409 (`idempotency_key_in_use`), which the SDK throws as `StripeAPIError`; `StripeIdempotencyError` means same key, different parameters.
- Webhook: `NestFactory.create(AppModule, { rawBody: true })`, then `webhooks.constructEvent(rawBody, header, secret)`; tolerance 5 minutes. Events can repeat, arrive out of order and belong to another site on the same account: match by our row id and session id, ignore the rest with 200.
- Smallest charge: AED 2.00, USD 0.50, but it depends on the settlement currency, so our USD minimum is 1.00. AED has two decimals.
- Restricted keys: write includes read; Checkout Sessions write is enough.
- Local test: `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed --forward-to localhost:4000/webhooks/stripe` prints the webhook secret (CLI 1.57 refuses to forward without `--events`).

## nodemailer
- Target: transport from company `MAIL` setting (SMTP credentials stored encrypted, never returned by ordinary reads). Wrap sends with timeouts and record failures on the reminder/send record.
- v1 (developer decision, 2026-12-14): transport comes from `SMTP_*` env vars until the Settings feature moves it to the `MAIL` Setting. Port 465 → `secure: true`; otherwise STARTTLS, with `requireTLS` in production. Connection, greeting and socket timeouts are set from constants. Reminder emails go through `MailService.send` with `mail/templates/reminder.template.ts` (plain text and escaped HTML); with SMTP not configured they are skipped as `MAIL_OFF`, and a send failure is stored in `ReminderEvent.lastError` via `describeMailError` (no addresses).

## @nestjs/event-emitter
- Installed, not used yet. Feature 17 chose a change feed over events, because an event emitted inside another module's transaction can plan from rolled-back data or be lost in a crash.
- Use async listeners with try/catch; a failing listener must not fail the emitting request. Event names are constants in `common/events.ts`.

## Tally (manual in v1)
- No API integration. `ManualTallyProvider` accepts an uploaded PDF plus entered invoice number/date/amounts. A future provider implements the same `AccountingProvider` interface.

## shadcn sidebar (base-maia, Base UI)
- Verified 2026-12-14 from the generated `client/src/components/ui/sidebar.tsx`. State cookie `sidebar_state` (`true`/`false`, `path=/`, max-age 7 days), written from client JS; the protected layout reads it with `cookies()` inside Suspense and passes `defaultOpen` so a collapsed sidebar does not flash open.
- Toggle shortcut `Ctrl/Cmd + B`. Mobile below 768px (`use-mobile.ts`, rewritten with `useSyncExternalStore` to satisfy lint; same breakpoint). Widths: 16rem expanded, 18rem mobile sheet, 3rem icon rail. App uses `collapsible="icon"` + `SidebarRail`.
- Base UI primitives have no `asChild`: use `render={<Link />}` on `SidebarMenuButton`, `DropdownMenuTrigger`, `DropdownMenuItem`.
- No built-in `TooltipProvider` (AppShell wraps one). `SidebarInset` renders a `<main>`; the app does not use it, to keep a single `main#main` landmark.

## next-themes
- `ThemeProvider` in the root layout: `attribute="class"`, `defaultTheme="system"`, `enableSystem`, `disableTransitionOnChange`; `<html suppressHydrationWarning>`.

## exceljs (export, feature 27 Part B)
- `exceljs ^4.4.0` in `server/` only. Files are written with `ExcelJS.stream.xlsx.WorkbookWriter` (`useStyles: true`, `useSharedStrings: false`) into a `PassThrough`; its chunks are collected into one `Buffer`, so the whole file exists before any response header goes out (a 400, 500 or audit failure can still answer as JSON). `commit()` each row as it is written.
- Dropdown validation on enum columns points at a range on a `veryHidden` "Lists" sheet. Inline lists (`"a,b,c"`) break on commas and stop at 255 characters.
- exceljs turns a `Date` into an Excel serial by its UTC fields: move instants to company wall-clock time first (`companyWallClock` in `common/company-time.ts`), and build DATE values with `Date.UTC(y, m - 1, d)`.
- In tests, read a file back with `await new ExcelJS.Workbook().xlsx.load(buffer)`.

## Meta Graph API (lead ads, feature 28 Part A)

- Version pinned in `server/src/common/constants.ts` `META_GRAPH_VERSION = 'v26.0'` (newest in Meta's changelog on 2026-12-24; v26.0 announced 2026-07-29). v26 notes: some New Pages Experience fields return a version error on v26+; re-check the fields we read (`/me/accounts`, `/{page}/leadgen_forms`, `/{leadgen-id}`) during the first real connect. Graph v21 is removed on 2027-01-21, so never pin below v22.
- Called with `fetch` only (no SDK), `Authorization: Bearer <token>` plus `appsecret_proof` (HMAC-SHA256 of the token with the app secret). Exceptions where Meta needs the token in the query: `oauth/access_token` (code exchange, long-lived exchange) and `debug_token` (`input_token`). URLs with tokens are never logged.
- Webhook: `GET /webhooks/meta` answers `hub.challenge` when `hub.verify_token` matches; `POST` is signed with `X-Hub-Signature-256: sha256=<hex HMAC of the raw body with the app secret>`. Leadgen change ids (`leadgen_id`, `page_id`, `form_id`, `ad_id`, `adgroup_id`) are digit strings; `created_time` is Unix seconds.
- Deauthorize and data-deletion callbacks send `signed_request` = `<base64url sig>.<base64url JSON>`, algorithm `HMAC-SHA256`; the data-deletion answer is JSON `{ url, confirmation_code }`.
- Not yet verified with a real account: the leads-access error subcode (`LEADS_ACCESS_SUBCODES` is empty, so a Leads access refusal currently shows the "missing permissions" message). Fill it in from the first real refusal before going Live.
