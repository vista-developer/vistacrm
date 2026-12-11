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

- One module per domain concern (`leads`, `contacts`, `accounts`, `deals`, `pipelines`, `activities`, `tasks`, `attachments`, `imports`, `search`, `notifications`, `audit`, `reports`, `dashboard`, `auth`, `users`, `roles`)
- Controllers: routing and DTO validation only
- Services: all business logic, scope rules, orchestration
- DTOs use `class-validator`; every request body validated
- Dependency injection throughout; never `new` a service or `PrismaClient`
- `JwtAuthGuard` global (`@Public()` to opt out); `PermissionGuard` + `@RequirePermission(module, action)` on every module route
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

List endpoints return `{ items, total, page, limit }` inside `data` and accept `page`, `limit`, `search`, `sort`, plus module filters.

---

## Prisma

- Schema changes only via `prisma migrate dev`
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
- Tag types defined once: `Quotation`, `Proforma`, `Engagement`, `BillingCycle`, `Payment`, `TaxInvoice`, `ClientService`, `ServiceCycle`, `Service`, `ServicePackage`, `ReminderRule`, `Client`, `Lead`, `Contact`, `Account`, `Deal`, `DealStageHistory`, `Pipeline`, `Activity`, `Task`, `Attachment`, `Notification`, `ImportJob`, `Dashboard`, `User`, `Role`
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
| `JWT_REFRESH_SECRET`       | `server` — auth               |
| `REDIS_URL`                | `server` — BullMQ             |
| `STORAGE_PATH` / `STORAGE_BUCKET_URL` | `server` — attachments, imports |
| `CLIENT_URL`               | `server` — CORS and cookies   |
| `NEXT_PUBLIC_API_BASE_URL` | `client` — RTK Query          |

Never hardcode keys, URLs or secrets. `NEXT_PUBLIC_` is browser-exposed: never use it for secrets.

---

## Constants

Business values are defined once in `server/src/common/constants.ts` and imported.

```typescript
export const TASK_REMINDER_WINDOW_MINUTES = 30;
export const IMPORT_MAX_ROWS = 5000;
export const BILLING_CYCLE_HORIZON = 3;
export const REMINDER_MAX_ATTEMPTS = 5;
export const REMINDER_POLL_INTERVAL_MS = 60_000;
export const IMPORT_BATCH_SIZE = 200;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
```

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
- `class-validator`, `class-transformer`
- `bullmq`, `@nestjs/bullmq`, `ioredis`
- `@nestjs/platform-socket.io`, `socket.io` (live notifications)
- `date-fns`
- `csv-parse` (CSV import), `libphonenumber-js` (phone normalization)
- `@nestjs/event-emitter` (domain events)
- `nodemailer` with `@types/nodemailer` (SMTP email)
- `pdfkit` with `@types/pdfkit` (server-side quotation/proforma PDFs)

**Frontend (`client`)**
- `@reduxjs/toolkit`, `react-redux`, `tailwindcss`, `shadcn/ui` components, `lucide-react`
- `recharts`, `date-fns`, `zod` with `react-hook-form`
- `@dnd-kit/core`, `@dnd-kit/sortable` (Deals kanban)
- `socket.io-client`

---

## Extensibility Rules (mandatory)

- Add features through the seams in `architecture.md → Extensibility rules`: catalog data, reminder subjects/resolvers, domain events, provider interfaces, permission modules, `Setting` keys.
- Cross-module communication uses domain events or exported service interfaces — never another module's Prisma tables or private classes.
- Money: `Decimal` end to end; totals computed on the server from line items; never trust client totals.
- Dates for due dates, periods and issue dates are DATE (company timezone); timestamps for events.
- Every scheduled/BullMQ processor is idempotent and safe to run twice.
- Email and PDF code sits behind `MailService` / `PdfService` so templates and transports can change without touching business modules.
- New subjects, statuses and enums are added to the shared enum and every `switch` over them must be exhaustive (use a `never` check).
