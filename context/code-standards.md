# Code Standards

Implementation rules for the entire project. The AI agent follows these in every session without exception.

---

## Engineering Mindset

- **Think before implementing** — understand what is built and why before writing code
- **Read context files first** — verify against `architecture.md` and `project-overview.md`
- **Scope is sacred** — build only what the current feature requires
- **Every feature must be testable** — if it cannot be verified right after implementation, it is incomplete
- **Clean over clever** — readable code a junior can follow
- **One thing at a time** — finish one feature (backend module + frontend slice + UI) before the next
- **Failures are expected** — wrap external calls (storage, queue, email) in try/catch, log, never crash a whole request
- **Customer data is sensitive** — never loosen a scope filter or guard to make a feature easier to build

---

## TypeScript (both apps)

- Strict mode on; never `any` — use `unknown` and narrow
- No type assertions unless unavoidable, and comment why
- Explicit parameter and return types on all functions
- `type` for shapes and unions; `interface` only for extendable component props or class contracts
- No floating promises; `const` by default

---

## NestJS Conventions

- One module per domain concern (`leads`, `contacts`, `accounts`, `deals`, `pipelines`, `activities`, `follow-ups`, `follow-up-plan`, `attachments`, `imports`, `search`, `reminders`, `notifications`, `audit`, `ownership`, `reports`, `dashboard`, `auth`, `users`, `roles`, `tags`, `lead-sources`)
- Controllers: routing and DTO validation only
- Services: all business logic, scope rules, orchestration
- DTOs use `class-validator`; every request body validated
- Dependency injection throughout; never `new` a service or `PrismaClient`
- `JwtAuthGuard` global (`@Public()` to opt out); `PermissionGuard` + `@RequirePermission(module, action)` on every module route; `@AuthenticatedOnly()` for routes any signed-in user may call; `@SuperAdminOnly()` for Super-Admin-only routes such as roles (deny by default otherwise)
- Read the installed NestJS and Prisma docs before using an API you are unsure of

```typescript
@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @RequirePermission(PermissionModule.LEADS, 'view')
  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: ListLeadsDto) {
    return this.leadsService.findAll(user, query);
  }
}

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(user: AuthUser, query: ListLeadsDto) {
    try {
      return await this.prisma.lead.findMany({
        where: { companyId: user.companyId, archivedAt: null, ...ownerScope(user, PermissionModule.LEADS) },
        take: query.limit,
      });
    } catch (error) {
      console.error('[leads.service:findAll]', error);
      throw new InternalServerErrorException('Failed to fetch leads');
    }
  }
}
```

`ownerScope(user, module)` (in `common/`) is the single place that turns Own / Team / Company scope into a Prisma `where` fragment. Never re-implement it inline.

---

## API Response Shape

Global `ResponseInterceptor` and `HttpExceptionFilter` produce one envelope:

```typescript
{ "success": true, "data": T }
{ "success": false, "error": "Human readable message" }
```

- Never return raw Prisma results without the envelope
- Never expose raw Prisma/Postgres error text; log detail with a `[module:method]` prefix
- Unexpected failures → 500 generic message; validation → 400 with field-level message

Timelines are the one exception: `{ items, nextCursor }` (see `common/timeline-page.ts`). All other list endpoints return `{ items, total, page, limit }` inside `data` and accept `page`, `limit`, `search`, `sort`, plus module filters. Filters are plural, comma-separated lists (`ownerIds=a,b`, at most 50 values): OR inside one filter, AND between filters, and always ANDed with the scope filter.

---

## Prisma

- Schema changes only via a migration. In practice (features 08 to 17) every migration is hand-written SQL applied with `prisma migrate deploy`, because most need checks, triggers or partial indexes; `prisma migrate dev` only where none are involved. Never `migrate reset` or `db push`
- Audit actions are `<entity>.<verb>` and must match the `AuditLog` CHECK `^[a-z]+\.[a-z_]+$`: no underscore before the dot (`reminderrule.created`, not `reminder_rule.created`); new actions also go in `AUDIT_FIELD_ALLOW_LIST`
- Every owned model has indexed `companyId` and `ownerId`
- Use `select`/`include` deliberately; no over-fetching
- Descriptive migration names
- Use `$transaction` for multi-write flows (conversion, stage move, reassignment, import batches)
- Money is `Decimal`; never `Float`

---

## Next.js Conventions

- App Router only
- Route protection in layouts via session; a hidden nav item is not a security boundary
- Client Components only where interactivity requires it; page shells stay Server Components where practical
- No `"use client"` on layouts unless required
- Read the installed Next.js version's docs before using a Next-specific API

---

## Redux Toolkit + RTK Query

