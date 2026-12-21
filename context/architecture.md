# Architecture

## Stack

| Layer              | Tool                                               | Purpose                                                   |
| ------------------ | -------------------------------------------------- | --------------------------------------------------------- |
| Backend framework  | NestJS                                             | API server — modules, controllers, services               |
| ORM                | Prisma                                             | Database access, migrations, schema                       |
| Database           | PostgreSQL                                         | Primary datastore                                         |
| Auth               | Passport (JWT strategy) + bcrypt + Guards          | Access + refresh token auth, permission guards            |
| Validation         | class-validator / class-transformer                | DTO validation on every request                           |
| Background jobs    | In-process timers polling PostgreSQL (BullMQ + Redis later, if needed) | Follow-up reminders and file cleanup now; CSV imports later. `bullmq`, `@nestjs/bullmq`, `ioredis` are installed but unused (feature 17) |
| Frontend framework | Next.js (App Router)                               | UI shell — pages, layouts, route protection               |
| State management   | Redux Toolkit + RTK Query                          | Client state; RTK Query owns every server read/write      |
| Styling            | Tailwind CSS v4 + shadcn/ui                        | UI components and styling                                 |
| Charts             | recharts                                           | Dashboard and report charts                               |
| Email              | nodemailer (SMTP, company-configured)              | Quotations, proforma, invoices, client reminders          |
| PDF generation     | HTML templates + puppeteer (headless Chromium)     | Quotation and proforma PDFs (feature 19a)                 |
| Domain events      | @nestjs/event-emitter                              | Decouple modules (quote accepted → onboarding, first payment → deal won). Installed, not used yet |
| Drag and drop      | @dnd-kit/core (approved when Deals board is built) | Kanban stage moves                                        |
| File storage       | Private folder on the server's own disk            | Record attachments                                        |
| Online payment     | Stripe hosted Checkout (server SDK only)           | Paying accepted quotations (feature 19b)                  |
| Language           | TypeScript strict                                  | Throughout, both apps                                     |

---

## Repo Structure (monorepo)

```
/
├── AGENTS.md
├── context/
│   ├── project-overview.md
│   ├── architecture.md
│   ├── db-schema.md
│   ├── code-standards.md
│   ├── ui-tokens.md
│   ├── ui-rules.md
│   ├── ui-registry.md
│   ├── library-docs.md
│   ├── build-plan.md
│   └── progress-tracker.md
│
├── server/                                  → NestJS backend
│   ├── prisma/{schema.prisma, migrations/, seed.ts}
│   └── src/
│       ├── main.ts, app.module.ts
│       ├── common/{guards,decorators,filters,interceptors,constants.ts}
│       ├── prisma/{prisma.module.ts, prisma.service.ts}
│       ├── auth/            → login, refresh, logout, me, password change, forgot/reset password
│       ├── users/           → users, teams, invites
│       ├── roles/           → company roles + permission matrix
│       ├── leads/           → lead records, duplicate checks, scoped access and History
│       ├── contacts/
│       ├── accounts/
│       ├── tags/            → company tags (manage, merge, attach to records; only `LEADS.configure` creates)
│       ├── lead-sources/    → lead source list and its order
│       ├── deals/           → deals, stage moves, forecast
│       ├── catalog/         → services, packages, prices
│       ├── quotations/      → quotations, versions, PDF, send, online link and signature
│       ├── online-payments/ → Stripe gateway, webhook, reconcile timer, payment subjects
│       ├── proformas/       → proforma invoices, PDF, send
│       ├── billing/         → engagements, billing cycles, payments, tax invoice records
│       ├── client-services/ → client services, service cycles
│       ├── reminders/       → rules, resolver registry, planner, dispatcher, channels
│       ├── mail/            → SMTP transport + templates
│       ├── integrations/    → AccountingProvider adapters (manual-tally in v1)
│       ├── clients/         → read-only views of onboarded accounts (no own table)
│       ├── pipelines/       → pipelines, stages
│       ├── activities/      → notes, calls, meetings, emails and the timeline of every record
│       ├── follow-ups/      → calls, messages and meetings due on a record
│       ├── follow-up-plan/  → the automatic plan on a lead
│       ├── attachments/     → scoped file, metadata and streaming routes
│       ├── storage/         → private disk through StorageProvider
│       ├── imports/         → CSV import jobs (BullMQ processor)
│       ├── search/          → global search
│       ├── notifications/   → the signed-in person's in-app notifications (list, unread count, mark read)
│       ├── audit/           → audit log writer + reader
│       ├── ownership/       → scoped reassignment and handover for owned records
│       ├── reports/
│       ├── dashboard/
│       └── package.json
│
└── client/                                  → Next.js frontend
    ├── app/{(auth)/login, dashboard, leads, contacts, accounts, clients, deals, follow-ups, reports, settings, profile}
    ├── components/{ui, layout, leads, contacts, accounts, clients, deals, activities, follow-ups, reports}
    ├── store/{index.ts, api/*Api.ts, slices/{authSlice,uiSlice}.ts}
    ├── lib/{utils.ts, constants.ts}
    ├── types/index.ts
    └── package.json

```

