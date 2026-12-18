# Library Notes

Short, verified notes on installed libraries. Add a section after reading the installed version's docs; do not rely on training data for API surface.

## NestJS
- Read the installed major version's docs before using a decorator, lifecycle hook or module option.
- Global pipes: `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Global `ResponseInterceptor` and `HttpExceptionFilter` produce the `{ success, data | error }` envelope.

## Prisma
- Verify the installed major version's client/adapter setup (`@prisma/adapter-pg`, `pg`, `prisma.config`) before writing `PrismaService`.
- Use `$transaction` for conversion, stage moves, reassignment and import batches.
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
- Same `CLIENT_URL` origin allowlist as HTTP CORS; authenticate with the access token, fall back to the access cookie; client retries with capped backoff.

## pdfkit
- Server-side only; build a shared renderer for quotation and proforma (header, company profile/TRN, line items, VAT, totals, terms, bank details). Embed fonts needed for the chosen language; render the "PROFORMA - NOT A TAX INVOICE" label on proformas.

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
