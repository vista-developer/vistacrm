# 24 Client Services & Service Cycles

Written 2026-12-23 against the tree at `f720ed8` plus the uncommitted feature 23 work (features 21 and 22 built and `[x]`; 23 built, not yet recorded). Where the docs lag, the code and plans 21 to 23 are right. Every choice marked **(Q n)** waits for the developer's answer in section 9. The plan uses the recommended answer, so if the developer agrees nothing changes.

Words used in this plan:

- **Client service** (UI "service") = `ClientService`: one catalog service a client gets, how often it is done, and who does it.
- **Work** (UI, for example "VAT return filing · Jan–Mar 2027") = `ServiceCycle`: one dated piece of a client service, with a due date and a status. The UI never says "cycle". "Period" stays the billing word.
- **Due rule** = how long after a period ends the work is due (for example 28 days for a VAT return).

The feature is built in two parts so the developer can test the core first:

- **Part A**: client services, work generation, the status workflow, the `/services` board and list, the client page's Services tab, notes and reference numbers.
- **Part B**: files on a piece of work (Q13). Starts after the developer has seen Part A.

## 1. Goal

When a client's first payment is recorded, the services chosen at setup start: each service that has someone assigned gets its work items, one per period (monthly bookkeeping for January, the VAT return for January–March, the corporate tax return for 2027), each with a due date worked out from the service's due rule (VAT: 28 days after the quarter ends). Work appears 30 days before its period starts. A new **Services** page (`/services`) shows the work as a board with columns Not started, Waiting for documents, In progress, In review and Done (plus a list view), filtered by who does it, service, client and when it is due. Staff drag a card or use its menu to move it; Done asks for an optional reference number (the filing acknowledgement); Skip asks for a reason. A side sheet shows the work's details, a note, its history, and (Part B) its files. The client page gains a **Services** tab listing the client's services with who does them and what is next due, where an Admin adds, pauses, resumes or ends a service, changes its due rule or how often it is done, and reassigns it. Service staff see only work assigned to them; managers see their team's. Overdue work is flagged in red. On a phone the board columns snap sideways and every control is a 44 px target.

## 2. Scope

**In (Part A)**

- Model `ServiceCycle`; new fields on `ClientService` and `Service`; enum `ServiceCycleStatus`; `ClientServiceStatus` gains `WAITING`; `AuditEntity` `CLIENT_SERVICE` and `SERVICE_CYCLE`.
- Due rule on catalog services (months and days after the period ends), with a per-client override (Q3); starter values for the seeded services.
- Client services start when the engagement is activated by the first payment (Q6), in the payment transaction.
- Work generation: on activation and by an hourly job, 30 days ahead (Q5), only for services with someone assigned (Q7).
- Status workflow with Done (reference number, date) and Skipped (reason), reopen, a note per piece of work, change of one due date, reassigning one piece of work or a whole service (Q2, Q9, Q10).
- Client service actions after activation: add, change how often / first period / due rule, reassign, pause, resume, end (Q11, Q12).
- `/services` board and list, summary line, filters; Services nav item.
- Client page Services tab; the setup wizard's "Who does it" picker limited to people who can do the work.
- Settings > Services form gains the due rule.
- Clean hooks for feature 25 (5.13).

**In (Part B)**

- Files on a piece of work through the existing Files card (Q13).

**Out**

- Service reminders, escalation and document-request emails to clients: feature 25. No `ReminderEvent.serviceCycleId` and no resolver here.
- Dashboards and the service compliance report: 26. CSV export of work: 27.
- Pausing or ending a whole engagement or client (no such flow exists yet). When it comes, it calls `ClientServicesService.pauseAllWithin` / `endAllWithin` (5.13).
- Bulk reassignment and a hand-over of a leaving person's work (use Reassign per service for now).
- A comment thread or activities on a piece of work (one note in Part A; Q13).
- Four-eyes rules (a different person must move work out of In review): not enforced (Q2).
- Time tracking, checklists per service, recurring document lists.
- Work for companies that are not clients.

## 3. Prisma changes

Hand-written SQL applied with `prisma migrate deploy` (code-standards). New enum values cannot be used in the transaction that adds them, so enums go first (as plans 20 to 23).

### 3.1 Migration `20261226090000_add_service_cycle_enums`

```prisma
enum ServiceCycleStatus {
  NOT_STARTED        // "Not started"
  WAITING_DOCUMENTS  // "Waiting for documents" (from the client); 25 anchors document requests here
  IN_PROGRESS        // "In progress"
  IN_REVIEW          // "In review"
  DONE               // "Done": completedOn + completedById set
  SKIPPED            // "Skipped": skipReason set; not needed this period
}
```

- `ALTER TYPE "ClientServiceStatus" ADD VALUE 'WAITING' BEFORE 'ACTIVE'` ("Starts with the first payment").
- `ALTER TYPE "AuditEntity" ADD VALUE 'CLIENT_SERVICE'`, `ADD VALUE 'SERVICE_CYCLE'`.

Overdue is not a status (Q14): it is `dueDate < company today` and status not `DONE`/`SKIPPED`, worked out when read.

### 3.2 Migration `20261226090100_add_service_cycles`

`Service` gains (catalog default due rule, Q3):

```prisma
  // Work is due this long after a period ends (one-time work: after it starts). 0 and 0 = on the last day.
  dueMonthsAfter   Int             @default(0)
  dueDaysAfter     Int             @default(0)
```

`ClientService` gains:

```prisma
  // Per-client override of the catalog due rule; both null = use the service's rule (CHECK both or neither).
  dueMonthsAfter  Int?
  dueDaysAfter    Int?
  // First day of the next period to generate. Null once a one-time service has its work, or when ended.
  nextPeriodStart DateTime?  @db.Date
  pausedAt        DateTime?  @db.Timestamptz(3)
  endedAt         DateTime?  @db.Timestamptz(3)
  cycles          ServiceCycle[]

  @@index([status, nextPeriodStart])   // the job's query
  @@index([companyId, updatedAt])      // feature 25's change feed
```

`status` default changes from `ACTIVE` to `WAITING`. `startDate` keeps its meaning and becomes the first period's first day (Q4).

New model:

```prisma
// One dated piece of a client service. Generated by ClientServicesService only; never by hand.
// Scope follows assigneeId (CLIENT_SERVICES Own = assigned to me), as follow-ups follow theirs.
model ServiceCycle {
  id              String             @id @default(uuid()) @db.Uuid
  companyId       String             @db.Uuid
  clientServiceId String             @db.Uuid
  // Copies, so the board, filters and feature 25 read one table.
  accountId       String             @db.Uuid
  serviceId       String             @db.Uuid
  // Always set: work is generated only for an assigned service (Q7).
  assigneeId      String             @db.Uuid
  sequence        Int
  periodStart     DateTime           @db.Date
  // Null exactly for one-time work.
  periodEnd       DateTime?          @db.Date
  dueDate         DateTime           @db.Date
  // True after someone changed this due date by hand; a due rule change then leaves it alone.
  dueSetByHand    Boolean            @default(false)
  status          ServiceCycleStatus @default(NOT_STARTED)
  statusChangedAt DateTime           @default(now()) @db.Timestamptz(3)
  completedOn     DateTime?          @db.Date
  completedById   String?            @db.Uuid
  skipReason      String?
  // Filing acknowledgement or similar, max 100.
  referenceNumber String?
  // One shared note, max 2000 (Q13).
  note            String?
  createdAt       DateTime           @default(now()) @db.Timestamptz(3)
  updatedAt       DateTime           @updatedAt @db.Timestamptz(3)

  company       Company       @relation(fields: [companyId], references: [id], onDelete: Restrict)
  // Restrict: a service with work is never deleted (the setup can only be changed before activation).
  clientService ClientService @relation(fields: [clientServiceId], references: [id], onDelete: Restrict)
  account       Account       @relation(fields: [accountId], references: [id], onDelete: Restrict)
  service       Service       @relation(fields: [serviceId], references: [id], onDelete: Restrict)
  assignee      User          @relation("ServiceCycleAssignee", fields: [assigneeId], references: [id], onDelete: Restrict)
  completedBy   User?         @relation("ServiceCycleCompleter", fields: [completedById], references: [id], onDelete: Restrict)

  @@unique([clientServiceId, periodStart])
  @@unique([clientServiceId, sequence])
  @@index([companyId, status, dueDate])
  @@index([companyId, assigneeId, status])
  @@index([companyId, updatedAt])      // feature 25's change feed
  @@index([accountId])
  @@index([serviceId])
  @@index([completedById])
}
```