- One `baseApi` (`store/api/baseApi.ts`) with `fetchBaseQuery`, JWT from `authSlice` in `prepareHeaders`
- One injected endpoints file per backend module via `baseApi.injectEndpoints()`
- Tag types defined once: `Quotation`, `Proforma`, `Engagement`, `BillingCycle`, `Payment`, `TaxInvoice`, `ClientService`, `ServiceCycle`, `Service`, `ServicePackage`, `ReminderRule`, `Client`, `Lead`, `LeadSource`, `Contact`, `Account`, `Deal`, `DealStageHistory`, `Tag`, `Pipeline`, `Activity`, `FollowUp`, `Attachment`, `Notification`, `ImportJob`, `Dashboard`, `User`, `Team`, `Role`, `MetaIntegration` (feature 28)
- Every query provides tags; every mutation invalidates the right ones
- Slices hold client-only state; components use generated hooks only

```typescript
export const dealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    moveDealStage: builder.mutation<Deal, { id: string; stageId: string; lostReason?: string }>({
      query: ({ id, ...body }) => ({ url: `/deals/${id}/stage`, method: 'PATCH', body }),
      invalidatesTags: ['Deal', 'DealStageHistory', 'Dashboard'],
    }),
  }),
});
```

Kanban drag-and-drop uses optimistic cache updates with rollback on error.

---

## File and Folder Naming

- Folders kebab-case; React components PascalCase; hooks/utils camelCase
- NestJS: `leads.controller.ts`, `leads.service.ts`, `leads.module.ts`, `create-lead.dto.ts`
- RTK Query files camelCase (`leadsApi.ts`)
- One component per file; named exports only; barrel index files only in `components/ui/`

---

## Component Structure

1. External imports → 2. Internal imports → 3. Props type → 4. Component (hooks, derived values, handlers, JSX). Named exports. No inline styles; Tailwind classes using tokens from `ui-tokens.md`.

---

## Error Handling

- No empty catch blocks; context prefix on logs: `[module:method]` (API), `[ComponentName]` (web)
- User-facing errors are human readable
- RTK Query errors handled in the component, never swallowed

---

## Environment Variables