Paths use `server` and `client` everywhere; do not mix in other layouts.

---

## System Boundaries

| Folder                 | Owns                                                                                                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `server/src/<module>/` | One NestJS module per domain concern. Controller = routing + DTO validation only. Service = business logic. |
| `server/src/common/`   | Cross-cutting only — guards, decorators, filters, interceptors, constants. No domain logic.                 |
| `server/src/prisma/`   | Prisma client wrapper. Every module injects `PrismaService`; nobody instantiates `PrismaClient`.            |
| `client/app/`          | Pages and layouts only. Data comes from RTK Query hooks.                                                    |
| `client/store/api/`    | One RTK Query slice per backend module, mirroring `server/src/<module>/` 1:1.                             |
| `client/store/slices/` | Client-only state (auth session, UI toggles). Never server data.                                            |
| `client/components/`   | UI only. No direct `fetch`/`axios`.                                                                         |

---

## Data Flow

### Standard read/write

```
Component → RTK Query hook → NestJS route (JWT from authSlice / cookie)
  → Controller validates DTO → Service applies permission scope + business rules
  → PrismaService → Postgres → { success, data } envelope → RTK Query cache + tag invalidation
```

### Lead conversion

```
POST /leads/:id/convert { accountId? | newAccount, contactId? | newContact, newDeal }
  → Service loads lead (company + scope checked)
  → Reject if status is already CONVERTED
  → $transaction:
      resolve/create Account → resolve/create Contact (linked to Account)
      → create Deal in the pipeline's first open stage (always; developer decision, 2026-12-17)
      → set lead.status = CONVERTED, convertedAt, convertedAccountId/ContactId/DealId
      → add the new company and contact as links on the lead's activities and files (the lead stays their home; the links never grant visibility)
      → write AuditLog entry
  → return created record ids

GET  /leads/:id/undo-conversion → what would be deleted and what stays
POST /leads/:id/undo-conversion { convertedAt, deleteAccount, deleteContact, deleteDeal }
  → $transaction: lock lead, account, contact, deal → refuse if the deal is Won or Lost
      → decide again what may be deleted → lead back to QUALIFIED → unlink notes and files
      → delete deal (with its stage history), contact, account → AuditLog
```

### Deal stage move

```
PATCH /deals/:id/stage { stageId, lostReason? }
  → Service checks scope + stage belongs to the deal's pipeline
  → $transaction: update deal.stageId, probability, closedAt (terminal stages)
      → insert DealStageHistory (from, to, userId, at)
      → if stage is LOST require lostReason; if WON set closedAt = now
  → notify owner/manager if mover != owner
  → RTK Query invalidates Deal, DealStageHistory, Dashboard tags
```

### Ownership reassignment

```
POST /records/reassign { entity, records: [{ id, ownerId }], newOwnerId, withContacts? }
  → Require View and Assign for each affected module
  → Lock the active destination user and their eligible role in the caller's scope
  → Match each record by company, scope and the owner seen by the caller
  → Update owners and insert one audit row per move in the same transaction
  → Return counts and skipped IDs, with no distinction between missing and hidden records

GET /records/owned-summary?ownerId=…
  → Count visible records, including archived records, by module
POST /records/hand-over { entity, fromUserId, newOwnerId }
  → Apply the same scope and assignee rules and move up to 500 records of one entity
  → Return moved and remaining counts
```

For a company move with contacts, only visible contacts of each moved company that share its previous owner follow it. The company and contact services own their database writes. History resolves company references within the reader's Companies scope. Reassignment notifications ("you were given a lead") were not built in feature 17; they come with real-time (WebSocket) notifications in a later feature. Reminders follow a reassignment: the new assignee is reminded, the old one is not.