Back relations: `Account.serviceCycles`, `Service.serviceCycles`, `User` relations `ServiceCycleAssignee` and `ServiceCycleCompleter`, `Company.serviceCycles`.

**Raw SQL in the migration**

| Name | Rule |
| --- | --- |
| `Service_due_rule` | `"dueMonthsAfter" BETWEEN 0 AND 12 AND "dueDaysAfter" BETWEEN 0 AND 365` |
| `ClientService_due_rule` | both null, or both set with the same ranges |
| `ServiceCycle_period` | `sequence >= 1 AND ("periodEnd" IS NULL OR "periodEnd" >= "periodStart") AND "dueDate" >= "periodStart"` |
| `ServiceCycle_done` | `("status" = 'DONE') = ("completedOn" IS NOT NULL AND "completedById" IS NOT NULL)` |
| `ServiceCycle_skipped` | `("status" = 'SKIPPED') = ("skipReason" IS NOT NULL)` |
| `ServiceCycle_text` | `char_length("skipReason") <= 500`, `char_length("referenceNumber") <= 100`, `char_length("note") <= 2000` (nulls pass) |

**Data steps in the same migration** (one-off, logged as counts by the db-schema agent):

1. `ClientService.status = 'WAITING'` where its engagement is `PENDING`.
2. `nextPeriodStart = startDate` for every row whose status is `WAITING` or `ACTIVE`.
3. Existing `startDate` values are not realigned (Q4 applies to new services only).

After applying: `prisma migrate diff` must be empty apart from the known plan 20 B2 difference.

### 3.3 Migration `20261226090200_add_service_cycle_files` (Part B)

- `Attachment` gains `serviceCycleId String? @db.Uuid` (`onDelete: Restrict`), `@@index([serviceCycleId, createdAt])`.
- `Attachment_one_home` is replaced: the existing rule, plus "a file with `serviceCycleId` has no other link".

### 3.4 Seed

- `prisma/seed/catalog.ts`: starter due rules (Q3 table), written only for starter services that still have `0` and `0` and `createdById` null, so an edited service is never overwritten. Idempotent.
- `built-in-roles.ts`: no change. The matrix already reads "OWN on CLIENT_SERVICES means assigned services".
- `seed-dev-engagements.ts`: the dev client's services get the first active Service staff user (or the admin) as assignee. The dev seed is not run by the agents (as before).

## 4. API contract

All bodies are validated with `class-validator`; the envelope is `{ success, data }`. Dates are `YYYY-MM-DD` company dates (`@Matches(DATE_PATTERN)`). "Out of scope" is 404, never 403. List filters are comma lists (max 50), OR inside one filter, AND between filters, always ANDed with scope. Writes that change a row take `If-Match` with its quoted `updatedAt` (428 missing, 412 stale), as engagements do.

### 4.1 Routes (`server/src/client-services/`)

`ClientServicesController`:

| Method and path | Guard | Body / query | `data` |
| --- | --- | --- | --- |
| `GET /client-services` | `CLIENT_SERVICES view` | `ListClientServicesDto` | `{ items: ClientServiceItem[]; total; page; limit }` |
| `GET /client-services/assignee-options` | `CLIENT_SERVICES assign` | `?search&excludeId&limit` | `{ items: AssigneeOption[]; total; page; limit }` (existing `UsersService.assigneeOptions` with module `CLIENT_SERVICES`) |
| `GET /client-services/:id` | `CLIENT_SERVICES view` | none | `ClientServiceItem` |
| `POST /client-services` | `CLIENT_SERVICES create` | `AddClientServiceDto` | `ClientServiceItem` (201) |
| `PATCH /client-services/:id` | `CLIENT_SERVICES create` | `UpdateClientServiceDto`, `If-Match` | `ClientServiceItem` |
| `POST /client-services/:id/assign` | `CLIENT_SERVICES assign` | `AssignClientServiceDto`, `If-Match` | `ClientServiceItem` |
| `POST /client-services/:id/pause` | `CLIENT_SERVICES delete` | `EmptyBodyDto`, `If-Match` | `ClientServiceItem` |
| `POST /client-services/:id/resume` | `CLIENT_SERVICES create` | `ResumeClientServiceDto`, `If-Match` | `ClientServiceItem` |
| `POST /client-services/:id/end` | `CLIENT_SERVICES delete` | `EndClientServiceDto`, `If-Match` | `ClientServiceItem` |

`ServiceCyclesController`:

| Method and path | Guard | Body / query | `data` |
| --- | --- | --- | --- |
| `GET /service-cycles` | `CLIENT_SERVICES view` | `ListServiceCyclesDto` | `{ items: ServiceWorkCard[]; total; page; limit }` |
| `GET /service-cycles/board` | `CLIENT_SERVICES view` | `ServiceBoardDto` | `ServiceBoard` |
| `GET /service-cycles/summary` | `CLIENT_SERVICES view` | the list filters | `ServiceWorkSummary` |
| `GET /service-cycles/:id` | `CLIENT_SERVICES view` | none | `ServiceWorkDetail` |
| `GET /service-cycles/:id/history` | `CLIENT_SERVICES view` | `?cursor&limit` | `{ items: HistoryEntry[]; nextCursor }` (timeline shape, `AuditService.historySlice`) |
| `PATCH /service-cycles/:id/status` | `CLIENT_SERVICES edit` | `MoveServiceCycleDto`, `If-Match` | `ServiceWorkDetail` |
| `PATCH /service-cycles/:id` | `CLIENT_SERVICES edit` | `UpdateServiceCycleDto`, `If-Match` | `ServiceWorkDetail` |
| `POST /service-cycles/:id/assign` | `CLIENT_SERVICES assign` | `AssignServiceCycleDto`, `If-Match` | `ServiceWorkDetail` |
| `PATCH /service-cycles/:id/due-date` | `CLIENT_SERVICES assign` | `ChangeDueDateDto`, `If-Match` | `ServiceWorkDetail` |

Static paths (`board`, `summary`, `assignee-options`) are declared before `:id`.

**Scope for every route** (Q8): `ownerScope(user, CLIENT_SERVICES, 'assigneeId')` on `ServiceCycle.assigneeId` or `ClientService.assigneeId`. A client service with no assignee is visible only at Company scope. Client names are shown only when the account is in the reader's `ACCOUNTS` view scope (otherwise `client.name` is null and the UI says "A client you can't see"), as the deals board does.

Part B adds the five existing file routes under `/service-cycles/:id/attachments` (list, upload, download, rename, delete) with `CLIENT_SERVICES` `view` / `edit` / `view` / `edit` / `delete`.

Other modules (changed routes, same guards as today):

- `POST /deals/:dealId/engagement` and `PATCH /engagements/:id`: an `assigneeId` must be an active user whose role has `CLIENT_SERVICES` view and edit, and setting or changing one needs `CLIENT_SERVICES.assign` (400 field `services` otherwise). Unchanged otherwise.
- `POST /catalog/services` and `PATCH /catalog/services/:id`: optional `dueMonthsAfter`, `dueDaysAfter`.

### 4.2 DTOs