| Variable                   | Used In                         |
| -------------------------- | ------------------------------- |
| `DATABASE_URL`             | `server` — Prisma             |
| `JWT_ACCESS_SECRET`        | `server` — auth               |
| `REDIS_URL`                | `server` — BullMQ, later. Not read today: reminders and file cleanup poll the database (feature 17) |
| `STORAGE_PATH` | `server` — attachments, imports. Private folder; required and absolute in production |
| `CLIENT_URL`               | `server` — CORS, cookies and links in emails (reminder emails link to `CLIENT_URL` + the app path) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` | `server` — mail transport. Set together; required in production. Port 465 uses implicit TLS, other ports use STARTTLS |
| `SMTP_USER` / `SMTP_PASS` | `server` — SMTP auth, optional, set together |
| `LINK_SECRET` | `server` — signs customer quotation links. 32+ characters, required in production; elsewhere derived from `JWT_ACCESS_SECRET`. Changing it ends every link |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | `server` — online payment. Set together; without them online payment is off. A live key needs `NODE_ENV=production` |
| `META_APP_ID` / `META_APP_SECRET` / `META_LOGIN_CONFIG_ID` / `META_WEBHOOK_VERIFY_TOKEN` / `INTEGRATIONS_ENCRYPTION_KEY` | `server` — Meta lead ads (feature 28). All five or none; without them the integration is off. App id and config id digits, secret 32 hex, verify token 16–200 chars, key 32 bytes base64 (encrypts Facebook tokens; changing it means reconnecting) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | `server` — browser push (feature 28c). All three or none; none = push off. Keys from `npx web-push generate-vapid-keys`; subject a `mailto:` or `https:` URL. The client reads the public key from `GET /notifications/push/config` (no `NEXT_PUBLIC_*`) |
| `PUPPETEER_CACHE_DIR` / `PUPPETEER_EXECUTABLE_PATH` / `PDF_CHROMIUM_NO_SANDBOX` | `server` — optional; Chromium for PDFs |
| `PORT`                     | `server` — HTTP port (4000 in dev) |
| `NODE_ENV`                 | `server` — `production` turns on Secure cookies |
| `TRUST_PROXY_HOPS`         | `server` — optional; reverse-proxy hops so rate limiting sees real client IPs |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | `server` — seed (password: 8+ chars with upper, lower, digit and symbol; max 72 bytes) |
| `SEED_COMPANY_NAME` / `SEED_COMPANY_TIMEZONE` | `server` — seed (IANA zone) |
| `NEXT_PUBLIC_API_BASE_URL` | `client` — RTK Query          |

Never hardcode keys, URLs or secrets. `NEXT_PUBLIC_` is browser-exposed: never use it for secrets.

---

## Constants

Business values are defined once in `server/src/common/constants.ts` and imported.

```typescript
export const IMPORT_MAX_ROWS = 5000;
export const BILLING_CYCLE_HORIZON = 3;
export const REMINDER_MAX_ATTEMPTS = 5;
export const REMINDER_POLL_INTERVAL_MS = 60_000;
export const IMPORT_BATCH_SIZE = 200;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
```

The reminder engine's timing, batch, retry, grace and limit values (`REMINDER_*`, `NOTIFICATION_*`) all live there too.

---

## Import Aliases

Use `@/` in `client`; never relative imports climbing more than one level. In `server`, relative within a module and the configured alias for `common/` and `prisma/`.

---

## Comments

Explain why, never what. No TODO comments in committed code.

---

## Dependencies

Before installing anything: does shadcn/ui, NestJS or Next.js already cover it? Is there a simpler native solution? Do not install a package that is not on this list without updating the list first.

**Backend (`server`)**
- `@nestjs/*` core, `prisma` / `@prisma/client`, `@prisma/adapter-pg`, `pg`, `dotenv`
- `passport`, `passport-jwt`, `@nestjs/passport`, `@nestjs/jwt`, `bcrypt`
- `cookie-parser` with `@types/cookie-parser` (httpOnly auth cookies), `@nestjs/throttler` (auth rate limiting; in-memory until Redis-backed storage in feature 30 Hardening)
- `class-validator`, `class-transformer`
- `bullmq`, `@nestjs/bullmq`, `ioredis` (installed, unused: reminders use a database-polled timer since feature 17; for imports or more servers later)
- `@nestjs/platform-socket.io`, `socket.io` (live notifications, feature 28c: namespace `/notifications`, one server process, no Redis adapter until 30; the bell polls every 5 min while connected, every minute while not)
- `date-fns`
- `exceljs` (Excel .xlsx export with formats, frozen header, filters and data validation lists, and .xlsx import; server only; developer decision, 2026-12-24, feature 27)
- `csv-parse` (CSV import), `google-libphonenumber` with `@types/google-libphonenumber` (phone validation and E.164 normalization, server and client; developer decision, 2026-12-15)
- `@nestjs/event-emitter` (domain events; installed, unused until a feature needs it)
- `nodemailer` with `@types/nodemailer` (SMTP email)
- `puppeteer` (headless Chromium: renders the HTML quotation templates to PDF, so the PDF and the customer's online page share one template; developer decision, 2026-12-19, feature 19a)
- `web-push` with `@types/web-push` (browser push notifications with VAPID keys; imported only by `notifications/push/push.service.ts`; developer decision, 2026-12-25, feature 28c)
- `stripe` (Stripe server SDK: hosted Checkout for online quotation payments; imported only by `online-payments/stripe.gateway.ts`; developer decision, 2026-12-21, feature 19b)

**Frontend (`client`)**
- `@reduxjs/toolkit`, `react-redux`, `tailwindcss`, `shadcn/ui` components
- Hugeicons: `@hugeicons/react`, `@hugeicons/core-free-icons` (icon library of the shadcn preset; not `lucide-react`)
- shadcn scaffold: `shadcn`, `@base-ui/react`, `class-variance-authority`, `cn`, `tw-animate-css`
- `sonner` with `next-themes` (shadcn toast component)
- `react-phone-input-2` (phone field with searchable country list, client only, themed with our tokens; developer decision, 2026-12-15)
- `react-day-picker` (the shadcn `Calendar`, used through our `DatePicker`; developer decision, 2026-12-17)
- `recharts`, `date-fns`, `zod` with `react-hook-form` and `@hookform/resolvers`
- Bklit charts (the `@bklit` shadcn registry, `https://ui.bklit.com/r/{name}.json`): its source lives in `client/src/components/charts/`, and its packages are `motion`, `@visx/group`, `@visx/responsive`, `@visx/shape` and `@number-flow/react`. Used for the dashboard's animated ring and funnel charts, as in the developer's vistamanage app (developer decision, 2026-12-24, feature 26)
- `cmdk` (through the shadcn `command` component, for the global search dialog; developer decision, 2026-12-24, feature 27)
- `@dnd-kit/core`, `@dnd-kit/sortable` (Deals kanban, sortable settings lists)
- `socket.io-client`

---

## Extensibility Rules (mandatory)

- Add features through the seams in `architecture.md → Extensibility rules`: catalog data, reminder subjects/resolvers, domain events, provider interfaces, permission modules, `Setting` keys.
- Cross-module communication uses domain events or exported service interfaces — never another module's Prisma tables or private classes.
- Money: `Decimal` end to end; totals computed on the server from line items; never trust client totals.
- Dates for due dates (except `FollowUp.dueAt`, a timestamp with `allDay`), periods and issue dates are DATE (company timezone); timestamps for events.
- Every scheduled/BullMQ processor is idempotent and safe to run twice. Today's jobs (`FileCleanupService`, `ReminderDispatcherService`) are plain `unref`'d timers, one run at a time, stopped on shutdown (`enableShutdownHooks()`), never started in tests; row claims use `FOR UPDATE SKIP LOCKED` so two servers never take the same row.
- A reminder subject is one `ReminderSubject` value plus one resolver class in the subject's own module, registered with `ReminderRegistry` in `onModuleInit`; the reminders module never reads the subject's tables.
- Job logs carry counts, ids and reasons only: never a title, record name, email address or message text.
- Email and PDF code sits behind `MailService` / `PdfService` so templates and transports can change without touching business modules.
- New subjects, statuses and enums are added to the shared enum and every `switch` over them must be exhaustive (use a `never` check).