### Activities, timeline and files

An activity has one home: the record it was logged on (`leadId` if set, otherwise the one other link). Reading, editing and deleting it ask the home record's module and nothing else, through `RecordAccess` and `viewWhere(user)`, which leads, companies, contacts and deals all implement. A company's timeline also gathers entries of its contacts, deals and source leads, each through that module's own scope; its own branch carries `leadId: null`, because a conversion adds company and contact links to lead entries. `GET /<records>/:id/timeline` merges activities and the record's audit history with a cursor (`common/timeline-page.ts`). Only what has already happened can be logged, by people who can edit the record.

Files follow the same one-home rule on leads, companies, contacts and deals, through the same four `RecordAccess` services (shared code in `common/authorization/record-links.ts`). A company or contact also lists the files of its contacts, deals and source leads, each through that module's own scope; links added to a lead's file by conversion never make it visible to someone who cannot see the lead. Adding a file needs the right to edit its home record. The uploader, or someone who may delete, can rename it. Deleting needs the Delete permission on the home record's module; having uploaded the file gives no right. The extension never changes.

File content and database rows cannot share one transaction, so a `FileCleanup` row is written before an upload and together with a delete, and removed in the transaction that saves the file. An hourly job removes content whose row is still there. The folder is never scanned, and content that an `Attachment` row uses is kept; for that check the storage module reads `Attachment` directly, an accepted exception to module boundaries. Downloads stream through authenticated routes with the detected content type, and every open is recorded in the audit log. File names never go into the audit log or server logs. Files live on one server's disk, so only one server may run.

Quick status changes send an optional `If-Match` request header containing the lead's quoted `updatedAt`. The server compares it under the lead lock and returns 412 when it changed. Undo therefore uses the version created by the original change.

### CSV import

```
POST /imports (multipart, entity = LEADS | CONTACTS | ACCOUNTS)
  → Store file privately, create ImportJob(PENDING), enqueue BullMQ job
  → Processor: parse rows → validate → duplicate check → insert valid rows in batches
      → store per-row errors on the job (capped) → status COMPLETED / FAILED
  → Client polls the job via RTK Query until terminal status
```

### Quotation to payment to invoice

```
POST /deals/:id/quotations → items from catalog/packages, totals computed server-side (Decimal), VAT from Setting
POST /quotations/:id/send → render HTML template → PDF (puppeteer, outside any transaction) → email via MailService → status SENT, sentAt, Activity logged
PATCH /quotations/:id/status { ACCEPTED } → other versions of the deal can no longer be accepted; the deal moves to Awaiting Payment in the same transaction (feature 19)
POST /public/quotation/accept (link token in X-Quotation-Token) → the client signs online; same transaction, decidedVia ONLINE, no user on the stage history (feature 19b)
POST /public/quotation/checkout → Stripe Checkout page for the accepted total; the Stripe webhook or the reconcile timer records it in OnlinePayment. The deal stays in Awaiting Payment (feature 19b; billing picks it up in 22)
POST /quotations/:id/proforma → ProformaInvoice from items, own number sequence; optional send
POST /billing-cycles/:id/payments → Payment (amount ≤ outstanding, method, reference, proof) → cycle PARTIAL / PAID; emits payment.recorded
POST /billing-cycles/:id/tax-invoices (multipart) → store PDF privately, record number/date/amount/VAT, source MANUAL_TALLY; optional send to client
```

### Onboarding (quotation accepted) and activation (first payment)

```
Quotation accepted, by staff or by the client online
  → in the same transaction DealsService moves the deal to the pipeline's Awaiting Payment stage (found by `systemKey`) (writes DealStageHistory)
POST /deals/:id/onboard { billingMode, interval?, startDate, amount, services[], billingContactIds[] }
  → requires an ACCEPTED quotation on the deal
  → $transaction: create Engagement(PENDING), ClientServices, first BillingCycle
  → emits engagement.created → reminders planner schedules PAYMENT_* events for that cycle
POST /billing-cycles/:id/payments (first payment on a PENDING engagement)
  → emits payment.recorded
  → billing listener: Engagement → ACTIVE (activatedAt); emits engagement.activated
  → accounts listener: Account → ACTIVE
  → deals listener: deal → WON stage, closedAt = now, DealStageHistory row; emits deal.won
  → client-services listener: generate ServiceCycles; reminders planner schedules SERVICE_* events
```