```ts
// client-services/dto
class ListClientServicesDto {
  page = 1; limit = 25;                 // @IsInt @Min(1); limit @Max(100)
  accountIds?: string[];                // comma list of uuids (the Services tab passes one)
  statuses?: ClientServiceStatus[];     // WAITING | ACTIVE | PAUSED | ENDED
  assigneeIds?: string[];               // uuids, or the literal 'none' for "Not assigned"
  serviceIds?: string[];
  sort?: 'service' | 'nextDue' | 'createdAt';  // default 'service'
  order?: 'asc' | 'desc';
}

class AddClientServiceDto {
  @IsUUID('4') accountId: string;       // the server picks the client's newest ACTIVE engagement (Q11)
  @IsUUID('4') serviceId: string;
  @IsEnum(BillingInterval) frequency: BillingInterval;
  @Matches(DATE_PATTERN) startDate: string;          // first day of the first period
  @IsUUID('4') assigneeId: string;                   // required here (Q7)
  @IsOptional() @IsInt() @Min(0) @Max(12) dueMonthsAfter?: number;   // both or neither
  @IsOptional() @IsInt() @Min(0) @Max(365) dueDaysAfter?: number;
}

class UpdateClientServiceDto {            // at least one field (400 "Change at least one field")
  @IsOptional() @IsEnum(BillingInterval) frequency?: BillingInterval;
  @IsOptional() @Matches(DATE_PATTERN) applyFrom?: string;  // required when frequency changes (Q12)
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(12) dueMonthsAfter?: number | null; // null = catalog rule
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(365) dueDaysAfter?: number | null;
}

class AssignClientServiceDto {
  @IsUUID('4') assigneeId: string;
  @IsBoolean() moveOpenWork: boolean;   // Q10: default true in the UI
}

class ResumeClientServiceDto { @Matches(DATE_PATTERN) continueFrom: string; }
class EndClientServiceDto   { @Matches(DATE_PATTERN) endDate: string; }

// service-cycles
class ListServiceCyclesDto {
  page = 1; limit = 25;
  search?: string;                      // @MaxLength(200): client name, service name, reference number
  statuses?: ServiceCycleStatus[];      // default: every status except SKIPPED
  due?: ('OVERDUE' | 'NEXT_7_DAYS' | 'NEXT_30_DAYS' | 'LATER')[];  // company dates; open work only
  assigneeIds?: string[];
  serviceIds?: string[];
  accountIds?: string[];
  clientServiceIds?: string[];          // the client service sheet's work list
  sort?: 'dueDate' | 'periodStart' | 'client' | 'service' | 'updatedAt';  // default 'dueDate' asc
  order?: 'asc' | 'desc';
}
class ServiceBoardDto {                 // the list filters without statuses/page/sort
  search?; due?; assigneeIds?; serviceIds?; accountIds?;
  limit = 25;                            // per column: 25, 50 or 100 (as the deals board)
}

class MoveServiceCycleDto {
  @IsEnum(ServiceCycleStatus) status: ServiceCycleStatus;
  @IsOptional() @Matches(DATE_PATTERN) completedOn?: string;        // DONE only; default company today; not after today
  @IsOptional() @IsString() @MaxLength(100) referenceNumber?: string; // DONE only, optional (Q1)
  @ValidateIf(o => o.status === 'SKIPPED') @IsString() @MinLength(1) @MaxLength(500) skipReason?: string;
}
class UpdateServiceCycleDto {            // at least one field
  @IsOptional() @ValidateIf((_, v) => v !== null) @MaxLength(2000) note?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @MaxLength(100) referenceNumber?: string | null;
}
class AssignServiceCycleDto { @IsUUID('4') assigneeId: string; }
class ChangeDueDateDto {
  @Matches(DATE_PATTERN) dueDate: string;            // on or after periodStart
  @IsString() @MinLength(1) @MaxLength(500) reason: string;   // kept in the audit row only
}
```

Strings are trimmed (`trimString`); an empty note or reference becomes null.

### 4.3 Response types (mirrored in `client/src/types/index.ts`)

```ts
type ServiceCycleStatus = 'NOT_STARTED' | 'WAITING_DOCUMENTS' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE' | 'SKIPPED';
type ClientServiceStatus = 'WAITING' | 'ACTIVE' | 'PAUSED' | 'ENDED';

type PersonRef = { id: string; name: string; isActive: boolean };

type ClientServiceItem = {
  id: string;
  client: { id: string; name: string | null };   // null outside ACCOUNTS scope
  service: { id: string; name: string; archived: boolean };
  frequency: BillingInterval;
  status: ClientServiceStatus;
  startDate: string; endDate: string | null; nextPeriodStart: string | null;
  dueRule: { monthsAfter: number; daysAfter: number; fromCatalog: boolean };
  assignee: PersonRef | null;
  openWork: number;                              // not DONE / SKIPPED
  nextDue: { id: string; dueDate: string; status: ServiceCycleStatus; overdue: boolean } | null;
  startedWorkUntil: string | null;               // latest periodStart of work that was started (Q12)
  updatedAt: string;                             // If-Match version
  actions: { change: boolean; assign: boolean; pause: boolean; resume: boolean; end: boolean };
};

type ServiceWorkCard = {
  id: string;
  status: ServiceCycleStatus;
  periodStart: string; periodEnd: string | null; frequency: BillingInterval;
  dueDate: string; overdue: boolean; dueSetByHand: boolean;
  service: { id: string; name: string };
  client: { id: string; name: string | null };
  assignee: PersonRef;
  referenceNumber: string | null;
  hasNote: boolean;
  serviceStatus: ClientServiceStatus;            // shows "Service paused" / "Service ended" on the card
  updatedAt: string;
  actions: { move: boolean; assign: boolean; changeDue: boolean };
};

type ServiceBoard = {
  columns: { status: Exclude<ServiceCycleStatus, 'SKIPPED'>; total: number; items: ServiceWorkCard[] }[];
  // DONE holds work completed in the last SERVICE_BOARD_DONE_DAYS (30) days only.
};

type ServiceWorkDetail = ServiceWorkCard & {
  clientServiceId: string;
  completedOn: string | null; completedBy: { id: string; name: string } | null;
  skipReason: string | null;
  note: string | null;
  statusChangedAt: string; createdAt: string;
};

type ServiceWorkSummary = {
  overdue: number; dueNext7Days: number; open: number;
  servicesWithoutAssignee: number | null;        // null unless the reader has CLIENT_SERVICES assign at Company scope
};
```

### 4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| Missing, other company, or out of scope | 404 | "Service not found" / "Work not found" |
| Missing capability | 403 | generic forbidden (guard) |
| `If-Match` missing / stale | 428 / 412 | "Reload and try again" / "Someone changed this. Reload and try again" |
| Add: the client has no active engagement | 409 | "This client starts with its first payment. Add services from Change setup until then" |
| Add: the service is already on that engagement | 409 | "This client already has this service. Resume it instead" |
| Add or update: catalog service archived | 400 field `serviceId` | "This service is no longer offered" |
| Assignee not active, or role without CLIENT_SERVICES view and edit, or outside the reader's scope | 400 field `assigneeId` | "Choose someone who works on client services" |
| Due rule half set | 400 field `dueDaysAfter` | "Set both months and days, or neither" |
| Frequency change without `applyFrom` | 400 field `applyFrom` | "Choose when the change starts" |
| `applyFrom` on or before started work | 409 | "Work has started up to {period}. Choose a later date" |
| Pause or resume a one-time service; pause when not ACTIVE; resume when not PAUSED/ENDED | 409 | "This service cannot be paused" / "This service is not paused or ended" |
| `continueFrom` before `nextPeriodStart` | 400 field `continueFrom` | "Choose a date after the last planned work" |
| `endDate` before the service start, or more than 365 days ahead | 400 field `endDate` | "Choose a date between the start and a year from today" |
| Any change while `WAITING` other than assign and due rule | 409 | "Change this from the client setup until the first payment" |
| Move to the status it already has | 409 | "Already {status}" |
| `completedOn` after today, `referenceNumber` or `completedOn` on a non-DONE move | 400 field | "Enter a date up to today" / "Only for Done" |
| `dueDate` before the period starts | 400 field `dueDate` | "The due date must be on or after the period starts" |

## 5. Service rules

### 5.1 Pieces

