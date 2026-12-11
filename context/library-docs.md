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
- One queue per concern (`imports`, `reminders`). Processors are idempotent.
- Repeatable reminder job registered on module init; use stable job ids so restarts do not duplicate schedules.
- `ioredis` connections for BullMQ need `maxRetriesPerRequest: null`.

## csv-parse and libphonenumber-js
- Parse as a stream with a row cap (`IMPORT_MAX_ROWS`); trim headers; map known header aliases to fields.
- Normalize phone with an explicit default country from Settings; keep the raw value for display.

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
- Transport from company `MAIL` setting (SMTP credentials stored encrypted, never returned by ordinary reads). Wrap sends with timeouts and record failures on the reminder/send record.

## @nestjs/event-emitter
- Use async listeners with try/catch; a failing listener must not fail the emitting request. Event names are constants in `common/events.ts`.

## Tally (manual in v1)
- No API integration. `ManualTallyProvider` accepts an uploaded PDF plus entered invoice number/date/amounts. A future provider implements the same `AccountingProvider` interface.