Won is reached through the first payment. A manual move to a WON stage is rejected while the deal has no recorded payment.

### Recurring cycle generation

```
Repeatable job (daily) → for each ACTIVE recurring engagement keep N future BillingCycles / ServiceCycles generated
  → idempotent on (engagementId, periodStart) and (clientServiceId, periodStart)
  → emits billing-cycle.created / service-cycle.created
```

---

## Client lifecycle model

```
Lead ─convert→ Account(PROSPECT) + Contact + Deal
Deal ─1:N→ Quotation(versions) ─accepted→ ProformaInvoice?
Deal ─quote accepted→ Awaiting Payment ─onboarding→ Engagement(PENDING) ─1:N→ BillingCycle ─1:N→ Payment
First Payment → Engagement ACTIVE + Account ACTIVE + Deal WON
                                        BillingCycle ─0..N→ TaxInvoice (Tally file)
                                        BillingCycle ─0..N→ ProformaInvoice
Engagement ─1:N→ ClientService ─1:N→ ServiceCycle
Account.status: PROSPECT → ACTIVE (first payment activates its first engagement) → PAUSED / CHURNED
```

- **Account vs Client.** An `Account` is any outside company the firm deals with (prospects included); it is not a user login (`users` owns logins). A **client** is an Account that has been onboarded (status `ACTIVE`, `PAUSED` or `CHURNED`). There is no `Client` table: the `clients` module reads `Account` plus its engagements, billing cycles, services and documents.
- `/accounts` = all companies, used by sales (prospects + clients). `/clients` = onboarded accounts only, used for delivery and billing.

- **Billing cycle is the anchor for money.** One-time engagements have exactly one cycle; recurring engagements generate cycles ahead (rolling horizon, e.g. next 3 cycles) by a scheduled job. Payment reminders, proforma invoices, payments and tax invoices all hang off a cycle.
- **Service cycle is the anchor for delivery.** Each `ClientService` has a frequency (monthly / quarterly / yearly / one-time) and generates dated cycles (e.g. quarterly VAT return due dates). Service reminders anchor on `ServiceCycle.dueDate`.
- **Billing and service schedules are independent.** A client can pay quarterly for a service that has monthly deliverables.
- Changing an engagement or service regenerates only future cycles that are unpaid and have no issued document.

---

## Reminder engine

One generic engine handles every reminder in the product. Features add subjects and rules, not new schedulers.