| Piece | Job |
| --- | --- |
| `client-services/client-services.module.ts` | Imports `CatalogModule`, `UsersModule`, `AccountsModule` (access only), `AuditModule`. Registers the catalog usage counter (existing). Exports `ClientServicesService` |
| `client-services.service.ts` | Existing `replaceWithin`, `listFor`, `moveDatesWithin`, `currentWithin`; new `startWithin`, `generateFor`, add, update, assign, pause, resume, end; list and detail |
| `service-cycles.service.ts` | Board, list, summary, detail, history, status move, note and reference, assign, due date |
| `service-cycle-rules.ts` (pure) | Periods per frequency, `dueDateOf`, `periodsToGenerate`, `periodContaining`, `isTouched`, allowed moves |
| `service-cycle-views.ts` (pure) | Rows to cards and details, hiding client names out of `ACCOUNTS` scope, `actions` |
| `service-cycle-job.service.ts` | Hourly timer (5.5) |
| `billing/activation.service.ts` | Calls `ClientServicesService.startWithin` in the activation transaction (5.4) |
| `billing/cycle-generator.service.ts` | Its `onActivated` callback also calls `ClientServicesService.generateFor(engagementId)` after the commit (the registry holds one callback, so billing's existing one does both) |
| `catalog` | Due rule fields on service DTOs, views and the form; `version` rises as for any edit |
| `users` | `assigneeOptions` accepts module `CLIENT_SERVICES` (today it takes `HandoverEntity` values) |

Billing imports client-services (as today); client-services never imports billing. Client-services reads `ClientService` and `ServiceCycle` only; account visibility comes from `AccountsService.viewWhere(user)`; users from `UsersService`.

### 5.2 Who may do what (Q8, Q9)

| Action | Capability | Default roles |
| --- | --- | --- |
| See services and work | `CLIENT_SERVICES.view`, assignee in scope | Super Admin, Admin (Company); Manager (Team); Sales and Service staff (Own = assigned to them) |
| Work a piece of work: move status, Done, Skip, reopen, note, reference | `edit` | Admin, Manager (team's), Service staff (own) |
| Reassign a service or one piece of work; change one due date | `assign` | Admin, Manager (within team) |
| Add a service, resume it, change how often / first period / due rule | `create` | Admin |
| Pause or end a service | `delete` | Admin |
| Due rule of a catalog service | `CATALOG.edit` (existing) | Admin |

- The new assignee must be an active user whose role has `CLIENT_SERVICES` view and edit, and inside the assigner's `CLIENT_SERVICES` scope (the existing `assigneeOptions` rule). Locked with `UsersService.lockActiveForWork`.
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." Every query carries `companyId` from the user and the assignee scope; filters are ANDed with it.
- "Never loosen a permission or scope check": no seeded role gains a capability. The setup wizard now needs `CLIENT_SERVICES.assign` to set an assignee (a tightening).

### 5.3 Rules for dates (pure, `service-cycle-rules.ts`)

- **Periods.** Recurring: the first period starts on `startDate`; `periodEnd = periodEndOf(start, frequency)` (`sales-documents/period.ts`); the next starts `dayAfter(periodEnd)`. One-time: one piece of work, `periodStart = startDate`, `periodEnd = null`.
- **Default first period for a new service (Q4).** Recurring: the first day of the month that holds the engagement's start date. One-time: the engagement's start date. The setup (`replaceWithin`, `moveDatesWithin`) and Add use this default; Add lets the person change it.
- **Due date (Q3).** `dueDateOf(periodEnd ?? periodStart, months, days)`: add `months` calendar months, clamped to the last day of a short month (31 Dec + 9 months = 30 Sep), then add `days`. The rule is the client override when set, else the catalog service's.
- **When work appears (Q5).** Generate while `nextPeriodStart <= company today + SERVICE_CYCLE_LEAD_DAYS (30)` and (`endDate` null or `nextPeriodStart <= endDate`). Missed periods since the start are generated too (staff skip what is not needed); at most `SERVICE_CYCLES_PER_RUN_MAX` (24) per service per run.
- **Touched work** = status not `NOT_STARTED`, or a note, a reference number, `dueSetByHand`, or (Part B) a file. Untouched work may be removed by the rules below; touched work never is.
- **`periodContaining(anchor, frequency, date)`** steps from `anchor` to the period start that holds `date` (for resume).

### 5.4 Start and generation

- **Start.** `ActivationService.activateWithin` (feature 22, the payment transaction) calls `ClientServicesService.startWithin(tx, companyId, engagementId)`: `WAITING → ACTIVE` for that engagement's services; `nextPeriodStart` already equals `startDate`. Audit: none (the engagement's activation is the event). After the commit, billing's `onActivated` callback runs `generateFor(engagementId)` without awaiting.
- **`generateFor(clientServiceId | engagementId)`**: one transaction per client service, `DEFAULT_TX_OPTIONS`, one retry on deadlock. Lock the `ClientService` row `FOR UPDATE`; skip unless `status = ACTIVE` and `assigneeId` is set (Q7); compute `periodsToGenerate`; `createMany(skipDuplicates)` with `assigneeId`, `accountId`, `serviceId` copied, `sequence` continuing from the highest; set `nextPeriodStart` to the day after the last new period (null after a one-time piece). "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles": it only inserts, idempotent on `(clientServiceId, periodStart)` and `(clientServiceId, sequence)`.
- No audit row per generated piece; log `[client-services:generate] service=<id> created=<n>`.
- When `endDate` is in the past and nothing more can be generated, the same transaction sets `status = ENDED`, `endedAt = now()`, `nextPeriodStart = null`.

### 5.5 The job

`ServiceCycleJobService`, a plain `unref`'d timer in the pattern of `BillingJobService`: first run after `SERVICE_JOB_FIRST_RUN_MS` (45 s, so it does not start with billing's), then every `SERVICE_JOB_INTERVAL_MS` (60 min), one run at a time, stopped on shutdown, never in tests. Each run asks for at most `SERVICE_JOB_BATCH` (50) client services with `status = 'ACTIVE' AND "assigneeId" IS NOT NULL AND "nextPeriodStart" <= CURRENT_DATE + 31` (or an `endDate` in the past), ordered by `nextPeriodStart, id`, with a cursor across runs like billing's, and calls `generateFor` on each. Logs carry counts and ids only.

### 5.6 Status workflow (Q1, Q2)

- Any open status may move to any other status, in any order, by someone with `edit` on that work. Board drag and the card menu use the same route.
- **To DONE**: `completedOn` (default company today, not after today), `completedById` = the user, optional `referenceNumber`.
- **To SKIPPED**: `skipReason` required.
- **Reopen** (from DONE or SKIPPED to an open status): clears `completedOn`, `completedById`, `skipReason`; keeps the reference number.
- Every move sets `statusChangedAt = now()`. Under a lock on the work row (`FOR UPDATE`) with the `If-Match` check, as lead quick status changes.
- A paused or ended service does not block moves on its existing work.

### 5.7 Reassigning (Q10)