| Concept         | Meaning                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject         | What is reminded about. Built (feature 17): `FOLLOW_UP_DUE` (open follow-ups only; `WAITING` plan steps once they become `OPEN`). Later: `QUOTATION_EXPIRY`, `QUOTATION_NO_RESPONSE` (19), `PAYMENT_DUE`, `PAYMENT_OVERDUE` (23), `SERVICE_DUE`, `SERVICE_OVERDUE`, `DOCUMENT_REQUEST` (25) |
| `ReminderRule`  | Admin-configured (`REMINDERS.configure`): subject, `timing` (`DAY_AT_TIME`: `offsetDays`, negative = before, positive = after due, at `sendTime` company time; `BEFORE_TIME`: `minutesBefore` the subject's own time), channels (`IN_APP`, `EMAIL`), recipient roles, `grouped`, active flag, `version` / `plannedVersion`. Service/package filter comes with 25 |
| Recipient roles | Built: `ASSIGNEE`, `REPORTING_MANAGER`. Later: `OWNER`, `ADMINS`, `CLIENT_BILLING_CONTACT`, `CLIENT_PRIMARY_CONTACT` (19, 23, 25)                                                               |
| `ReminderEvent` | A concrete scheduled reminder for one recipient and one channel: rule + `ruleVersion`, typed subject link (`followUpId` now), `fireAt`, status (`PENDING`, `SENT`, `SKIPPED` + reason, `FAILED`), `dedupeKey` unique, `groupKey` for grouped rules |
| Resolver        | Per-subject class in the subject's own module (`follow-ups/follow-up-reminders.resolver.ts`), registered with `ReminderRegistry`: changed and open ids, plan facts, the send-time check per recipient, and the message |
| Channel         | `NotificationChannel` interface (token `NOTIFICATION_CHANNELS`) — `InAppChannel` and `EmailChannel` in v1; WhatsApp/SMS later without engine changes                                       |

Flow:

```
ReminderDispatcherService: in-process timer (first run 15 s after start, then every 60 s; one run at a time; no Redis)
  → plan: change feed on each resolver's changed ids (FollowUp.updatedAt, 10 min overlap)
          + rules whose plannedVersion < version + a full pass at start and every 6 hours
    → ReminderPlannerService.planSubject: one short transaction under an advisory lock per subject;
      delete untaken PENDING events no longer desired, insert desired ones (skipDuplicates on dedupeKey)
  → send: take due PENDING events FOR UPDATE SKIP LOCKED (whole groups), lease 5 min
    → check each: rule active and same version, recipient active and in the company, resolver check
      (still open, not moved or reassigned, record not archived, recipient may see it, not late), mail configured
      → else SKIPPED with a reason
    → render per recipient + channel (one message per groupKey) → InAppChannel / EmailChannel
    → SENT, or retry with back-off (1 min doubling, max 1 h), FAILED after 5 attempts
```

No domain events drive planning: the change feed reads only committed data and needs no change in the modules that write follow-ups. Later subjects may plan from events or from the same feed.

Rules: reminders for a closed follow-up (later: a paid cycle or completed service cycle) are skipped at send time, not only at planning time. Editing, switching off or deleting a rule affects only `PENDING` events. Messages are rendered at send time for that recipient, and name a record only if the recipient may see it; logs carry ids and counts only. In-app is at most once per `(userId, dedupeKey)`; email is at least once (a crash between send and the `SENT` write can repeat one). Internal reminders use in-app notifications (the header bell, polled every minute) plus optional email to the login address. Client-facing emails will use templates from `/settings/templates` (with the client reminders of 23 and 25).

---

## Extensibility rules

New capabilities should be additive. The following seams are mandatory:

1. **Catalog-driven services.** Services, packages and prices are data. A new service (e.g. Audit Support) is a catalog row with default frequency and reminder rules — no code change.
2. **Reminder subjects are plug-ins.** A new reminder type = one subject enum value + one resolver class registered with the reminders module.
3. **Domain events.** Modules communicate through events (`quotation.accepted`, `engagement.created`, `payment.recorded`, `engagement.activated`, `deal.won`, `billing-cycle.created`, `service-cycle.due-changed`) via `@nestjs/event-emitter`. Listeners live in the consuming module (e.g. reminders listens; deals never imports reminders). None exist yet: the reminder engine (feature 17) plans from a change feed and rule versions instead, and the subject's module imports `RemindersModule` only to register its resolver.
4. **Provider interfaces.** `AccountingProvider` (v1: `ManualTallyProvider` — stores uploaded invoice + metadata), `NotificationChannel`, and `StorageProvider` are interfaces injected by token so Tally API, WhatsApp or S3 can be added by implementing the interface.
5. **Document types are data + renderer.** Quotation and proforma share a line-item shape and PDF renderer; a new document (credit note, receipt) reuses it.
6. **Permissions are module rows.** Adding a module = one `PermissionModule` value + seeded permission rows; guards and UI gates are generic.
7. **Settings via `Setting` JSON keys** for company-level options (VAT rate, currency, numbering formats, bank details, email sender) — no new tables for simple config.
8. **Frontend mirrors backend modules 1:1** (`store/api/<module>Api.ts`) and composes only installed shadcn components.
9. **Document numbering** uses a `NumberSequence` per type (quotation, proforma) with company-configurable prefix; never derived from row counts.

---

## Auth & Authorization

- JWT access token (short-lived, ~15 min) + rotating refresh token (long-lived). Both are set as HTTP-only, `SameSite=Lax`, Secure-in-production cookies. The access token is also returned to Redux memory for API calls; neither is stored in browser storage.
- Passwords are hashed with bcrypt. Refresh tokens are stored only as SHA-256 hashes in `RefreshSession` with expiry and revocation time.
- Forgot password emails a single-use reset link (SHA-256-hashed token, 30-minute expiry). A successful reset revokes every refresh session and outstanding reset token; the response never reveals whether the email exists.
- Browser reloads call `/auth/me` first; an expired access cookie triggers one refresh rotation and a retry. The session ends only when refresh fails.
- Password change requires the current password, rotates the active session and revokes the user's other sessions.
- `JwtAuthGuard` is global; opt out per route with `@Public()`.
- `PermissionGuard` is global and denies by default: every route carries exactly one of `@Public()`, `@AuthenticatedOnly()` (any signed-in user), `@RequirePermission(module, action)` or `@SuperAdminOnly()`.
- Roles & Permissions are Super Admin only (developer decision, 2026-12-14): every `/roles` route is `@SuperAdminOnly()`, and the `ROLES` module is never configurable for other roles.
- New users get an emailed set-password invite link (72 h, single use, stored in `PasswordResetToken`); admins never type passwords.
- `PermissionGuard` + `@RequirePermission(module, action)` protects every module route. Super Admin keeps an immutable recovery bypass.
- Every service method that lists or mutates owned records takes the current user and applies the permission row's scope:
  - **Own** → `ownerId = user.id`
  - **Team** → `ownerId IN (user.id + users in teams the user manages + users whose `reportingManagerId` is the user)`
  - **Company** → company only
- `@CurrentUser()` injects the authenticated user, company role, permission rows, company id, managed team ids and `teamScopeUserIds`.
- Titles such as Manager or Director carry no hardcoded authority; the company role decides.
- Frontend mirrors this with `PermissionGate` and permission-aware navigation — UX only, never the boundary.

```typescript
// leads.controller.ts
@RequirePermission(PermissionModule.LEADS, 'view')
@Get()
findAll(@CurrentUser() user: AuthUser, @Query() query: ListLeadsDto) {
  return this.leadsService.findAll(user, query);
}
```

---

## Prisma Schema (core models)

See `db-schema.md` for the full model list and scoping rules. Summary:

| Model                                                | Key points                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `Company`                                            | Anchors every company-owned model (single company in v1)                                          |
| `User`                                               | Login identity, one required `companyRoleId`, optional `teamId`                                   |
| `CompanyRole`                                        | Stable code, display name, built-in flag                                                          |
| `RolePermission`                                     | One row per role/module: scope + view/create/edit/delete/import/export/assign/send/configure          |
| `Team`                                               | Name, manager user; users belong to at most one team in v1                                        |
| `Lead`                                               | Owner, source, status, duplicate keys, conversion links                                           |
| `Account`                                            | Company being sold to; unique normalized domain per company when present                          |
| `Contact`                                            | Person; optional primary `accountId`; normalized email/phone                                      |
| `Pipeline` / `PipelineStage`                         | Ordered stages, probability, terminal type (OPEN / WON / LOST)                                    |
| `Deal`                                               | Account, optional primary contact, pipeline, stage, amount `Decimal(14,2)`, expected/actual close |
| `DealStageHistory`                                   | Append-only stage movement log                                                                    |
| `Service` / `ServicePackage` / `ServicePackagePrice` | Catalog; packages bundle services and price per MONTHLY / QUARTERLY / YEARLY                      |
| `Quotation` / `QuotationItem`                        | Versioned quote on a deal; statuses DRAFT/SENT/ACCEPTED/REJECTED/EXPIRED                          |
| `ProformaInvoice` / `ProformaItem`                   | Optional pre-payment document from a quotation                                                    |
| `Engagement`                                         | Client billing agreement: ONE_TIME or RECURRING + interval, start/end, amount                     |
| `BillingCycle`                                       | One payable period of an engagement: due date, amount, status                                     |
| `Payment`                                            | Manual payment record against a billing cycle (partials allowed), proof attachment                |
| `TaxInvoice`                                         | Record + file of the invoice issued in Tally (number, date, amounts, source MANUAL_TALLY)         |
| `ClientService` / `ServiceCycle`                     | Service sold to a client and its dated occurrences (e.g. VAT return Q1)                           |
| `ReminderRule` / `ReminderEvent`                     | Configurable, versioned rules and generated, deduplicated reminder instances (one per recipient and channel) |
| `Activity`                                           | Type (CALL/MEETING/EMAIL/NOTE), subject, body, occurredAt, author, nullable links to core records |
| `FollowUp`                                           | Assignee, due date, status, exactly one linked record; automatic plan steps on leads             |
| `Attachment`                                         | Private storage key, filename, MIME, size, exactly one home record                                |
| `FileCleanup`                                        | Stored content still to be settled or removed; never returned by the API                          |
| `Tag` / `EntityTag`                                  | Company tags applied to core records                                                              |
| `Notification`                                       | Per-user in-app notice, `kind`, `(userId, dedupeKey)` unique                                      |
| `ImportJob`                                          | Entity, status, counts, capped row errors                                                         |
| `AuditLog`                                           | Append-only: actor, action (`<entity>.<verb>`, no underscore before the dot, e.g. `reminderrule.updated`), entity, entityId, before/after JSON |
| `Setting`                                            | Company-scoped key/JSON (branding, currency, default lead owner, follow-up plan and its days off) |

---

## File Storage

| What         | Path pattern                                                               | Access                                                                     |
| ------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Attachments  | `private-uploads/attachments/{companyId}/{entity}/{recordId}/{uuid}.{ext}` | Authenticated stream only; permission + scope checked on the parent record |
| Import files | `private-uploads/imports/{companyId}/{importJobId}.csv`                    | Authenticated, Admin only; deleted after retention window                  |

| Quotation / proforma PDFs | `private-uploads/documents/{companyId}/{type}/{id}/{uuid}.pdf` | Generated server-side; streamed after permission + scope check on the parent deal/cycle |
| Tax invoices (from Tally) | `private-uploads/tax-invoices/{companyId}/{billingCycleId}/{uuid}.pdf` | Authenticated stream; staff by scope; client only via email send in v1 |
| Payment proofs | `private-uploads/payments/{companyId}/{paymentId}/{uuid}.{ext}` | Authenticated stream by scope |

Nothing under `private-uploads/` is exposed by a static route.

---

## Invariants

Rules the AI agent must never violate:

- Controllers contain no Prisma calls and no business logic.
- Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter.
- `PrismaService` is the only way modules touch the database.
- Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO.
- A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`.
- Lead conversion is one transaction and is idempotent: a lead cannot be converted again while it is `CONVERTED`. Undoing a conversion needs `LEADS.configure`, is one transaction, returns the lead to `QUALIFIED`, and never changes records that existed before the conversion. It is refused while the lead's deal is Won or Lost (developer decision, 2026-12-17).
- Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison; uniqueness on normalized values is enforced per company where the model declares it.
- A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists.
- A deal's stage must belong to the deal's pipeline. Every stage change writes `DealStageHistory`; LOST requires `lostReason`; terminal stages set `closedAt`, and reopening clears it and records history.
- `DealStageHistory` and `AuditLog` are append-only — no update or delete paths. One exception: when undoing a lead conversion deletes a deal, that deal's whole stage history is deleted with it, in the same transaction. `AuditLog` has no exception.
- Activities and follow-ups link to core records through typed nullable FKs. A DB CHECK gives each exactly one record. On conversion, open follow-ups that people added move to the deal; undo moves them back.
- `FollowUpPlanService` starts and stops a lead's automatic plan inside the transaction that changes its status. It never writes `Lead`; `LeadsService` saves `nextFollowUpAt` without touching `updatedAt`.
- Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default. One exception: undoing a lead conversion may permanently delete the company, contact and deal that the same conversion created, only while nothing else uses them, with an `AuditLog` row for each. Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts` (files are included).
- Money uses `Decimal`, never floats. Forecast = sum(amount × stage probability) over open deals.
- Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it.
- Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`.
- External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request.
- Frontend components never call `fetch`/`axios` directly; Redux slices never hold server data.
- Every RTK Query mutation defines correct `invalidatesTags`.
- No hardcoded hex values or raw Tailwind colors — use tokens from `ui-tokens.md`.
- Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals.
- A payment can never exceed the cycle's outstanding amount; cycle status is derived from payments, never set by hand.
- A proforma invoice is never a tax invoice: it has its own sequence and carries the proforma label. `TaxInvoice` records only what was issued in Tally — the platform never invents tax invoice numbers.
- A tax invoice can be attached manually at any time, independently of proforma or payment order, and always links to a billing cycle.
- Only one quotation version per deal can be `ACCEPTED`; sent/accepted versions are immutable (revise = new version).
- Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send. The dispatcher has no current user, so each recipient is loaded and checked as that user (`UsersService.recipientFor`, same access as a sign-in) before anything is sent or named.
- Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates.
- Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles.
- Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables.
- UI uses only installed shadcn components; `components/ui/*` files are never edited unless the developer explicitly asks.