- **A service**: lock the `ClientService` row, then its open work rows; set `ClientService.assigneeId`; with `moveOpenWork` also every open piece of work (not DONE/SKIPPED) of that service, whoever holds it now. A service that had no assignee gets its work generated after the commit (`generateFor`).
- **One piece of work**: only that row; the service keeps its assignee, so later work still goes to the service's person.
- Allowed while `WAITING` too (the setup's assignee can be fixed before the first payment).

### 5.8 Changing a service (Q11, Q12)

All under the `ClientService` row lock, then its work rows, with `If-Match`. While `WAITING`, only assign and due rule changes are allowed here; the rest goes through Change setup (feature 21), which keeps working as built.

- **Due rule** (`dueMonthsAfter`/`dueDaysAfter`, null = back to the catalog rule): recompute `dueDate` of open work with `dueSetByHand = false`. Done and skipped work keep their dates.
- **How often / first period** (`frequency` with `applyFrom`): `applyFrom` must be after `startedWorkUntil` (the latest period start of touched work). Delete untouched work whose `periodStart >= applyFrom`; set `frequency`, `nextPeriodStart = applyFrom` (and `startDate = applyFrom` when no work is left); generate after the commit. "Changing an engagement or service regenerates only future cycles that are unpaid and have no issued document": for work, only untouched work from the chosen date is replaced.
- **Pause** (recurring only, ACTIVE): `status = PAUSED`, `pausedAt`. No new work. Open work stays on the board with a "Service paused" note on the card.
- **Resume** (PAUSED or ENDED, recurring): `continueFrom` on or after `nextPeriodStart`; `nextPeriodStart = periodContaining(current anchor, frequency, continueFrom)`; periods in the gap are never made. From ENDED it also clears `endDate` and `endedAt`. `status = ACTIVE`, `pausedAt = null`.
- **End** (`endDate`): untouched work whose `periodStart > endDate` is deleted; touched work is kept. `endDate` today or earlier → `ENDED` now, `nextPeriodStart = null`; a later date → stays `ACTIVE` until the job ends it (5.4). One-time service: its untouched piece is deleted; started work stays.
- **Add** (after activation): the client must be in the reader's `ACCOUNTS` view scope; the client's newest `ACTIVE` engagement takes the service (Q11). The `ClientService` row is created `ACTIVE`, `nextPeriodStart = startDate`, then `generateFor` runs after the commit.

  Reading the engagement: client-services may not read billing's tables. Billing registers an `EngagementLookup` port (`client-services/engagement-lookup.registry.ts`, the pattern of `FirstCycleLookup`) with one method, `activeForAccountWithin(tx, companyId, accountId) → { engagementId, endDate } | null`, which locks the engagement row `FOR SHARE`. With no handler it answers null (409).

- A catalog service that is later archived keeps running for existing clients; it cannot be added to new ones.

### 5.9 Changing one due date

`PATCH /service-cycles/:id/due-date`: open work only (409 otherwise), `dueDate >= periodStart`, sets `dueSetByHand = true`. The reason goes into the audit row only. This is how a tax authority extension is recorded.

### 5.10 Locks and order

Lock order everywhere: **engagement (billing, when involved) → client service → work rows by id**. Activation already holds the engagement lock when it calls `startWithin`. The job and every client-services write lock the client service first. Work-only writes (move, note, assign one, due date) lock only the work row. Deadlocks retry once, as elsewhere.

### 5.11 Invariants that apply

- "Controllers contain no Prisma calls and no business logic." / "`PrismaService` is the only way modules touch the database." / "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." (pause uses `EmptyBodyDto`.)
- "Every service method that touches owned records takes the current user and applies company + permission scope" (5.2).
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion": work explicitly allows deleting untouched work when a service is ended or changed (5.8); touched work is never deleted, and the database refuses to delete a client service that has work (`Restrict`).
- "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles." (5.4)
- "Every scheduled/BullMQ processor is idempotent and safe to run twice" (code-standards); row claims under row locks; never started in tests.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Engagement facts through the `EngagementLookup` port; activation through a direct call from billing into client-services; accounts through `AccountsService.viewWhere`.
- "Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`": `Account` undo facts count service work in `otherRecords` (undo is already refused while an engagement exists).
- "Job logs carry counts, ids and reasons only." Notes, reasons and reference numbers never go into logs.
- "Money uses `Decimal`": no money in this feature.

### 5.12 Domain events

None emitted or consumed (as plans 17 and 21 to 23): activation calls `startWithin` inside the payment transaction, and generation runs after the commit and from the job. Architecture's `service-cycle.created` / `service-cycle.due-changed` are replaced by the change feed below.

### 5.13 Hooks left for feature 25 (service reminders)

- Everything a reminder needs is on the `ServiceCycle` row: `status`, `dueDate`, `assigneeId`, `accountId`, `serviceId` (for a per-service rule filter), `statusChangedAt` (for document requests while `WAITING_DOCUMENTS`). `ServiceCycle` and `ClientService` are indexed on `(companyId, updatedAt)` for the change feed; every write in this feature changes `updatedAt` of the rows it touches.
- Feature 25 adds `ReminderEvent.serviceCycleId`, the `SERVICE_DUE` / `SERVICE_OVERDUE` / `DOCUMENT_REQUEST` subjects and a resolver in `client-services/`; nothing in 24 has to change for it.
- `pauseAllWithin(tx, companyId, engagementId)` and `endAllWithin(tx, companyId, engagementId, endDate)` exist (unit-tested, unused) for the later engagement pause/end flow.

### 5.14 Audit

`AuditEntity` `CLIENT_SERVICE` and `SERVICE_CYCLE`; actions added to the action types, entity map and `AUDIT_FIELD_ALLOW_LIST` (format `^[a-z]+\.[a-z_]+$`):

| Action | Payload (approved fields only) |
| --- | --- |
| `clientservice.created` | `after`: `accountId`, `engagementId`, `serviceId`, `frequency`, `startDate`, `assigneeId`, due rule |
| `clientservice.updated` | changed `frequency`, `applyFrom`, due rule |
| `clientservice.assigned` | `assigneeId` before/after, `movedWork` count |
| `clientservice.paused` / `.resumed` / `.ended` | `continueFrom` / `endDate`, `removedWork` count |
| `servicecycle.status_changed` | `status` before/after, `completedOn`, `referenceNumber`, `skipReason` |
| `servicecycle.updated` | `referenceNumber` before/after, `noteChanged: true` (never the note text) |
| `servicecycle.assigned` | `assigneeId` before/after |
| `servicecycle.due_changed` | `dueDate` before/after, `reason` |
| `service.updated` (existing) | adds `dueMonthsAfter`, `dueDaysAfter` |

Written in the same transaction as the change, with the user as actor. Generation and the job's automatic end write none. The work sheet's History reads these through `AuditService.historySlice`.

### 5.15 Constants (`server/src/common/constants.ts`)

`SERVICE_CYCLE_LEAD_DAYS = 30`, `SERVICE_CYCLES_PER_RUN_MAX = 24`, `SERVICE_JOB_FIRST_RUN_MS = 45_000`, `SERVICE_JOB_INTERVAL_MS = 3_600_000`, `SERVICE_JOB_BATCH = 50`, `SERVICE_BOARD_DONE_DAYS = 30`, `SERVICE_NOTE_MAX = 2000`, `SERVICE_REFERENCE_MAX = 100`, `SERVICE_REASON_MAX = 500`, `SERVICE_DUE_MONTHS_MAX = 12`, `SERVICE_DUE_DAYS_MAX = 365`. No new dependency and no new environment variable.

## 6. Frontend contract

Paths are under `client/src/`. UI direction (developer, 2026-12-22): calm, one blue for actions, greys elsewhere, colour only for meaning; rounded, generous padding, few lines; `ButtonGroup` for related header actions; 40 px controls and 44 px targets on phones; dense full-width lists on desktop; solid status badges with white text.

### 6.1 RTK Query (`store/api/clientServicesApi.ts`, mirrors `server/src/client-services/`)

| Endpoint | Kind | Tags |
| --- | --- | --- |
| `listClientServices(params)` | query | provides `{ ClientService, 'LIST' }`, `{ ClientService, id }` per row |
| `getClientService(id)` | query | `{ ClientService, id }` |
| `clientServiceAssigneeOptions(params)` | query | none (short-lived picker) |
| `addClientService(body)` | mutation | invalidates `{ ClientService, 'LIST' }`, `{ ServiceCycle, 'LIST' }`, `{ ServiceCycle, 'BOARD' }`, `{ Engagement, 'ACCOUNT-'+accountId }` |
| `updateClientService`, `assignClientService`, `pauseClientService`, `resumeClientService`, `endClientService` (`If-Match`) | mutation | `{ ClientService, id }`, `{ ClientService, 'LIST' }`, `{ ServiceCycle, 'LIST' }`, `{ ServiceCycle, 'BOARD' }`, `{ Engagement, 'ACCOUNT-'+accountId }` |
| `listServiceCycles(params)` | query | `{ ServiceCycle, 'LIST' }`, `{ ServiceCycle, id }` per row |
| `getServiceBoard(params)` | query | `{ ServiceCycle, 'BOARD' }`, `{ ServiceCycle, id }` per card |
| `getServiceWorkSummary(params)` | query | `{ ServiceCycle, 'SUMMARY' }` |
| `getServiceCycle(id)`, `getServiceCycleHistory({ id, cursor })` | query | `{ ServiceCycle, id }` |
| `moveServiceCycle` | mutation, optimistic on the board (`onQueryStarted` + `updateQueryData`, `patchResult.undo()` on error) | `{ ServiceCycle, id }`, `LIST`, `BOARD`, `SUMMARY`, `{ ClientService, clientServiceId }` |
| `updateServiceCycle`, `assignServiceCycle`, `changeServiceCycleDue` | mutation | `{ ServiceCycle, id }`, `LIST`, `BOARD`, `SUMMARY`, `{ ClientService, clientServiceId }` |

Changed: `catalogApi` service mutations unchanged in tags; `billingApi.onboardClient` / `updateEngagement` also invalidate `{ ClientService, 'LIST' }`; the payment mutations that can activate a client also invalidate `{ ClientService, 'LIST' }` and `{ ServiceCycle, 'BOARD' }`. Tag types `ClientService` and `ServiceCycle` already exist. 412 shows "Someone changed this. Reload" with **Reload**.

### 6.2 Routes and navigation

- `app/(protected)/services/page.tsx` → `ServicesManagement`. No detail route: work opens in a sheet (`?work=<id>` in the URL so a link can open it).
- `lib/navigation.ts`: **Services** after Billing, `href: '/services'`, an unused Hugeicons task icon, `tone: 'green'`, `requires: { module: 'CLIENT_SERVICES', action: 'view' }`; `PAGE_META` title "Services". Phone: in the Menu drawer (ui-rules), unless Q17 says otherwise.

### 6.3 Components

New (registered in `ui-registry.md` when built):

| Component | File | Notes |
| --- | --- | --- |
| `ServicesManagement` | `components/services/ServicesManagement.tsx` | `ListPageLayout` + `ListToolbar` (search, refresh, Filters, `LayoutToggle` Board / List with `useStoredLayout`; no primary action). `ServiceWorkSummaryLine` under the toolbar. Filters (`MultiFilterSelect`, URL state, `ActiveFilterChips`): **Who does it** (`OwnerFilterSelect` with "Me" and "Not assigned"; default "Me" for Own scope, all for others, as ui-rules), **Service**, **Client**, **Due** (Overdue, Next 7 days, Next 30 days, Later), **Status** (list only; Skipped included there) |
| `ServiceWorkSummaryLine` | `components/services/ServiceWorkSummaryLine.tsx` | One calm line: "4 overdue · 9 due in the next 7 days · 31 open"; "2 services have no one assigned" as a link to the client services list filter, only when not null. Overdue count in destructive text with an icon |
| `ServiceBoard`, `ServiceBoardColumn`, `ServiceBoardCard`, `useServiceBoard` | `components/services/…`, `hooks/useServiceBoard.ts` | The deals board pattern: one `DndContext` with `DragOverlay`, `pointerWithin`, `useBoardMoves`, one `GET /service-cycles/board` for all columns, Show more 25 → 50 → 100. Columns Not started, Waiting for documents, In progress, In review, Done ("Done in the last 30 days"). Drop on Done opens `FinishWorkDialog`; the card waits until it saves (the Junk pattern). Dragging only with `actions.move`. Card: service name `font-medium` (stretched link opening the sheet), period label, client name (or italic "A client you can't see"), `ServiceDueBadge`, assignee avatar initials + name, "Service paused" caption when so; card menu: Move to…, Skip…, Reassign…, Change due date… (per `actions`) — the keyboard path. `service-board.css` copies `deal-board.css` |
| `ServiceCycleTable` | `components/services/ServiceCycleTable.tsx` | List view: Service, Period, Client, Due (`ServiceDueBadge`), Status (`ServiceCycleStatusBadge`), Who does it, Reference. Dense `h-10` rows, `SortHead` on Due, Period, Client, Service; row click opens the sheet; `ListPagination` |
| `ServiceCycleStatusBadge` | `components/services/ServiceCycleStatusBadge.tsx` | Solid, white text, icon + label (config in `lib/service-work.ts`, Q16): Not started (outline grey), Waiting for documents (`bg-lead-atc`, amber), In progress (`bg-stage-open`, blue), In review (`bg-lead-contacted`, violet), Done (`bg-stage-won`, green), Skipped (`bg-lead-junk`, grey) |
| `ServiceDueBadge` | `components/services/ServiceDueBadge.tsx` | `due-*` tokens as `FollowUpDateBadge`: Overdue (`bg-due-overdue`, alert icon, "Overdue · 28 Apr"), Due today (`bg-due-today`), Done/Skipped show the date plain; later dates as a neutral secondary badge. Uses `useCompanyToday` |
| `ServiceWorkSheet` | `components/services/ServiceWorkSheet.tsx` | Right `Sheet` (full width on phones): title service + period, client link, `ServiceCycleStatusBadge`, status `OptionSelect` (the non-drag path), Due (with **Change** when allowed), Who does it (with **Reassign**), Period, Reference number (inline edit), Note (`Textarea`, saves on **Save note**), Done/Skipped facts, History list (`HistoryEntry`), Part B: `RecordFiles` inside `RecordFileDrop`. Header actions in a `ButtonGroup`: **Mark done**, **Skip** |
| `FinishWorkDialog` | `components/services/FinishWorkDialog.tsx` | Done on (`DatePicker`, default today), Reference number (optional, "For example the filing acknowledgement") |
| `SkipWorkDialog` | `components/services/SkipWorkDialog.tsx` | Reason (required `Textarea`), confirm **Skip** |
| `ChangeDueDateDialog` | `components/services/ChangeDueDateDialog.tsx` | New due date (`DatePicker`), Reason (required) |
| `ReassignWorkDialog` | `components/services/ReassignWorkDialog.tsx` | `PersonSelect` over `clientServiceAssigneeOptions`; for a service, the `Checkbox` "Also move N open items" (checked) |
| `ClientServicesTab` | `components/clients/ClientServicesTab.tsx` | Client page tab: dense `divide-y` list (no table frame on phones): service name, how often, Who does it (or "Not assigned" in warning text with **Assign**), status (`ClientServiceStatusBadge`), next due (`ServiceDueBadge`); row menu per `actions`; **Add service** primary button (create, when an active engagement exists). Row click opens `ClientServiceSheet`. While waiting for the first payment: a muted line "Services start with the first payment" |
| `ClientServiceStatusBadge` | `components/services/ClientServiceStatusBadge.tsx` | Starts with first payment (outline, clock), Active (no badge shown in lists; label only in the sheet), Paused (secondary), Ended (outline muted) |
| `ClientServiceSheet` | `components/services/ClientServiceSheet.tsx` | Settings (how often, first period, due rule "28 days after the period ends", from catalog or "Set for this client"), Who does it, the service's work list (`ServiceCycleTable` compact, `clientServiceIds` filter), actions in a `ButtonGroup`: **Change**, **Reassign**, **Pause** / **Resume**, **End** |
| `ClientServiceFormDialog` | `components/services/ClientServiceFormDialog.tsx` | Add and Change: Service (`CatalogItemPicker`, services only; read-only on Change), How often (`OptionSelect`), First period starts (`DatePicker`) or "Changes start from" (`applyFrom`, Change only), Due (months and days `Input type=number`, "Use the catalog rule" `Switch`), Who does it (`PersonSelect`, Add only). Shows "First work: Jan–Mar 2027, due 28 Apr 2027" live |
| `EndServiceDialog`, `ResumeServiceDialog`, `PauseServiceDialog` | `components/services/…` | `AlertDialog`s: end date (default today) and "N planned items not started will be removed; started work stays"; resume "Continue from" date; pause plain confirm |
| `lib/service-work.ts` | | Status labels, badge config, `servicePeriodLabel` ("Jan 2027", "Jan–Mar 2027", "2027" or "Feb 2027–Jan 2028", "One-time"), due rule text |

Changed:

- `ClientDetailView.tsx`: tabs **Overview, Billing, Services, Engagement**; Services shown with `CLIENT_SERVICES.view` (`PermissionGate`), independent of `canViewEngagements`, so Service staff see Overview and Services.
- `OnboardingServicesStep.tsx`: "Who does it" uses `PersonSelect` over `clientServiceAssigneeOptions`, shown only with `CLIENT_SERVICES.assign`; helper text "Work is planned only for services with someone assigned".
- `EngagementPanel.tsx`: service status `WAITING` shows "Starts with first payment".
- `ServiceFormDialog.tsx` (Settings > Services): **Due after the period ends**: months and days, with the plain sentence preview.

shadcn primitives: none to install (`button-group`, `sheet`, `alert-dialog`, `checkbox`, `textarea`, `switch`, `tabs`, `badge`, `combobox`, `popover`, `calendar` are installed). `components/ui/*` is not edited.

### 6.4 States, access and phones

- Board: 5 skeleton columns while loading; a column error `role="alert"` with **Retry**; "No work here" in an empty column; with no work at all: "No service work yet. Work appears once a client's first payment is recorded and their services have someone assigned." With filters: "No work matches these filters" + **Clear filters**. Past 100: "Showing the first 100 of N".
- List and Services tab: `Skeleton` rows (`aria-label="Loading services"`), destructive `Alert` with **Retry**, empty states as above.
- Sheet: skeleton; 404 → "This work is not available" with Close; 412 → reload prompt.
- `PermissionGate` (presentation only; the server decides): nav item and page (CLIENT_SERVICES view), drag and status controls (`actions.move`), Reassign / Change due date (`actions.assign` / `actions.changeDue`), Add service / Change / Resume (create), Pause / End (delete).
- Phones (below `md`): board columns `w-[min(18rem,85vw)]` with snap; the toolbar keeps search and Filters, the layout toggle moves into the Filters panel; sheets and dialogs full width; every button, menu item and card menu trigger is at least 44 px tall; dates use the native input (`DatePicker`); the Services tab rows stack name over details.
- Accessibility: drag announcements use service and column names, never ids; status colour always paired with text and icon; overdue has an icon.

## 7. Tests

Lean testing (developer decision): agents write pure unit specs with their code; no `test-writer` run; DB and e2e tests go to the combined test pass.

**Unit specs (with the code)**

- `service-cycle-rules.spec.ts`: monthly, quarterly, yearly and one-time periods; 31 Jan start; default first period (1st of the month; one-time = start date); due rule (0/0 = period end; 0 m 28 d; 31 Dec + 9 m = 30 Sep; 31 Jan + 1 m = 28/29 Feb; one-time from the start); generation window (30 days, missed periods, `endDate`, cap 24, nothing without assignee, nothing unless ACTIVE); `periodContaining`; `isTouched`; allowed moves and required fields per target status.
- `service-cycle-views.spec.ts`: client name hidden out of `ACCOUNTS` scope; `actions` per capability; overdue from company today; Done column window.
- DTO specs: half due rule refused, `applyFrom` required with frequency, `skipReason` required for SKIPPED, `completedOn` / `referenceNumber` refused on non-DONE moves, no unknown fields.
- Guard metadata spec: each route carries exactly the `@RequirePermission` of 4.1.
- `activation.service.spec.ts` (extended): activation calls `startWithin` once, inside the transaction.
- `client-services.service.spec.ts` (mocks): end deletes only untouched later work; change keeps touched work and refuses `applyFrom` on or before it; reassign with and without `moveOpenWork`; resume never fills the gap.
- Catalog: due rule fields in create/update and the `service.updated` audit payload.

**Rolled-back dev DB run (orchestrator)**

- Per built-in role on the same data: Super Admin and Admin do everything (200/201). Manager: sees team work, moves and reassigns within the team (200), 403 on add/pause/end, 404 on work assigned outside the team. Sales: 200 on lists (only work assigned to them, normally empty), 403 on moves. Service staff: sees and moves own work (200), 404 on someone else's work, 403 on reassign, due date, add, pause, end. A custom role with `CLIENT_SERVICES` Company view and no `ACCOUNTS` view gets null client names. Other-company ids → 404.
- Invariants: recording the first payment turns the services ACTIVE and makes work in the same run; a second job run inserts nothing; an unassigned service gets no work until assigned; the CHECKs refuse DONE without `completedOn` and SKIPPED without a reason; deleting a client service with work is refused by the database; ending removes only untouched later work; row counts unchanged after rollback.

**Deferred to the combined test pass**: `test:db` and e2e for client services and work; every route per built-in role and scope (Own / Team / Company) with real users; the job on two servers; concurrent moves, reassign against generation, end against a move; a few thousand work items on the board.

**Manual test** (build-plan 24: "Assign services to clients, generate cycles, `/services` board, status workflow"):

1. Settings > Services: VAT return filing shows "Due 28 days after the period ends". Change Corporate tax return to 9 months 0 days.
2. Set up a client with Accounting and bookkeeping (monthly) and VAT return filing (quarterly), assigning a Service staff user to both. Before payment, the client's Services tab says "Services start with the first payment" and `/services` shows nothing for it.
3. Record the first payment. Within a minute the Services tab shows both services with their next due dates; `/services` shows this month's bookkeeping and this quarter's VAT return in Not started, the VAT return due 28 days after the quarter ends.
4. Sign in as the Service staff user: only their work shows. Drag the bookkeeping card to In progress, then to Done: the dialog asks for the date and an optional reference; the card lands in Done.
5. Open the VAT return: add a note, move it to Waiting for documents with the card menu (no drag), then reopen the Done bookkeeping back to In review. History lists each step with who and when.
6. As Service staff, try Reassign and Change due date: not offered; the API answers 403.
7. As Admin: change the VAT return's due date with a reason (an extension); reassign the VAT service to another person with "Also move open items" checked; both cards change hands.
8. Add Corporate tax return to the client with a first period of 1 Jan; its work is due 30 Sep of the next year.
9. Pause bookkeeping: no new months appear; its open card says "Service paused". Resume from next month: the paused months are not created.
10. End the VAT service from today: planned untouched work disappears; started work stays.
11. Set up another client without an assignee: `/services` shows "1 service has no one assigned"; assign it and its work appears.
12. Filters: Who does it, Service, Client, Due = Overdue; the list view with Status = Skipped after skipping one item with a reason.
13. Phone at 390 px: columns snap sideways, cards open the sheet full screen, the status select works without dragging, dates are native, buttons are easy to tap.
14. Part B (after A is accepted): attach a PDF to a piece of work, download it, rename it; Service staff can upload on their own work only.

## 8. Work split

1. `db-schema`: migrations 3.1 and 3.2, Prisma schema, seed changes 3.4; apply with `migrate deploy`; the data step counts; constraint checks in a rolled-back run; `migrate diff` result.
2. Then in parallel, once section 9 is answered (sections 3 to 6 are complete for the recommended answers):
   - `backend-api`: `client-services` module (both controllers, services, rules, views, job, port), the billing activation and generator hook, the setup assignee check, catalog due rule fields, `UsersService.assigneeOptions` module widening, audit types; unit specs of section 7.
   - `frontend-ui`: `clientServicesApi.ts`, types, `/services` route and nav, the components of 6.3, the client Services tab, the wizard and catalog form changes.
3. Orchestrator: the rolled-back DB run and a browser pass (desktop and 390 px).
4. `invariant-reviewer` on the diff.
5. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md`, and the CLAUDE.md rows the developer accepts.
6. Part B after the developer has seen Part A: `db-schema` (3.3), then `backend-api` (attachments home for work) and `frontend-ui` (Files card in the sheet) in parallel, reviewer, docs.

No `test-writer` run (lean testing).

## 9. Open questions

### For the developer (plain words, each with a recommended answer)

1. **Which steps does a piece of work go through?** Recommended: Not started → Waiting for documents → In progress → In review → Done, plus Skipped (not needed this time, with a reason). Steps can be moved in any order. Done asks for the date and an optional reference number (for example the tax authority's acknowledgement). "Overdue" is not a step; it is a red flag on anything past its due date. (Other choice: add a separate "Filed" step before Done, for filings that wait for an acknowledgement.)
2. **Must someone else check work in "In review"?** Recommended: no rule for now; anyone who may work on it can move it to Done. The step is there so the team can see what waits for a check.
3. **How is each due date worked out?** Recommended: each catalog service has a rule "due N months and N days after the period ends" (one-time work: after it starts), which a client can override. Suggested starter values, to confirm with the firm's accountants: Accounting and bookkeeping 15 days; VAT return filing 28 days; Payroll and WPS 0 days (end of the month); Corporate tax return 9 months; Financial statements 3 months; Audit support 6 months; Transfer pricing documentation 9 months; one-time registrations (VAT, corporate tax, AML) 14 days after they start.
4. **When does a recurring service's first period start?** Recommended: on the 1st of the month in which the client starts (bookkeeping for January is January, not 15 Jan to 14 Feb). An admin can change it per client, for example to 1 Feb for a client whose VAT quarters run Feb–Apr. Existing set-ups keep their dates.
5. **How early does work appear, and is missed work created?** Recommended: 30 days before its period starts, as for bills. If a service starts in the past, the missed periods are created too, and staff skip those not needed.
6. **When does service work start?** Recommended: when the first payment is recorded (the client becomes Active). Before that the Services tab says "Services start with the first payment".
7. **Must every service have someone assigned?** Recommended: work is only planned for services with someone assigned, so every deadline has a person. A service without one shows "Not assigned", and the Services page tells admins how many there are. The setup's "Who does it" list now shows only people whose role can work on client services.
8. **Who sees which work?** Recommended: Service staff and Sales see only work assigned to them, Managers their team's, Admins everything (the existing "Client services" role settings). A salesperson does not automatically see the services of their own clients; you can widen that in Settings > Roles.
9. **Who may do what?** Recommended: doing the work (moving steps, notes, reference) needs "Client services: Edit"; reassigning and changing one due date needs "Assign" (Admins and Managers); adding, changing or resuming a service needs "Add"; pausing or ending one needs "Delete" (both Admins only by default).
10. **When a service is reassigned, does its open work move too?** Recommended: yes by default, with a tick box to keep open work with the current person. One piece of work can also be given to someone else on its own (for example while someone is on leave).
11. **Adding, pausing, ending and resuming services.** Recommended: after the first payment, admins add services from the client's Services tab (they join the client's active setup). Pause stops new work; open work stays. End removes planned work that nobody started; started work stays. Resume continues from a date you choose, without filling the gap. One-time services can be ended but not paused.
12. **Changing how often a service is done after work has started.** Recommended: you choose the date the change starts, after the last started work; planned work from that date is replaced, earlier work stays as it is.
13. **Notes and files on a piece of work.** Recommended: one shared note and a reference number in the first part; files (uploads such as returns and acknowledgements) in a second part right after, using the same Files card as companies and deals, so Service staff can upload to their own work without being able to edit the company. (Other choice: no files on work, and staff attach files to the company, which needs company edit rights.)
14. **Is "Overdue" a step of its own?** Recommended: no, it is worked out from the due date and shown as a red flag, so it can never be out of date.
15. **What does the Done column show?** Recommended: work finished in the last 30 days; older finished work and skipped work are in the List view with the Status filter.
16. **Status colours.** Recommended: reuse colours the app already has, no new theme colours: Not started grey outline, Waiting for documents amber, In progress blue, In review violet, Done green, Skipped grey; overdue as a red date badge.
17. **Phone bottom bar.** Recommended: Services stays in the Menu drawer for now (ui-rules). Other choice: put it in the bottom bar for people who cannot see Leads or Deals (Service staff), since they use it most.

### Conflicts in the docs (proposed rows for the `CLAUDE.md` table)

| Docs say | Use |
| --- | --- |
| db-schema / project-overview `ServiceCycle` status `PENDING`, `IN_PROGRESS`, `SUBMITTED`, `COMPLETED`, `OVERDUE` | Plan 24: `NOT_STARTED`, `WAITING_DOCUMENTS`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `SKIPPED`; overdue is worked out from `dueDate`, never stored |
| db-schema `ServiceCycle` fields (`completedAt`, `notes`; `periodEnd` required) | Plan 24: `completedOn` DATE + `completedById`, `skipReason`, `note`, `referenceNumber`, `dueSetByHand`, `statusChangedAt`, `sequence`, copies `accountId`, `serviceId`, required `assigneeId`; `periodEnd` null for one-time work |
| db-schema `ClientService` "optional per-client due-day override", status `ACTIVE` / `PAUSED` / `ENDED` | Plan 24: per-client `dueMonthsAfter` + `dueDaysAfter` override, `nextPeriodStart`, `pausedAt`, `endedAt`; status adds `WAITING` (before the first payment) |
| db-schema `Service` has no due rule | Plan 24: `Service.dueMonthsAfter`, `dueDaysAfter` (catalog default due rule) |
| Plan 21 Q8: "feature 24 will require an assignee" | Plan 24: `ClientService.assigneeId` stays nullable; work is generated only for assigned services, so every piece of work has an assignee |
| architecture: first payment → client-services listener generates ServiceCycles; events `service-cycle.created`, `service-cycle.due-changed` | Plan 24: no events; activation calls `ClientServicesService.startWithin` in the payment transaction, an hourly job generates work, feature 25 plans reminders from a change feed |
| architecture: "keep N future … ServiceCycles generated" | Plan 24: work appears `SERVICE_CYCLE_LEAD_DAYS = 30` before its period starts |
| architecture: changing a service regenerates only future cycles that are unpaid and have no issued document | Plan 24: only untouched, not-started work from a chosen date is replaced; started work is never changed |
| ui-rules / plan 21: client tabs Overview, Billing, Engagement | Plan 24: Overview, Billing, Services, Engagement; Services shown with `CLIENT_SERVICES.view` |
| db-schema / architecture: `Attachment` has four links (lead, account, contact, deal) | Plan 24 Part B: a fifth home, `serviceCycleId`, with `CLIENT_SERVICES` access |
| ui-tokens: `lead-*` and `stage-*` colours only through their own badges | Plan 24 (as plan 22's billing badge): the service work badge reuses their values through `lib/service-work.ts` |
| ui-tokens "Standard control `h-8`, large `h-9`" | 40 px controls, 44 px targets on phones (developer direction, 2026-12-22; confirm it is already the rule from the current UI round) |

### Not decided here

- No package outside the approved list is needed.
- Feature 23 is built but not yet recorded or committed in the tree this plan was written against; this plan depends only on features 21 and 22's code and on nothing from 23.
- Progress-tracker Open decisions that touch this feature and stay open: the combined test pass; the feature 14 note that Service staff cannot add notes to companies (this plan gives them notes and, in Part B, files on their own work instead).
- What happens to a deactivated user's open work (it stays assigned and shows "(inactive)" until an admin reassigns it); a bulk hand-over comes later.

### Answered 2026-12-23 (developer)

- Questions 1 to 17: all as recommended. Question 17: Services stays in the Menu drawer.
- New fact: the firm has no Service staff today. Salespeople also do the accounting and tax work. So the "Who does it" list must include Sales users, and the manual test uses a Sales user as assignee.
- Sales role (answered 2026-12-23): the built-in Sales role gets `CLIENT_SERVICES` View and Edit at Own scope (work on services assigned to them; no reassign, add, pause or end). Seed default changed in `built-in-roles.ts`; migration `20261226090150_sales_edit_assigned_client_services` updates rows still on the old default. Where this plan says Sales gets 403 on moves, read: Sales moves own work (200), 404 on others, 403 on reassign, due date, add, pause, end.
- Asked for later, not part of this plan: reading document details (number, issue and expiry dates) from uploaded files, and a transaction allowance per accounting service with extra charges or an upgrade. Both get their own plans.
