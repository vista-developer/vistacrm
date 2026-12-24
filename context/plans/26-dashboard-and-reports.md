# 26 Dashboard & Reports

Written 2026-12-23 against the tree at `13291b1` (features 01 to 24 `[x]`; feature 25 Parts A and B built and committed, `[~]` only until the developer's browser test). Where the docs lag, the code, plans 18 to 25 and the `CLAUDE.md` conflicts table are right. Choices marked **(Q n)** wait for the developer's answer in section 9. The plan is written with the recommended answer, so nothing changes if the developer agrees.

Words used in this plan:

- **Card** = one figure on the dashboard (for example "Follow-ups due today · 4"). Every card is a link to the list that shows the same records.
- **Reach** (UI "Yours", "Your team", "Whole company") = the reader's Own / Team / Company scope on the module a card counts.
- **Work** = `ServiceCycle`, **service** = `ClientService`, **period** = `BillingCycle` (as plans 22 to 25). The UI never says "cycle".
- **Money received** = live payments (`Payment`, not voided, not a test payment) by the date the money arrived (`paidOn`), including VAT. **Invoiced** = live tax invoices from Tally (`TaxInvoice`, not voided) by issue date: net (`subtotal`) and VAT.
- **Late** (service work and periods) = still open and the due date is before company today, worked out at read time, never stored (plan 22 for periods, plan 24 for work).

The feature is built in two parts:

- **Part A, the dashboard** (`/dashboard`): "My work" and "Overview" cards, numbers only, no charts, no theme change, no new package, no migration. Smaller and safer; it replaces the feature 02 placeholder.
- **Part B, reports** (`/reports`): Sales (lead funnel, open deals by stage), Money (money received and invoiced by month, receivables ageing, who owes most) and Service work (done on time, by month, service and person), with charts. Needs the developer's answers on chart colours and the shadcn Chart component (Q10, Q11). Adds the "Money received this month" card to the dashboard. Starts after the developer has seen Part A.

## 1. Goal

**Part A.** Everyone who signs in lands on `/dashboard`. The top section, **My work**, shows what is on the reader's own plate today: follow-ups due today or late, service work late or due in the next 7 days, quotations waiting for the client's answer and those expiring in 7 days, deals waiting for payment, and new leads not yet contacted. A salesperson, who also does accounting and tax work, therefore sees their leads, deals, quotations and their own service work in one place. The second section, **Overview**, shows the reader's whole reach, labelled "Yours", "Your team" or "Whole company": leads added this month (and last month), open deals with their value and weighted value per currency and billing interval, money still to be paid, late and due in the next 30 days per currency, active clients and clients waiting for their first payment, late follow-ups and late service work. A card appears only when the reader may see the list behind it, counts exactly what that list shows for the reader, and opens that list with the same filters. Money is never added across currencies. Without any permission beyond signing in, the page says so plainly.

**Part B.** People with **Reports: View** see **Reports** in the menu, with three tabs: **Sales** (for a chosen period: leads added, then how many were contacted, qualified, converted and won; by source and by person; open deals by stage), **Money** (money received and invoiced by month as a bar chart with a table, the payments behind the total, and today's receivables ageing: not due yet, 1 to 30, 31 to 60, 61 to 90 and over 90 days late, with the clients who owe the most) and **Service work** (work due in the period: done on time, done late, skipped, still open, late now; the on-time rate by month, by service and by person). Each figure respects the narrower of the reader's Reports reach and the module's reach. Every count and sum can be opened as the matching list. Charts use five fixed colours that are easy to tell apart in light and dark view.

## 2. Scope

**In (Part A)**

- Server module `dashboard/` with one route `GET /dashboard`. It only composes read methods exported by the owning modules (leads, deals, quotations, follow-ups, billing, client-services, clients). Each owning module keeps its own scope where-builder; nothing is counted twice in two ways.
- New small read methods in the owning modules (5.2), plus reuse of `BillingCyclesService.summary` and `ServiceCyclesService.summary` as they are.
- Leads list: an **Added between** filter (`createdFrom`, `createdTo`), so "Leads added this month" opens the exact list **(Q12)**.
- `/dashboard` page: My work and Overview sections, `KpiCard` (a planned pattern), loading, error and empty states, phone layout. `DashboardPlaceholder` is removed (progress-tracker open item from feature 05).

**In (Part B)**

- Server module `reports/` with five routes (4.2). The read methods again live in the owning modules; `ReportsService` checks access, works out the period and composes.
- The intersection of Reports reach and module reach (5.3) **(Q3)**.
- List filters so every report figure opens its list: billing `due` gains the four late buckets; service work gains **Due between** and **Outcome**; deals gain nothing new (stage and owner exist).
- `/reports/sales`, `/reports/money`, `/reports/services`; `ReportsTabs`, `ReportPeriodPicker`, `FunnelChart`, `MoneyChart`, `AgeingChart`, `ServiceWorkChart`; the Reports nav item.
- The shadcn `chart` component (Q11) and five chart colour values in `globals.css` (Q10).
- The "Money received this month" card on the dashboard (Q15).

**Out**

- CSV export of reports and lists (feature 27; `REPORTS.export` is already seeded for Admin and Manager).
- Saved or emailed reports, scheduled digests, goals and targets, commission.
- Monthly recurring revenue, annualised values, currency conversion, profit and cost figures.
- Proforma, quotation-acceptance and reminder-delivery reports; reminder failure counts.
- A dashboard per role name, editable dashboards, drag-to-arrange cards (Q1).
- Real-time updates; auto refresh on a timer (Q14).
- New indexes, tables or domain events. Any write.

## 3. Prisma changes

**None.** Both parts only read. No migration, no seed change, no new enum value, no new `Setting` key.

Indexes the queries rely on (all exist today; checked in `schema.prisma` at `13291b1`):

| Query | Index used |
| --- | --- |
| Leads added in a period, by status, owner, source | `Lead (companyId, createdAt)`, `(companyId, status)`, `(companyId, ownerId)`; won step through `Lead.convertedDealId` (unique) |
| Leads with a late or due-today follow-up | `Lead (companyId, nextFollowUpAt)` |
| Open deals by stage, currency, interval | `Deal (companyId, stageId)`, `(companyId, ownerId)`, `(companyId, archivedAt)` |
| Quotations sent / expiring | `Quotation (companyId, status, validUntil)` |
| Follow-ups due today or late | `FollowUp (assigneeId, status, dueAt)`, `(companyId, status, dueAt)` |
| Open periods, ageing | `BillingCycle (companyId, status, dueDate)` |
| Money received by date | `Payment (companyId, paidOn)` |
| Invoiced by date | `TaxInvoice (companyId, issueDate)` |
| Service work by due date, assignee, status | `ServiceCycle (companyId, status, dueDate)`, `(companyId, assigneeId, status)` |
| Clients by status | `Account (companyId, status)` |

One firm with at most a few thousand rows per table: no new index. If a report takes more than 500 ms on real data, measure with `EXPLAIN ANALYZE` and add an index in its own hand-written migration then (not now).

## 4. API contract

All responses use the `{ success, data }` envelope. Dates are company dates `YYYY-MM-DD`; money is a decimal string with the currency beside it, never added across currencies. No route takes a total from the client.

### 4.1 Part A routes

| Method | Path | Guard | Query DTO | Response `data` |
| --- | --- | --- | --- | --- |
| GET | `/dashboard` | `@AuthenticatedOnly()` (each section checks its own module, 5.1) | none | `Dashboard` |
| GET | `/leads` (changed) | `@RequirePermission(LEADS, 'view')` (unchanged) | `ListLeadsDto` + `createdFrom?`, `createdTo?` | unchanged `{ items, total, page, limit }` |

**`ListLeadsDto` additions**

| Field | Rules |
| --- | --- |
| `createdFrom?: string` | `@IsOptional() @Matches(DATE_PATTERN, { message: 'Enter a valid date' })`, a real date (`parseLocalDate` not null) |
| `createdTo?: string` | same; when both are given `createdTo >= createdFrom`, else 400 on `createdTo` "Choose a date on or after the first date" |

Meaning: `createdAt >= startOfDay(createdFrom, tz)` and `createdAt < startOfDay(addLocalDays(createdTo, 1), tz)`, company time zone. ANDed with scope and every other filter, as every list filter.

**Response types (mirrored in `client/src/types/index.ts`)**

```ts
type Reach = 'OWN' | 'TEAM' | 'COMPANY';

type MoneyByInterval = {
  currency: string;
  billingInterval: BillingInterval; // ONE_TIME | MONTHLY | QUARTERLY | YEARLY
  value: string;     // sum of Deal.netAmount
  weighted: string;  // sum of netAmount × stage probability / 100, rounded once per line
  deals: number;
};

type Dashboard = {
  today: string;         // company today
  monthStart: string;    // first day of the company month
  lastMonthStart: string;
  lastMonthEnd: string;
  me: { id: string };
  myWork: {
    // TASKS.view. Assignee = me, plus TASKS scope (always includes me).
    followUps: { dueToday: number; late: number } | null;
    // CLIENT_SERVICES.view. ServiceCyclesService.summary with assigneeIds = [me].
    serviceWork: { late: number; dueNext7Days: number } | null;
    // QUOTATIONS.view. Latest versions, deal owner = me, within QUOTATIONS scope.
    quotations: { awaitingAnswer: number; expiringNext7Days: number } | null;
    // DEALS.view. Owner = me, not archived.
    deals: { awaitingPayment: number; open: number; awaitingPaymentStageId: string; openStageIds: string[] } | null;
    // LEADS.view. Owner = me, not archived.
    leads: { notContacted: number; followUpLate: number; followUpToday: number } | null;
  };
  overview: {
    leads: { reach: Reach; addedThisMonth: number; addedLastMonth: number; notContacted: number } | null;
    pipeline: { reach: Reach; openDeals: number; withoutAmount: number; byCurrency: MoneyByInterval[]; openStageIds: string[] } | null;
    // BILLING.view and DEALS.view; reach = the narrower of the two. Same object as GET /billing-cycles/summary.
    receivables: { reach: Reach; byCurrency: ReceivablesSummary['byCurrency'] } | null;
    // CLIENT_SERVICES.view. Same object as GET /service-cycles/summary with no filters.
    serviceWork: { reach: Reach; late: number; dueNext7Days: number; open: number; servicesWithoutAssignee: number | null } | null;
    // ACCOUNTS.view. Same rules as GET /clients.
    clients: { reach: Reach; active: number; settingUp: number } | null;
    // TASKS.view.
    followUps: { reach: Reach; dueToday: number; late: number } | null;
    // Part B (Q15): BILLING.view and DEALS.view.
    moneyReceived?: { reach: Reach; byCurrency: { currency: string; amount: string; payments: number }[] } | null;
  };
};
```

`ReceivablesSummary` is the existing billing type (`outstanding`, `overdue`, `dueNext30Days`, `periods` per currency). Note the existing field is called `overdue`; the UI says "Late".

**Errors**: 401 without a session. 400 on the leads filter dates. 500 "The dashboard could not be loaded" on an unexpected failure (logged as `[dashboard:get]` with ids and counts only). A section the reader may not see is `null`, never 403.

### 4.2 Part B routes

Every route: `@RequirePermission(REPORTS, 'view')`, then the service requires the module's View (4.4). Query DTOs are GET query DTOs (class-validator, `transform`); lists of ids are comma-separated, at most 50, UUID v4 each (as every list filter).

| Method | Path | Also needs | Query DTO | Response `data` |
| --- | --- | --- | --- | --- |
| GET | `/reports/sales` | `LEADS.view` (the won step and the deals table also need `DEALS.view`, else `null`) | `SalesReportDto` | `SalesReport` |
| GET | `/reports/money` | `BILLING.view` and `DEALS.view` | `MoneyReportDto` | `MoneyReport` |
| GET | `/reports/money/payments` | `BILLING.view` and `DEALS.view` | `MoneyPaymentsDto` | `{ items: ReportPayment[], total, page, limit }` |
| GET | `/reports/receivables` | `BILLING.view` and `DEALS.view` | `ReceivablesReportDto` | `ReceivablesReport` |
| GET | `/reports/service-work` | `CLIENT_SERVICES.view` | `ServiceWorkReportDto` | `ServiceWorkReport` |
| GET | `/billing-cycles`, `/billing-cycles/summary` (changed) | unchanged | `ListBillingCyclesDto.due` gains `LATE_1_30`, `LATE_31_60`, `LATE_61_90`, `LATE_OVER_90` | unchanged |
| GET | `/service-cycles`, `/service-cycles/board`, `/service-cycles/summary` (changed) | unchanged | `ServiceWorkFiltersDto` gains `dueFrom?`, `dueTo?`, `outcomes?` | unchanged |

**DTOs**

`ReportPeriodDto` (base of the four period reports):

| Field | Rules |
| --- | --- |
| `from: string` | required, `@Matches(DATE_PATTERN)`, real date |
| `to: string` | required, same; `to >= from` else 400 on `to` "Choose a date on or after the first date"; `to - from <= REPORT_MAX_DAYS - 1` (366 days) else 400 on `to` "Choose a period of up to one year" |

- `SalesReportDto extends ReportPeriodDto`: `ownerIds?: string[]` (`@IsUUID('4', { each: true })`, `@ArrayMaxSize(50)`), `sourceIds?: string[]` (same).
- `MoneyReportDto extends ReportPeriodDto`: `ownerIds?: string[]` (deal owners).
- `MoneyPaymentsDto extends MoneyReportDto`: `currency?: string` (`@Matches(/^[A-Z]{3}$/)`), `month?: string` (`@Matches(/^\d{4}-\d{2}$/)`, must lie inside the period else 400), `page = 1` (`@IsInt @Min(1)`), `limit = 25` (`@IsInt @Min(1) @Max(100)`), sort fixed: `paidOn desc, id asc`.
- `ReceivablesReportDto`: `ownerIds?: string[]` (deal owners). No period: ageing is as of company today.
- `ServiceWorkReportDto extends ReportPeriodDto`: `assigneeIds?: string[]`, `serviceIds?: string[]`.
- `ListBillingCyclesDto.due`: the enum `DueBucket` gains the four late buckets (multi-select, OR inside the field, as today).
- `ServiceWorkFiltersDto`: `dueFrom?`, `dueTo?` (dates, `dueTo >= dueFrom`), `outcomes?: ServiceOutcome[]` (`@IsEnum(ServiceOutcome, { each: true })`, `ON_TIME | DONE_LATE | SKIPPED | OPEN | LATE_NOW`).

**Response types**

```ts
type Period = { from: string; to: string };
type PersonRef = { id: string; name: string; active: boolean };

type FunnelCounts = {
  added: number;      // every lead added in the period, junk included
  contacted: number;  // status CONTACTED, QUALIFIED, UNQUALIFIED or CONVERTED
  qualified: number;  // QUALIFIED or CONVERTED
  converted: number;  // CONVERTED
  won: number | null; // converted and its deal is in the Won stage; null without DEALS.view
};

type SalesReport = Period & {
  reach: Reach;           // narrower of REPORTS and LEADS
  funnel: FunnelCounts;
  alsoCounted: { stillNew: number; attempted: number; unqualified: number; junk: number };
  bySource: ({ source: { id: string; name: string } | null } & FunnelCounts)[];  // null = no source
  byOwner: ({ owner: PersonRef } & FunnelCounts)[];
  // Open deals today by stage (not limited to the period); null without DEALS.view.
  openDeals: {
    reach: Reach;
    stages: { stage: { id: string; name: string; probability: number }; deals: number; byCurrency: MoneyByInterval[] }[];
    withoutAmount: number;
  } | null;
};

type MoneyMonth = { month: string /* YYYY-MM */; byCurrency: MoneyCell[] };
type MoneyCell = { currency: string; received: string; payments: number; invoicedNet: string; invoicedVat: string; invoices: number };

type MoneyReport = Period & {
  reach: Reach;            // narrower of REPORTS, BILLING and DEALS
  currencies: string[];    // those with any figure, sorted; the company currency first
  months: MoneyMonth[];    // every month touching the period, empty months included
  totals: MoneyCell[];
  testPaymentsLeftOut: number; // count only (Q5)
};

type ReportPayment = {
  id: string; paidOn: string; amount: string; currency: string; method: PaymentMethod; source: PaymentSource;
  client: { id: string; name: string };
  deal: { id: string; title: string; owner: { id: string; name: string } };
  billingCycleId: string | null; // null while waiting for the setup
};

type AgeingBucket = 'NOT_DUE' | 'LATE_1_30' | 'LATE_31_60' | 'LATE_61_90' | 'LATE_OVER_90';
type ReceivablesReport = {
  today: string;
  reach: Reach;
  ageing: { currency: string; buckets: { bucket: AgeingBucket; amount: string; periods: number }[]; total: string }[];
  // At most RECEIVABLES_TOP_CLIENTS (20) per currency, by late amount then outstanding, desc.
  topClients: { currency: string; client: { id: string; name: string }; outstanding: string; late: string; oldestLateDueDate: string | null; periods: number }[];
};

type ServiceOutcomeCounts = {
  due: number;       // work whose due date is in the period
  onTime: number;    // DONE, completedOn <= dueDate
  doneLate: number;  // DONE, completedOn > dueDate
  skipped: number;   // SKIPPED
  open: number;      // open status, due date today or later
  lateNow: number;   // open status, due date before today
  onTimeRate: number | null; // whole percent of onTime / (onTime + doneLate + lateNow); null when that is 0
};
type ServiceWorkReport = Period & {
  reach: Reach;     // narrower of REPORTS and CLIENT_SERVICES
  totals: ServiceOutcomeCounts;
  months: ({ month: string } & ServiceOutcomeCounts)[];
  byService: ({ service: { id: string; name: string } } & ServiceOutcomeCounts)[];
  byPerson: ({ person: PersonRef } & ServiceOutcomeCounts)[];
};
```

Names in `byOwner`, `byPerson` and `topClients` follow the list rules they summarise: people names come from the same user reference the lists show; client names are shown as the billing list shows them (`BillingCycleRow.client`), and the services list rule for work.

### 4.3 Errors (Part B)

| Case | Status | Message |
| --- | --- | --- |
| No session | 401 | (as today) |
| No `REPORTS.view` | 403 | (guard, as today) |
| `REPORTS.view` without the module's View (4.2 "Also needs") | 403 | "You can't see this report" |
| Bad dates, `to` before `from`, more than a year, bad month, more than 50 ids | 400 | field message (4.2) |
| More than `REPORT_ROW_CAP` (20,000) rows to read | 422 | "There is too much to show. Choose a shorter period." |
| Unexpected | 500 | "The report could not be loaded" (log `[reports:<method>]`, ids and counts only) |

### 4.4 Access summary

| Figure | Needs | Scope applied |
| --- | --- | --- |
| Dashboard follow-ups | `TASKS.view` | `listScope` (assignee in TASKS scope) + records not archived; My work adds `assigneeId = me` |
| Dashboard service work | `CLIENT_SERVICES.view` | `ServiceCyclesService` scope (assignee); My work adds `assigneeIds = [me]` |
| Dashboard quotations | `QUOTATIONS.view` | `quotationScope` (deal owner in QUOTATIONS scope); My work adds deal owner = me |
| Dashboard deals, pipeline | `DEALS.view` | `DealsService` scope + `archivedAt: null`; My work adds owner = me |
| Dashboard leads | `LEADS.view` | `LeadsService` scope + `archivedAt: null`; My work adds owner = me |
| Dashboard receivables, money received | `BILLING.view` + `DEALS.view` | `BillingCyclesService.scopeWhere` (deal owner in DEALS ∩ BILLING) |
| Dashboard clients | `ACCOUNTS.view` | `ClientsService` client rules |
| Every report figure | `REPORTS.view` + the dashboard's module rule | the module's scope AND `REPORTS` scope on the same owner field (5.3) |

## 5. Service rules

### 5.1 Pieces

- `dashboard/dashboard.module.ts`, `dashboard.controller.ts` (routing only), `dashboard.service.ts` (composition only, no Prisma calls), `dashboard.types.ts`.
- `reports/reports.module.ts`, `reports.controller.ts`, `reports.service.ts` (access check, period, composition), `report-period.ts` (pure: presets, month keys, span check, company-time instants), `report-scope.ts` (pure: narrower reach), `dto/`, `reports.types.ts`.
- Neither module touches `PrismaService`. They import the owning modules and call their exported methods (architecture: "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables"). Owning modules export the services named in 5.2 if they do not already.
- The controller routes `GET /dashboard` with `@AuthenticatedOnly()`; `DashboardService.get(user)` runs every section in `Promise.all`. A section returns `null` when `hasPermission(user, module, 'view')` is false (for receivables and money received: both `BILLING.view` and `DEALS.view`, as `BillingCyclesService.summary` already does).
- `reach` for a section = `scopeOf(user, module)`; for two or more modules, the narrowest (`OWN < TEAM < COMPANY`). Super Admin is `COMPANY`. Pure helper in `common/authorization/` (`narrowestScope`), beside `ownerScope`.

### 5.2 Read methods in the owning modules (one definition each)

Each method takes the current user, applies its module's existing private scope where-builder, and optional narrowing (`ownerId` / `assigneeId` = me, `alsoScope: PermissionModule[]` for reports, list filters). None widens scope.

| Module | Method | Part | Notes |
| --- | --- | --- | --- |
| leads | `LeadsService.dashboardCounts(user, { ownerId?, today, monthStart, lastMonthStart, lastMonthEnd })` | A | `notContacted` = status `NEW`; `followUpLate` / `followUpToday` use the existing `followUpFilter('OVERDUE' / 'TODAY')`; added counts use the new `createdFrom/To` where-fragment, the same function the list uses |
| leads | `LeadsService.funnel(user, period, { ownerIds, sourceIds, alsoScope })` | B | groupBy `status`, `sourceId`, `ownerId` on the cohort; won = cohort leads `CONVERTED` whose `convertedDeal` matches `DealsService.wonWhere(user, alsoScope)` (DEALS scope, not archived, stage type `WON`) |
| deals | `DealsService.pipelineSummary(user, { ownerId?, ownerIds?, alsoScope? })` | A, B | `groupBy(['stageId', 'currency', 'billingInterval'])` with `_sum.netAmount` and `_count` over `archivedAt: null` and stages of type `OPEN` (Awaiting Payment included); weighted = `netAmount × probability / 100` per stage in `Decimal`, summed, rounded once per line to the currency's minor unit (`common/money.ts`); `withoutAmount` = open deals with `netAmount` null; also returns `openStageIds` and `awaitingPaymentStageId` (found by `systemKey`, never by name) |
| deals | `DealsService.wonWhere(user, alsoScope?)` | B | where-fragment for the funnel's won step |
| quotations | `QuotationsService.dashboardCounts(user, { dealOwnerId, today })` | A | `awaitingAnswer` = status `SENT` and latest version (`revisedTo: null`); `expiringNext7Days` = the existing `expiringWithinDays` fragment with 7; both are filters the `/quotations` list already has |
| follow-ups | `FollowUpsService.dueCounts(user, { assigneeId? })` | A | `listScope(user)` + `RECORD_NOT_ARCHIVED` + `status: OPEN`; `late` = `dueAt < now`; `dueToday` = `now <= dueAt < startOfNextDay`. Together they are the list's `DUE` view (`dueAt < tomorrow`) |
| billing | `BillingCyclesService.summary(user, query)` | A | reused as is (no filters for the dashboard) |
| billing | `PaymentsService.receivedSummary(user, { from, to, ownerIds?, alsoScope? })` and `receivedList(...)` | B (and the dashboard card) | groupBy `paidOn`, `currency` on `Payment` where `voidedAt: null`, `testMode: false`, and `deal` matches the billing scope (DEALS ∩ BILLING on the deal owner); months are rolled up in TypeScript from the DATE; `testPaymentsLeftOut` = count of the same with `testMode: true` |
| billing | `TaxInvoicesService.invoicedSummary(user, { from, to, ownerIds?, alsoScope? })` | B | groupBy `issueDate`, `currency` with `_sum.subtotal`, `_sum.vatAmount`, `_count` where `voidedAt: null` and the period is in the billing scope |
| billing | `BillingCyclesService.ageing(user, { ownerIds?, alsoScope? })` | B | open periods (`UNPAID`, `PARTIAL`) in `scopeWhere`, outstanding = `amount − paidAmount` (the existing `outstandingOf`), bucketed by `ageingBucket(dueDate, today)` in `cycle-rules.ts`; the same function feeds the new `due` list buckets, so list and report cannot disagree |
| client-services | `ServiceCyclesService.summary(user, query)` | A | reused as is; My work passes `assigneeIds: [user.id]` |
| client-services | `ServiceCyclesService.outcomes(user, period, { assigneeIds?, serviceIds?, alsoScope? })` | B | rows in scope with `dueDate` in the period (select `dueDate`, `status`, `completedOn`, `serviceId`, `assigneeId`), classified by the pure `serviceOutcome(row, today)` in `service-cycle-rules.ts`; the list's `outcomes` filter uses where-fragments from the same file (`DONE_LATE` compares `completedOn > dueDate` through a Prisma field reference; the backend agent confirms field references in the installed Prisma 7 and records it in `library-docs.md`) |
| clients | `ClientsService.dashboardCounts(user)` | A | `active` = status `ACTIVE`; `settingUp` = the list's `SETTING_UP` rule; same `clientWhere` as `/clients` |

Rules for all of them:

- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- Archived records are left out, as their lists do by default ("archived records are excluded from lists and reports by default").
- Today, month starts and day ends come from `companyDay`, `addLocalDays` and `startOfDay` with `user.company.timezone`; never the server's or the browser's day. DATE columns (`paidOn`, `issueDate`, `dueDate`, `completedOn`) are compared as company dates; timestamps (`Lead.createdAt`, `FollowUp.dueAt`) through `startOfDay` instants.
- "Money uses `Decimal`, never floats." Sums come from Prisma `_sum` (Decimal) or `Prisma.Decimal.plus`; strings are made with the existing `fixed(amount, currency)`. Nothing is converted to a JavaScript number.
- Money is grouped by `currency` (and `billingInterval` for deals) at every step and never added across currencies.
- No method writes. No `AuditLog` row (reads only; file downloads remain the only audited reads).

### 5.3 Report scope (Part B) (Q3)

A report figure uses the module's scope AND the `REPORTS` scope, on the same owner field: `AND: [ownerScope(user, MODULE, field), ownerScope(user, REPORTS, field)]`, exactly as billing ANDs DEALS and BILLING today. So a Manager with Reports at Team sees team figures even with Leads at Company, and a person with Reports at Company and Deals at Own sees only their own deals. Owner fields: leads `ownerId`; deals and quotations the deal's `ownerId`; billing the deal's `ownerId`; work `assigneeId`. `ownerIds` / `assigneeIds` from the query are ANDed on top and can only narrow. The `reach` returned is the narrowest of the scopes applied. "Never loosen a scope or permission rule" holds: no figure is wider than the list it opens.

### 5.4 Periods (Part B)

- `from` and `to` are inclusive company dates; at most 366 days (`REPORT_MAX_DAYS`).
- Months are `YYYY-MM` keys of the company date; a period cutting a month shows that month with only the days inside the period.
- Presets are worked out in the browser from `useCompanyToday` and sent as dates (the server never guesses a preset): This month (default) **(Q13)**, Last month, This quarter, Last quarter, This year, Last 12 months, Custom.
- The funnel is a cohort: leads added in the period, and how far each has got today **(Q7)**.

### 5.5 Definitions that must match the lists

| Figure | Definition | List it opens |
| --- | --- | --- |
| Follow-ups due today / late | 5.2 follow-ups | `/follow-ups` (view Due), plus `assignee=<me>` for My work |
| Service work late / next 7 days | `dueRange('OVERDUE' / 'NEXT_7_DAYS')`, open statuses | `/services?due=OVERDUE` / `NEXT_7_DAYS`, plus `who=<me>` |
| Quotations waiting for an answer / expiring | `status=SENT`, latest versions / `expiring=7` | `/quotations?status=SENT` (latest versions are the list default), `/quotations?expiring=7` (plus `owner=<me>`) |
| Deals waiting for payment / open | stage `AWAITING_PAYMENT` / every `OPEN` stage | `/deals?stage=<ids>` (plus `owner=<me>`) |
| Leads not contacted / follow-up late / today / added | `status=NEW` / `followup=OVERDUE` / `TODAY` / Added between | `/leads?status=NEW`, `?followup=…`, `?added=<from>..<to>` |
| Receivables | `BillingCyclesService.summary` | `/billing` (its `ReceivablesStrip` shows the same numbers), `?due=OVERDUE`, `?due=NEXT_30_DAYS` |
| Ageing bucket | `ageingBucket` (5.2) | `/billing?due=LATE_31_60` etc.; the strip there shows the same sums |
| Clients | `ACTIVE` / `SETTING_UP` | `/clients?status=ACTIVE` / `SETTING_UP` |
| Money received | 5.2 payments | the Payments table on `/reports/money` (Part B) |
| Funnel step | 5.2 leads | `/leads?added=…&status=…`. Won has no lead filter: it opens `/deals?stage=<won>` with the owner filter, labelled "Won deals" (see Q7) |
| Service outcome | `serviceOutcome` | `/services?view=list&due-between=…&outcome=…` |

The parity check in section 7 calls each list with the same filters and compares `total` or the summary.

### 5.6 Transactions and locks

None. Each section is a set of independent reads; figures can be a moment apart from each other, which is acceptable for a dashboard (no figure is ever outside the reader's scope).

### 5.7 Invariants that apply (quoted from `architecture.md`)

- "Controllers contain no Prisma calls and no business logic."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "`PrismaService` is the only way modules touch the database."
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."
- "Money uses `Decimal`, never floats. Forecast = sum(amount × stage probability) over open deals." (Read with the 2026-12-18 conflicts row: forecasts sum `netAmount`; this plan also keeps billing intervals apart, Q6.)
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Frontend components never call `fetch`/`axios` directly; Redux slices never hold server data."
- "No hardcoded hex values or raw Tailwind colors — use tokens from `ui-tokens.md`."
- "UI uses only installed shadcn components; `components/ui/*` files are never edited unless the developer explicitly asks."

### 5.8 Domain events

None emitted, none consumed.

### 5.9 Audit

None (reads only).

### 5.10 Constants (`server/src/common/constants.ts`, mirrored in `client/src/lib/constants.ts` where the UI needs them)

`DASHBOARD_SOON_DAYS = 7`, `REPORT_MAX_DAYS = 366`, `REPORT_ROW_CAP = 20_000`, `RECEIVABLES_TOP_CLIENTS = 20`, `AGEING_BUCKET_DAYS = [30, 60, 90]`.

## 6. Frontend contract

### 6.1 RTK Query

- `client/src/store/api/dashboardApi.ts` (Part A): `getDashboard: query<Dashboard, void>` → `GET /dashboard`, `providesTags: ['Dashboard']`. Used with `refetchOnMountOrArgChange: true` and `refetchOnFocus` **(Q14)**, so changes made on other pages show when the dashboard is opened again; no timer.
- `client/src/store/api/leadsApi.ts` (Part A): list args gain `createdFrom`, `createdTo`.
- `client/src/store/api/reportsApi.ts` (Part B): `getSalesReport`, `getMoneyReport`, `getMoneyPayments`, `getReceivablesReport`, `getServiceWorkReport`, each `providesTags: ['Dashboard']` (no new tag type; the mutations that already invalidate `Dashboard` in billing, proformas and quotations refresh reports too), `refetchOnMountOrArgChange: true`.
- `billingApi` and `clientServicesApi` list and summary args gain the new filters (Part B).
- No mutation is added.

### 6.2 Routes

- Part A: `client/src/app/(protected)/dashboard/page.tsx` renders `DashboardView` (replaces `DashboardPlaceholder`, which is deleted). The leads list reads `?added=YYYY-MM-DD..YYYY-MM-DD`.
- Part B: `client/src/app/(protected)/reports/page.tsx` redirects to the first tab the reader may see (Sales, Money, Services), or shows `AccessDenied`; `reports/sales/page.tsx`, `reports/money/page.tsx`, `reports/services/page.tsx`. Filter state in the URL (`from`, `to`, `owner`, `source`, `who`, `service`, `currency`, `page`). `lib/navigation.ts`: a **Reports** item (`requires: { module: 'REPORTS', action: 'view' }`, after Follow-ups, Menu drawer on phones) and `PAGE_META` entries. (The uncommitted edit already in `navigation.ts` must be settled first; see 9.)

### 6.3 Components

Reused (from `ui-registry.md`): `ContentSurface`, `MoneyValue` / `formatMoney`, `useCompanyToday`, `PermissionGate`, `AccessDenied`, `OwnerFilterSelect`, `MultiFilterSelect`, `ActiveFilterChips`, `listFilterChips`, `useUrlQuery`, `DatePicker`, `ListPagination`, `SettingsTabs` (pattern only, for `ReportsTabs`), shadcn `Table`, `Skeleton`, `Tooltip`, `Select`, `Alert`.

New, Part A (register in `ui-registry.md`):

- `components/dashboard/DashboardView.tsx`: loads `getDashboard`; renders `My work` then `Overview` as `DashboardSection`s; hides an Overview card whose reach is `OWN` when My work already shows the same count (follow-ups, service work).
- `components/dashboard/DashboardSection.tsx`: one `ContentSurface` with a section title (`text-base font-semibold`) and a reach caption ("Your team"); a grid of cards `grid-cols-2 md:grid-cols-3 xl:grid-cols-4`, cards separated by thin `border-border/60` lines, no card inside a card.
- `components/dashboard/KpiCard.tsx` (planned pattern): a whole-tile Next `Link`, `min-h-11`, padding `p-5`; label `text-sm text-muted-foreground`; figure `text-2xl font-semibold tabular-nums`; optional caption (`text-xs text-muted-foreground`, for example "3 late"); hover `bg-muted/50`; focus-visible ring. Colour only when it means something: a late count above 0 shows the existing `due-overdue` value through `lib/dashboard.ts` with an icon and the word "late" (never colour alone). Accessible name = label + figure + caption.
- `components/dashboard/MoneyLines.tsx`: one line per currency (and interval for pipeline), through `formatMoney` / `MoneyValue` (period suffix `/m`, `/q`, `/y`); more than 3 lines collapse to "+2 more currencies" with a `Tooltip`.
- `lib/dashboard.ts`: link builders for every card (5.5) using the list param names already in the filter components (`status`, `owner`, `who`, `assignee`, `due`, `stage`, `expiring`, `versions`, `followup`, `added`), and reach labels.
- Leads list: an **Added** chip from `?added=` (removable, "Added 1 Dec – 31 Dec 2026"), and an **Added between** field in the Filters panel built from two `DatePicker`s.

New, Part B:

- `components/reports/ReportsTabs.tsx` (URL link tabs, `SettingsTabs` pattern, `aria-label="Report sections"`), shown only for tabs the reader may open.
- `components/reports/ReportPeriodPicker.tsx`: `Select` of presets plus two `DatePicker`s for Custom; the chosen dates shown as text ("1 – 31 Dec 2026").
- `components/reports/FunnelChart.tsx` (planned pattern): horizontal bars, one colour (`chart-1`), the count and the percent of Added on each bar, a table of the same numbers below (the table is the accessible alternative).
- `components/reports/SalesReportView.tsx`: funnel, "Also counted" line, By source table, By person table, Open deals by stage table (stage, deals, value and weighted value per currency and interval).
- `components/reports/MoneyChart.tsx`: bars per month for one currency at a time (currency `Select` when there are several): money received `chart-1`, invoiced net `chart-5`; tooltip and the month table below.
- `components/reports/MoneyReportView.tsx`: totals per currency, `MoneyChart`, month table, Payments table (`getMoneyPayments`, paginated, a click opens the period's billing sheet or the deal), `AgeingChart`, top clients table.
- `components/reports/AgeingChart.tsx`: one horizontal bar per bucket for one currency; Not due yet `chart-5`, 1–30 days late `chart-3`, 31 and more `chart-4`; each bar labelled with amount and number of periods, and a link to the billing list with that bucket.
- `components/reports/ServiceWorkChart.tsx`: stacked bars per month: on time `chart-2`, done late `chart-3`, late now `chart-4`, skipped `chart-5`, still open not drawn (in the table); on-time rate printed above each bar.
- `components/reports/ServiceWorkReportView.tsx`: totals, chart, by service and by person tables; each count links to `/services` with `due-between` and `outcome`.
- `lib/chart-colors.ts`: the five chart roles mapped to `var(--chart-1)` … `var(--chart-5)` for the shadcn `ChartConfig`; nothing else in the app uses them.
- `lib/reports.ts`: presets, month labels ("Dec 2026"), period text, link builders.
- `services` list: **Due between** and **Outcome** filters; `billing` list: the four late buckets in the existing Due filter.

### 6.4 shadcn primitives

- Part A: none new.
- Part B: `npx shadcn@latest add chart` (adds `components/ui/chart.tsx` only) after Q11. `recharts` (installed `^3.11.3`) is on the approved list (`code-standards.md` frontend). If the CLI wants to change the `recharts` version or add any other package, stop and ask. No edit to the generated file.

### 6.5 Chart colours (Part B, Q10)

Today `--chart-1` … `--chart-5` exist in `globals.css` (`:root` and `.dark`) and in `@theme` as `--color-chart-1` … `5`, but they are a grey ramp (chroma 0.007 to 0.021, the same values in light and dark), so they cannot tell series apart. Nothing in the client uses them yet (checked: no `chart-` or `recharts` use in `client/src`). Proposed values, changed only on the developer's explicit request, with different hue and lightness so they also separate for colour-blind readers and in dark view:

| Token | Role | Light | Dark |
| --- | --- | --- | --- |
| `--chart-1` | main series (brand blue) | `oklch(0.488 0.243 264.4)` (= `--primary`) | `oklch(0.66 0.18 262)` |
| `--chart-2` | good (on time) | `oklch(0.62 0.15 152)` | `oklch(0.72 0.15 152)` |
| `--chart-3` | needs attention (1–30 days late, done late) | `oklch(0.68 0.15 65)` | `oklch(0.78 0.14 70)` |
| `--chart-4` | late | `oklch(0.52 0.2 25)` | `oklch(0.66 0.19 25)` |
| `--chart-5` | neutral (not due, skipped, invoiced) | `oklch(0.7 0.01 250)` | `oklch(0.5 0.01 250)` |

Every bar is at least 3:1 against the card in its mode (the frontend agent measures and nudges lightness only, keeping the hue, if one falls short), every chart has a legend with words, a tooltip and the same numbers in a table, and nothing relies on colour alone. Fallback if the developer prefers no theme change: `lib/chart-colors.ts` points at the existing `stage-open`, `due-done`, `due-today`, `due-overdue` and `due-cancelled` values, as plans 22 and 24 reused badge tokens; those share one lightness (about 0.54), so green and red are harder to tell apart for some readers.

### 6.6 States and access

- Dashboard loading: a `Skeleton` grid shaped like the cards (`aria-busy`). Error: `Alert` "The dashboard could not be loaded." with **Try again**. All sections `null`: "There is nothing for you here yet. Ask an admin to give your role access to leads, deals, follow-ups or service work." My work all zero: "Nothing needs you today." under the section title, cards still shown.
- Reports: per-view `Skeleton`; error `Alert` with **Try again**; empty period "Nothing in this period." with the period text; 403 from a tab renders `AccessDenied`. A `null` part (won step, open deals) shows "You can't see deals" in place, not a zero.
- `PermissionGate` (UX only) hides the Reports nav item and tabs; the API is the boundary. The dashboard decides what to show from the `null` sections, not from role names.
- Phones (360 to 390 px): cards in two columns, 44 px targets (`max-md:min-h-11`), tables scroll sideways, charts at full width with a fixed-height parent (`h-64`), period picker and filters stacked.

## 7. Tests

Lean testing (developer decision): pure unit specs written by backend-api and frontend-ui with their code; no `test-writer` run; DB and e2e tests go to the combined test pass. The orchestrator verifies with rolled-back scenario runs on the local dev DB.

**Unit specs, Part A**

- `common/authorization/narrowest-scope.spec.ts`: OWN/TEAM/COMPANY orders; Super Admin COMPANY; a module the user lacks counts as its stored scope (callers check View first).
- `dashboard/dashboard.service.spec.ts` (mocks of the owning services): each section `null` without its View (receivables and money: either of BILLING or DEALS missing); My work passes `assigneeId`/`ownerId`/`assigneeIds: [me]`; reach is the narrowest; no Prisma injected.
- `deals/pipeline-summary.spec.ts`: Decimal weighting per stage, rounding once per line (AED 2 decimals); currencies and intervals never merged; Won and Lost stages left out; Awaiting Payment included; `withoutAmount`.
- `follow-ups/follow-up-due-counts.spec.ts`: an all-day follow-up for today (23:59) is "today", not late; yesterday's is late; tomorrow's is neither.
- `leads/lead-created-range.spec.ts`: Asia/Dubai: a lead at 20:30 UTC on 31 Dec belongs to 1 Jan; `createdTo` inclusive; DTO 400s.
- Guard metadata: `GET /dashboard` carries exactly `@AuthenticatedOnly()`.

**Unit specs, Part B**

- `reports/report-period.spec.ts`: presets for a given company today; 366 days allowed, 367 refused; `to < from` refused; month keys for a period cutting months; `month` outside the period refused.
- `reports/report-scope.spec.ts`: REPORTS OWN + LEADS TEAM → own; REPORTS COMPANY + BILLING TEAM → team; DEALS OWN + BILLING COMPANY + REPORTS COMPANY → own; `ownerIds` only narrows.
- `billing/ageing.spec.ts`: bucket edges (due today = not due; 1, 30, 31, 60, 61, 90, 91 days late); PAID and WAIVED left out; partial periods count what is left; the list's `due` where-fragments select exactly the rows each bucket counts.
- `client-services/service-outcome.spec.ts`: Done on the due day = on time; a day after = done late; skipped; open due today = open; open due yesterday = late now; rate rounding and `null`; list where-fragments agree with the classifier.
- `leads/funnel.spec.ts`: each status lands in the right steps; junk counted in Added only; won only when the deal is visible and in the Won stage; by-source `null` source.
- `billing/money-summary.spec.ts`: voided and test payments left out (test counted in `testPaymentsLeftOut`); waiting payments (no period) included; voided tax invoices left out; months rolled up from DATEs; empty months present.
- DTO specs for `ReportPeriodDto`, `MoneyPaymentsDto`, the new list filters.
- Guard metadata: the five report routes carry exactly `@RequirePermission(REPORTS, 'view')`.

**Rolled-back dev DB run (orchestrator)**

- Guards and scope per built-in role (Super Admin, Admin, Manager with a team and a reporting line, Sales, Service staff): Part A `GET /dashboard` sections present or `null` as in 4.4 (Service staff: follow-ups, service work and clients only; Sales: everything except reach is "Yours"; Manager: team reach, receivables at team). Part B: Service staff 403 on every report (no REPORTS); Sales gets own figures only; Manager team; a custom role with REPORTS COMPANY and DEALS OWN gets own deal figures; REPORTS without BILLING → 403 on money and receivables.
- Parity (the main invariant): for each role, every dashboard and report figure equals what the linked list returns with the same filters (`total`, or `/billing-cycles/summary`, or `/service-cycles/summary`), including another salesperson's records never counted for Sales.
- Money: two currencies are never added; a voided payment and a test payment are left out; a payment in the last minute of a month in Dubai time lands in that month.
- Archived leads and deals are left out.
- Row counts unchanged after rollback (nothing writes).

**Deferred to the combined test pass**: `test:db` and e2e for `/dashboard` and `/reports/*` per built-in role and a custom role; other-tenant ids in filters; volume (a few thousand leads, periods and pieces of work) with timings; a browser pass at desktop width and 390 px with per-item results.

**Manual test** (build-plan 26: "Role-aware dashboards, receivables ageing, service compliance, conversion funnel, revenue"). Use the dev data and three logins: Admin, a Manager with one salesperson in the team, that salesperson.

Part A:

1. As the salesperson, open the app: the Dashboard shows My work (follow-ups, service work, quotations, deals waiting for payment, new leads) and Overview labelled "Yours".
2. Click each card: the list that opens shows exactly the number on the card, with the filter chips set (for example Leads with "Added 1 Dec – 31 Dec 2026").
3. Mark a follow-up done, then go back to the Dashboard: "Due today" is one less.
4. Give the salesperson a piece of service work due tomorrow: "Service work due in 7 days" counts it; move it to Done: it goes.
5. As the Manager: Overview says "Your team" and counts the salesperson's records too; My work still shows only the Manager's own.
6. As Admin: "Whole company"; open deals show value and weighted value per currency and interval (for example "AED 12,000 one-time" and "AED 3,500/m" on separate lines); "Still to pay", "Late" and "Next 30 days" match the strip on `/billing`.
7. Add a deal in USD: the pipeline card shows a USD line; nothing is added to AED.
8. Phone at 390 px: two columns of cards, every card easy to tap, nothing cut off; dark view readable.

Part B (after A is accepted and Q10, Q11 are answered):

9. As Admin open Reports > Sales for This month: the funnel numbers match the leads list with the Added filter and each status; By source and By person add up to the totals.
10. Reports > Money for This year: bars per month; the table shows received, invoiced net and VAT; the Payments table lists the payments behind the total; a voided payment is not counted.
11. Receivables ageing: each bucket opens `/billing` with that bucket, and the strip there shows the same amount.
12. Reports > Service work for Last quarter: on-time rate by month, service and person; "Done late" opens the list of exactly those pieces of work.
13. As the salesperson: only their own figures; as Service staff: no Reports in the menu, and `/reports` shows "You don't have access".
14. Charts in light and dark view: every colour is easy to tell apart; the tables give the same numbers.
15. Dashboard now shows "Money received this month" (Admin), matching the Money report for This month.

## 8. Work split

No `db-schema` run: there is no Prisma change.

**Part A**

1. In parallel (sections 3 to 6 are complete for the recommended answers):
   - `backend-api`: `narrowestScope`; the Part A read methods of 5.2 in leads, deals, quotations, follow-ups, clients (exports as needed); `createdFrom/To` on the leads list; `dashboard/` module; constants; unit specs.
   - `frontend-ui`: types; `dashboardApi`; leads list args, the Added chip and Filters field; `DashboardView`, `DashboardSection`, `KpiCard`, `MoneyLines`, `lib/dashboard.ts`; delete `DashboardPlaceholder`; states and phone layout.
2. Orchestrator: typecheck, lint, build, unit tests; the rolled-back run of section 7 (Part A items); the developer's manual test 1 to 8.
3. `invariant-reviewer` (focus: no section wider than its list, no Prisma outside owning modules, Decimal end to end, company time, no colour alone).
4. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md` (`KpiCard` moves from Planned to Registered); the orchestrator adds the agreed `CLAUDE.md` rows.

**Part B** (after the developer has seen Part A and answered Q10 and Q11)

1. In parallel:
   - `backend-api`: `reports/` module; the Part B read methods of 5.2; the new list filters on billing and service work; the dashboard money card; field-reference note in `library-docs.md`; unit specs.
   - `frontend-ui`: `npx shadcn@latest add chart` (stop if it changes packages); the chart colour values in `globals.css` only as approved in Q10; `reportsApi`; the report pages and components of 6.3; Reports nav item; the new list filters in Billing and Services; the dashboard money card.
2. Orchestrator, reviewer (focus: report scope intersection, list parity, currencies apart, chart contrast), docs-keeper, as Part A.

No `test-writer` run (lean testing).

## 9. Open questions

### For the developer (plain words, each with a recommended answer)

1. **One dashboard or one per role?** Recommended: one dashboard for everyone. "My work" shows what is on your own plate; "Overview" shows everything you may see, labelled "Yours", "Your team" or "Whole company". Cards appear because of what your role may see, not because of the role's name, so a salesperson who also does tax work sees both their sales and their service work.
2. **Who sees the dashboard and the Reports page?** Recommended: every signed-in person sees the Dashboard, each card only with the matching View right (Leads, Deals, Billing …). The Reports page needs **Reports: View** (today Admin whole company, Manager team, Sales own, Service staff none).
3. **How far does a report reach?** Recommended: never further than both your Reports reach and the reach of the list it counts (for example a Manager with Reports at team level sees team figures even if they can see all leads).
4. **What is "revenue"?** Recommended: the headline is **money received** (payments by the date the money arrived, including VAT, per currency), because every payment is in the app. Beside it, **invoiced**: the Tally tax invoices you attached, net and VAT, by issue date. (Other choice: invoiced net as the headline.)
5. **Stripe test payments.** Recommended: left out of every money figure, with a small note "2 test payments left out".
6. **Value of open deals.** Recommended: the net amount of every open deal (Awaiting payment included), and the weighted value (amount × the stage's chance), shown per currency **and per billing period** ("AED 12,000 one-time", "AED 3,500/m"), because a deal stores the price of one period and adding a monthly price to a one-time price would mislead. Deals without an amount are counted as "3 without an amount".
7. **Lead funnel.** Recommended: take the leads added in the chosen period and show how far they have got today (contacted, qualified, converted, won). Junk leads count in "added" only and are shown separately. The "won" step opens the deals list rather than a lead list. (Other choice, not possible without new tables: count status changes made in the period.)
8. **Receivables ageing.** Recommended: not due yet, 1–30, 31–60, 61–90 and over 90 days late, counted from the billing period's due date (the same "late" as `/billing`, not the reminder date), per currency, with the 20 clients who owe the most.
9. **Service work on time.** Recommended: work due in the period counts as on time when Done on or before its due date; done after is "done late"; still open past the due date is "late now"; skipped work is not counted in the rate.
10. **Chart colours (needs a theme change).** Recommended: set the five existing chart colours in the theme to blue (main), green (good), amber (attention), red (late) and grey (neutral), with different brightness so they are easy to tell apart, also in dark view and for colour-blind readers (values in 6.5). Today they are five greys. (Other choice, no theme change: reuse the badge colours, which are less distinct.)
11. **Install the shadcn Chart component?** Recommended: yes (it adds one new file in `components/ui` and uses the already approved and installed recharts). If installing it would change recharts or add another package, the agent stops and asks.
12. **New list filters so every number opens its list.** Recommended: yes: Leads get "Added between" (Part A); Billing's Due filter gets the four late buckets and Services gets "Due between" and "Outcome" (Part B).
13. **Report periods.** Recommended: This month by default; also Last month, This quarter, Last quarter, This year, Last 12 months, and a custom range of up to one year.
14. **Keeping the dashboard fresh.** Recommended: it reloads when you open it and when you come back to the browser tab; no timer.
15. **"Money received this month" on the dashboard.** Recommended: add it with Part B, together with the payments list it opens.
16. **Export.** Recommended: CSV export of reports waits for feature 27 (CSV Import/Export), where the Export right already exists.

### Conflicts in the docs (proposed rows for the `CLAUDE.md` table)

| Docs say | Use |
| --- | --- |
| project-overview Dashboard: separate Admin, Manager, Sales and Service staff dashboards | Plan 26: one `/dashboard`; "My work" (assigned to or owned by me) and "Overview" (my reach); each card needs its module's View and follows that list's scope; no role names in code |
| Plan 01 open question: a permission module for the dashboard | Plan 26: none; `GET /dashboard` is `@AuthenticatedOnly()` with per-section module checks; `REPORTS` gates `/reports` only |
| architecture invariant: "Forecast = sum(amount × stage probability) over open deals" | Plan 26: sum of `netAmount × probability / 100` over open deals (Awaiting Payment included), per currency and billing interval, rounded once per line |
| project-overview / build-plan "revenue" (undefined) | Plan 26: money received = live, non-test payments by `paidOn`, gross; invoiced = live tax invoices by `issueDate`, net and VAT |
| Reports scope (not defined) | Plan 26: module scope AND `REPORTS` scope on the same owner field; `ownerIds` only narrows |
| ui-tokens / globals.css `--chart-1` … `--chart-5` (a grey ramp) | Plan 26 (if Q10 is accepted): blue, green, amber, red and grey, light and dark values in plan 26 6.5, used only through `lib/chart-colors.ts` |
| ui-registry planned `KpiCard`, `FunnelChart`, `ForecastChart` | Plan 26: `KpiCard`, `FunnelChart`; no `ForecastChart` (open deals by stage table instead) |
| code-standards RTK tag list | Plan 26: reports reuse the `Dashboard` tag; no `Report` tag |
| progress-tracker: `DashboardPlaceholder` keeps `max-w-xl` until 26 | Plan 26 Part A deletes it |

### Not decided here

- The uncommitted edit in `client/src/lib/navigation.ts` (Deals moved above Companies; progress-tracker open item, 2026-12-23) is not this feature's. Part B adds the Reports item to the same file, so the developer should say whether to keep or drop that edit before Part B starts.
- Feature 25 is still `[~]` until the developer's browser test. Per `CLAUDE.md` ("Never start feature N+1 until the developer has seen feature N"), building Part A waits for that, or for the developer's word to mark it tested as was done for 24.
- No package outside the approved list is needed (`recharts` is approved and installed; the shadcn `chart` file comes through the shadcn CLI). No environment variable, no migration.
- Progress-tracker open decisions that touch this feature stay open: the combined test pass (role and scope tests are still missing app-wide; this plan adds its own to that list); "Feature 11: coloured badges for company statuses" (the Clients card uses text only).

### Answered 2026-12-23

- Questions 1 to 16: all as recommended. This includes question 10 (the developer agreed to the theme change: `--chart-1` to `--chart-5` become the palette in 6.5, in Part B) and question 11 (install the shadcn Chart component through the CLI, in Part B).
- The nine proposed rows are in the `CLAUDE.md` conflicts table as of this date.
- Feature 25 is marked tested at the developer's request, so Part A starts now. Part B starts after the developer has seen Part A.
- Still open: whether the uncommitted edit in `client/src/lib/navigation.ts` (Deals above Companies) is the developer's and should be kept. It must be answered before Part B edits that file.

---

# Part A2: the dashboard, redesigned

Written 2026-12-23 against `13291b1` plus the uncommitted Part A build. The developer saw Part A's grid of number tiles and rejected it: "I need a robust dashboard not like this. check vistahr and vistamanage for reference. I need charts stat cards and important data and easy to find".

A2 replaces the **look and layout** of `/dashboard`. It keeps all of Part A's server reads, the leads **Added between** filter, the parity rules (5.5) and the access rules (4.4, 5.1). It adds charts, short lists of real rows and a side column. Parts A and B above stay as written. Where A2 says otherwise, A2 applies to the dashboard.

**Moved forward from Part B into A2**

- The chart colour change in `globals.css` (the 6.5 values, approved in Q10), `npx shadcn@latest add chart` (approved in Q11), and `lib/chart-colors.ts`.
- The "Money received this month" card (Q15), with the list it opens. That list moves from Part B's `GET /reports/money/payments`, which needs Reports: View, to a billing list: `GET /payments` and the page `/billing/payments`. These need only Billing and Deals View, the same as the card (A2.4.3).
- `PaymentsService.receivedSummary` and `TaxInvoicesService.invoicedSummary` (5.2), used here for the last 12 months.
- `LeadsService.funnel` and `DealsService.wonWhere` (5.2), used here with three fixed periods and without `bySource` / `byOwner`.
- Open deals by stage, which is a per-stage breakdown that `DealsService.pipelineSummary` already reads in its one `groupBy`.
- `FunnelChart` and `MoneyChart` (6.3).

**Still in Part B**

- The `/reports` pages and tabs.
- `ReportPeriodPicker` and custom periods.
- Report scope as the intersection with `REPORTS` (5.3).
- The funnel by source and by person.
- Receivables ageing with its four late buckets on the billing list, and the top clients.
- Service work outcomes (on time, done late) with the **Due between** and **Outcome** filters.
- `AgeingChart`, `ServiceWorkChart` and the Reports nav item.

Part B's Money tab links its payment figures to `/billing/payments` instead of its own payments table. It links its invoiced figures to a tax invoice list if A2 Q1 is answered that way.

## A2.1 Goal

Everyone who signs in lands on a dashboard laid out like the vistamanage and vistahr ones, in vistacrm's calm look. Top to bottom, the page shows:

- A greeting with the company date and a refresh button.
- A row of four stat cards, each with an icon, a large figure and a comparison or detail line.
- An **Operations desk** with two tabs:
  - **Needs attention**: counted items that open their filtered lists.
  - **Today**: the reader's own follow-ups, next service work and new leads, as rows that open the record.
- One chart card with tabs:
  - **Money**: money received and invoiced by month, per currency.
  - **Deals**: open deals by stage.
  - **Leads**: the lead funnel.
- A side column with a service work ring, bills coming up and quick actions.

A salesperson sees their own work: their follow-ups, new leads, open deals and service work, with their own money, deals and leads in the charts. An admin or manager sees the business: money received, money still to pay, open deals and new leads for the whole company or their team. Their own follow-ups and work appear in the Today tab.

Every figure follows the scope of its list and opens that list with the same filters. Money is shown per currency and never added across currencies. The page works at 390 px and in dark view, and nothing relies on colour alone.

## A2.2 Scope

**In**

- `GET /dashboard` extended, with additive fields only (A2.4.1).
- Two new endpoints, loaded only when their chart tab is shown: `GET /dashboard/money` and `GET /dashboard/leads` (A2.4.2).
- The payments list: `GET /payments`, `GET /payments/summary` and the page `/billing/payments`, "Payments received" (A2.4.3).
- New read methods in the modules that own the data (A2.5.2).
- One additive field on each of two existing summaries:
  - `ReceivablesSummary.byCurrency[].latePeriods`.
  - The pipeline summary's `byStage` and `wonStageId`.
- The chart tokens and the shadcn `chart` component.
- New dashboard components, and a rebuilt `DashboardView` (A2.6).

**Out**

- Everything still in Part B (listed above).
- A "Recent activity" feed (A2.6.5, Q2).
- A header period control (A2.6.2).
- Drag-to-arrange cards, saved layouts, refresh on a timer, CSV.
- A tax invoice list, unless Q1 is answered differently.
- A "services without an assignee" item. It has no list to open, so it stays the caption Part A made.
- Any write, migration, event or audit row.

## A2.3 Prisma changes

**None.** No migration, no seed change, no new `Setting` key.

All the indexes used exist at `13291b1`:

- The indexes in the section 3 table.
- `Payment (companyId, paidOn)`: money received, the payments list and the month series.
- `TaxInvoice (companyId, issueDate)`: invoiced.
- `Lead (companyId, createdAt)`: the funnel cohort.
- `Lead.convertedDealId` (unique): the won step.
- `ServiceCycle (companyId, status, dueDate)` and `(companyId, assigneeId, status)`: the ring and the next work.
- `BillingCycle (companyId, status, dueDate)`: bills coming up.
- `FollowUp (assigneeId, status, dueAt)`: Today.

The section 3 rule stands: if a dashboard call takes more than 500 ms on real data, measure it with `EXPLAIN ANALYZE` before adding anything.

## A2.4 API contract

The `{ success, data }` envelope and the section 4 conventions apply: company dates as `YYYY-MM-DD`, money as decimal strings with the currency beside them, nothing added across currencies, no totals from the client.

### A2.4.1 `GET /dashboard` (extended)

The guard is unchanged: `@AuthenticatedOnly()`, with each section checking its own module (5.1). Every field below is added to the existing `Dashboard` type (4.1). Nothing is renamed or removed, so the rolled-back Part A parity run still holds.

```ts
type MoneyCount = { currency: string; amount: string; payments: number };

type Dashboard = {
  // ... every Part A field (today, monthStart, lastMonthStart, lastMonthEnd, me, myWork, overview)
  /** The same day of last month, or last month's last day if it is shorter (31 Mar -> 28/29 Feb). */
  lastMonthSameDay: string;
  /** The CURRENCY setting's default code; charts and cards show it first. */
  companyCurrency: string;

  overview: DashboardOverview & {
    leads: (/* Part A */ & {
      /** Leads added lastMonthStart..lastMonthSameDay, for a like-for-like comparison. */
      addedLastMonthToDate: number;
    }) | null;
    pipeline: (/* Part A */ & {
      /** Open stages in pipeline order, empty stages included. From the same groupBy (no extra query). */
      byStage: {
        stage: { id: string; name: string; probability: number; awaitingPayment: boolean };
        deals: number;
        withoutAmount: number;
        byCurrency: MoneyByInterval[];   // weighted rounded once per line, as 5.2
      }[];
      wonStageId: string | null;          // stage type WON of the default pipeline, found by type
    }) | null;
    receivables: { reach: Reach; byCurrency: (ReceivablesSummary['byCurrency'][number] & {
      /** Open periods with dueDate before company today. Also added to GET /billing-cycles/summary. */
      latePeriods: number;
    })[] } | null;
    serviceWork: (/* Part A */ & {
      /** Open work split for the ring; late + waitingDocuments + inProgress + notStarted = open. */
      states: {
        late: number;              // any open status, dueDate before today
        waitingDocuments: number;  // WAITING_DOCUMENTS, not late
        inProgress: number;        // IN_PROGRESS or IN_REVIEW, not late
        notStarted: number;        // NOT_STARTED, not late
      };
      /** Every open WAITING_DOCUMENTS piece, late or not (the list's status filter alone). */
      waitingDocumentsAll: number;
    }) | null;
    /** QUOTATIONS.view; QuotationsService.dashboardCounts without dealOwnerId. */
    quotations: { reach: Reach; awaitingAnswer: number; expiringNext7Days: number } | null;
    /** PROFORMAS.view. Proformas in the list's DRAFT state. */
    proformas: { reach: Reach; drafts: number } | null;
    /** BILLING.view and DEALS.view. Live payments not on a period yet (the WaitingPaymentsAlert count). */
    waitingPayments: { reach: Reach; count: number } | null;
    /** BILLING.view and DEALS.view (Q15, moved from Part B). */
    moneyReceived: {
      reach: Reach;
      /** Currencies with money in either window; company currency first, then A to Z. */
      byCurrency: {
        currency: string;
        thisMonth: string;          // paidOn monthStart..today
        payments: number;
        lastMonthToDate: string;    // paidOn lastMonthStart..lastMonthSameDay
        /** Whole percent, Decimal, half up; null when lastMonthToDate is 0. */
        changePercent: number | null;
      }[];
    } | null;
  };

  /** The reader's own rows, at most DASHBOARD_ROWS (5) each, plus the list total. */
  myRows: {
    /** TASKS.view. FollowUpsService.list view DUE, assigneeIds [me], sort dueAt, page 1. */
    followUps: { items: DashboardFollowUpRow[]; total: number } | null;
    /** CLIENT_SERVICES.view. ServiceCyclesService.list assigneeIds [me], open statuses, sort dueDate, page 1. */
    work: { items: DashboardWorkRow[]; total: number } | null;
    /** LEADS.view. LeadsService.list owner me, status NEW, sort -createdAt, page 1. */
    newLeads: { items: DashboardLeadRow[]; total: number } | null;
  };

  /** BILLING.view and DEALS.view. BillingCyclesService.list due NEXT_30_DAYS, sort dueDate asc, page 1, limit 5. */
  comingUp: { bills: { items: DashboardBillRow[]; total: number } | null };
};

type DashboardFollowUpRow = {
  id: string; type: FollowUpType; title: string | null; dueAt: string; allDay: boolean;
  late: boolean;                                   // dueAt before now
  record: { entity: ReassignEntity; id: string; name: string } | null;  // null when hidden (as the list)
};
type DashboardWorkRow = {
  id: string; status: ServiceCycleStatus; dueDate: string; late: boolean;
  periodStart: string; periodEnd: string | null; frequency: BillingInterval;
  service: { id: string; name: string }; client: { id: string; name: string | null };
};
type DashboardLeadRow = { id: string; name: string; createdAt: string; source: { id: string; name: string } | null };
type DashboardBillRow = {
  id: string; dueDate: string; status: BillingCycleStatus; currency: string;
  outstanding: string;                             // amount - paidAmount, server-side, Decimal
  client: { id: string; name: string | null };
};
```

The rows are slim copies of the list items. The dashboard service maps them from the owning list method's own result, so names the list hides stay hidden (`record: null`, `client.name: null`). The `actions` flags are dropped, because the dashboard writes nothing.

### A2.4.2 Chart endpoints (loaded only when their tab is shown)

Both routes use `@AuthenticatedOnly()`. When the reader lacks the section's View, `data` is `null` (not 403), the same as for `/dashboard` sections.

| Method | Path | Needs | Query DTO | Response `data` |
| --- | --- | --- | --- | --- |
| GET | `/dashboard/money` | `BILLING.view` and `DEALS.view` | none | `DashboardMoney \| null` |
| GET | `/dashboard/leads` | `LEADS.view` (the won step also needs `DEALS.view`, else `won: null`) | `DashboardFunnelDto` | `DashboardFunnel \| null` |

`DashboardFunnelDto` has one field:

- `period`: `'THIS_MONTH' | 'LAST_MONTH' | 'LAST_3_MONTHS'`. Rules: `@IsOptional() @IsIn(DASHBOARD_FUNNEL_PERIODS, { message: 'Choose a valid period' })`. Default `THIS_MONTH`.

The server works out the dates from company today. `LAST_3_MONTHS` runs from the first day of the month two months back to today.

```ts
type MoneyCell = {
  currency: string;
  received: string; payments: number;                    // live, non-test payments by paidOn, gross
  invoicedNet: string; invoicedVat: string; invoicedTotal: string; invoices: number; // live tax invoices by issueDate
};
type DashboardMoney = {
  reach: Reach;                       // narrowest of BILLING and DEALS
  from: string; to: string;           // first day of the month 11 months back .. company today
  currencies: string[];               // with any figure; company currency first
  months: { month: string /* YYYY-MM */; byCurrency: MoneyCell[] }[]; // exactly 12, oldest first, empty months included
  testPaymentsLeftOut: number;        // count only (Q5)
};
type DashboardFunnel = {
  reach: Reach;                       // LEADS reach
  period: 'THIS_MONTH' | 'LAST_MONTH' | 'LAST_3_MONTHS'; from: string; to: string;
  funnel: FunnelCounts;               // as 4.2: added, contacted, qualified, converted, won | null
  alsoCounted: { stillNew: number; attempted: number; unqualified: number; junk: number };
  wonStageId: string | null;
};
```

**Why the money and funnel reads are separate endpoints.**

- `/dashboard` draws the stat cards, the desk and the side column.
- The money series reads 12 months of payments and tax invoices, the heaviest reads on the page. Moving it out keeps the first load fast.
- The funnel has its own period control. Changing it reloads the funnel only, not the whole page.
- Deals by stage needs no extra call, because `pipelineSummary` already groups by stage.

### A2.4.3 Payments list (moved from Part B)

| Method | Path | Guard | Query DTO | Response `data` |
| --- | --- | --- | --- | --- |
| GET | `/payments` | `@RequirePermission(BILLING, 'view')`. Without `DEALS.view` the service returns an empty page (as `waiting` does) | `ListPaymentsDto` | `{ items: PaymentListRow[], total, page, limit }` |
| GET | `/payments/summary` | same | `PaymentFiltersDto` | `{ byCurrency: MoneyCount[] }` |

Both routes go on the existing billing controller. `/payments/waiting` and the `/payments/:id/...` routes stay as they are. Declare the static `summary` route before the `:id` routes.

`PaymentFiltersDto`:

| Field | Rules |
| --- | --- |
| `paidFrom?: string` | `@IsOptional() @Matches(DATE_PATTERN, { message: 'Enter a valid date' })`, and a real date |
| `paidTo?: string` | Same as `paidFrom`. Also `paidTo >= paidFrom`, else 400 on `paidTo`: "Choose a date on or after the first date" |
| `currencies?: string[]` | `toList`, `@ArrayMaxSize(MAX_LIST_FILTER_ITEMS)`, each `@Matches(/^[A-Z]{3}$/)` |
| `ownerIds?: string[]` | Deal owners. `toList`, `@ArrayMaxSize(MAX_LIST_FILTER_ITEMS)`, `@IsUUID('4', { each: true })`. ANDed with scope, so it only narrows |

`ListPaymentsDto extends PaymentFiltersDto` and adds:

- `page = 1` (`@IsInt @Min(1)`).
- `limit = 25` (`@IsInt @Min(1) @Max(100)`).
- A fixed sort: `paidOn desc, createdAt desc, id asc`.

```ts
type PaymentListRow = {
  id: string; paidOn: string; amount: string; currency: string; method: PaymentMethod; source: PaymentSource;
  client: { id: string; name: string | null };       // the billing list's client rule
  deal: { id: string; title: string; owner: { id: string; name: string } };
  billingCycleId: string | null;                      // null while waiting for the setup
  proforma: { id: string; number: string } | null;    // only with PROFORMAS.view, as `waiting` does
};
```

The rows follow the money-received definition exactly:

- `voidedAt: null`
- `testMode: false`
- inside `PaymentsService.scopeWhere` (the deal's owner is in DEALS ∩ BILLING scope)

That one where-builder feeds the list, the summary, the card and the chart, so they cannot disagree.

### A2.4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| No session | 401 | (as today) |
| `/payments*` without `BILLING.view` | 403 | (guard, as today) |
| Bad `period`, bad dates, `paidTo` before `paidFrom`, bad currency, more than 50 ids | 400 | the field message above |
| Unexpected | 500 | "The dashboard could not be loaded" (logs `[dashboard:get]`, `[dashboard:money]`, `[dashboard:leads]`) or "The payments could not be loaded" (logs `[payments:list]`, `[payments:summary]`). Logs hold ids and counts only |

This also closes the nit Part A left open, where an owning module's own error text showed instead of the dashboard's. `DashboardService` turns every failure that is not an `HttpException`, and every 5xx `HttpException` from a section, into its own 500 message. 4xx errors pass through unchanged.

### A2.4.5 Access and list parity for every new figure

| Figure | Needs | Scope | Opens (same filters; the list total equals the figure) |
| --- | --- | --- | --- |
| Money received this month (card) | BILLING + DEALS view | `PaymentsService.scopeWhere` | `/billing/payments?paid=<monthStart>..<today>&currency=<code>` (= `/payments/summary`) |
| Money chart, received in a month | same | same | `/billing/payments?paid=<first>..<last>&currency=<code>` |
| Money chart, invoiced in a month | same | tax invoice → period → `BillingCyclesService.scopeWhere` | not linked (Q1) |
| Still to pay / late (card) | BILLING + DEALS | billing scope | `/billing?status=UNPAID,PARTIAL` / `/billing?due=OVERDUE` (Part A links) |
| Bills late (desk) | same | same | `/billing?due=OVERDUE`; the count is the sum of `latePeriods` |
| Payments waiting for a set-up (desk) | same | payments scope | `/billing` (the `WaitingPaymentsAlert` there shows the same count) |
| Bills coming up (side) | same | same | each row opens `/billing?cycle=<id>`; "See all" opens `/billing?due=NEXT_30_DAYS` |
| Open deals, by stage | DEALS view | deals scope, `archivedAt: null` | `/deals?layout=list&stage=<id>` per stage; the card uses all open stage ids (Part A) |
| Lead funnel step | LEADS view | leads scope | `/leads?layout=list&added=<from>..<to>&status=<keys>`. Won opens `/deals?layout=list&stage=<wonStageId>`, labelled "Won deals" (Q7 as answered) |
| Leads added this month and last month to date | LEADS | leads scope | `/leads?layout=list&added=…` (the comparison line is text, not a link) |
| Quotations expiring in 7 days (desk) | QUOTATIONS view | quotation scope | `/quotations?expiring=7` |
| Proformas not sent (desk) | PROFORMAS view | proformas scope | `/proformas?status=DRAFT` |
| Service work ring: late / waiting / in progress / not started | CLIENT_SERVICES view | work scope | late: `/services?layout=list&due=OVERDUE`; waiting: `…&status=WAITING_DOCUMENTS&due=NEXT_30_DAYS,LATER`; in progress: `…&status=IN_PROGRESS,IN_REVIEW&due=NEXT_30_DAYS,LATER`; not started: `…&status=NOT_STARTED&due=NEXT_30_DAYS,LATER` |
| Waiting for client documents (desk) | same | same | `/services?layout=list&status=WAITING_DOCUMENTS` |
| Today rows | TASKS / CLIENT_SERVICES / LEADS view | each list's scope, narrowed to the reader | see below |

Where each Today row leads:

- **Follow-up row:** its record page (`/leads/<id>`, `/companies/<id>`, `/contacts/<id>` or `/deals/<id>`). When the record is hidden, `/follow-ups?assignee=<me>`.
- **Work row:** `/services?layout=list&who=<me>&work=<id>`.
- **Lead row:** `/leads/<id>`.
- **"See all":** the group's list with the same filters.

`due=NEXT_30_DAYS,LATER` means "due today or later". In `dueRange`, `NEXT_30_DAYS` is `gte today` and `LATER` is `gt today+30`; ORed together they are exactly the "not late" half. If the frontend agent finds that the Services list cannot carry `status` and `due` in the URL at the same time, it stops and reports. It does not drop a filter.

## A2.5 Service rules

### A2.5.1 Composition

- `DashboardService` stays composition only: no `PrismaService`, no writes, no audit rows, no events (5.1, 5.6, 5.8 and 5.9 are unchanged).
- New providers: `ProformasModule` (`ProformasService`) and `SettingsModule` (`SettingsService.currencies`, for `companyCurrency`). The backend agent exports `PaymentsService` and `TaxInvoicesService` from the billing module if they are not already exported.
- `GET /dashboard` runs its sections in one `Promise.all`. The default pipeline stages are still read once (Part A).
- **Shared reads at Own reach.** When the reader's reach on a module is OWN, the overview figure and the reader's own figure come from the same query, so the service reads it once. This applies to the follow-up counts (TASKS) and the service work summary (CLIENT_SERVICES).
- **Row lists.** Each row list calls the owning module's existing `list` method with fixed arguments and maps the result. There is no second "dashboard list" query, so a row can never appear that the list would hide.

### A2.5.2 New or extended read methods (one definition each)

| Module | Method | Notes |
| --- | --- | --- |
| deals | `pipelineSummary` (extended) | Adds `byStage` from the existing `groupBy(['stageId','currency','billingInterval'])`: deals, `withoutAmount` and `moneyLines()` per stage. Adds `wonStageId` from `stages`: the stage of type `WON`, found by type, never by name. No new query. |
| deals | `wonWhere(user)` | As 5.2 (Part B), without `alsoScope`: DEALS scope, `archivedAt: null`, stage type `WON`. |
| leads | `dashboardCounts` (extended) | Adds `addedLastMonthToDate`, using the same `createdFrom/To` fragment as the list. |
| leads | `funnel(user, { from, to })` | `groupBy(['status'])` over leads in scope, not archived, with `createdAt` in `[startOfDay(from), startOfDay(to + 1))` in the company time zone. Won = cohort leads that are `CONVERTED` and whose `convertedDeal` matches `DealsService.wonWhere(user)`; read only with `DEALS.view`. The steps come from the pure `funnelCounts(statusCounts)` in `leads/lead-funnel.ts` (definitions in 4.2 `FunnelCounts`). Part B adds `sourceIds`, `ownerIds` and `alsoScope` later. |
| quotations | `dashboardCounts` | Reused with `dealOwnerId` omitted (scope only). |
| proformas | `dashboardCounts(user)` → `{ drafts }` | Uses the list's `DRAFT` state where-fragment (the one function the list uses), in proforma scope. |
| billing | `BillingCyclesService.summary` (extended) | Adds `latePeriods` per currency, counted in the existing loop. No extra query. |
| billing | `BillingCyclesService.list` | Reused for bills coming up. `outstanding` comes from the existing `outstandingOf`. |
| billing | `PaymentsService.receivedSummary(user, filters)` | `groupBy(['currency'])` with `_sum.amount` and `_count` over `liveReceivedWhere(user, filters)`. That where = `scopeWhere` + `voidedAt: null` + `testMode: false` + the `paidOn` range + `currency in` + deal `ownerId in` (all ANDed). |
| billing | `PaymentsService.receivedByDay(user, { from, to })` | `groupBy(['paidOn','currency'])` over the same where. The card reads lastMonthStart..today once and splits it in TypeScript by DATE string. The chart reads 12 months once and rolls the days up into `YYYY-MM` keys. |
| billing | `PaymentsService.list(user, query)` | The list in A2.4.3, built on the same where. `testCount(user, { from, to })` gives `testPaymentsLeftOut`. |
| billing | `PaymentsService.waitingCount(user)` | A count over the `waiting` where (`scopeWhere`, `billingCycleId: null`, `voidedAt: null`). `waiting` uses the same fragment. |
| billing | `TaxInvoicesService.invoicedByDay(user, { from, to })` | `groupBy(['issueDate','currency'])` with `_sum.subtotal`, `_sum.vatAmount` and `_count`, where `voidedAt: null` and `billingCycle` matches `BillingCyclesService.scopeWhere(user)`. `invoicedTotal = subtotal + vat` in Decimal. |
| client-services | `ServiceCyclesService.stateCounts(user, filters)` | Two `groupBy(['status'])` over open work in scope, using the summary's `whereOf`: one where `dueDate < today` (late), one where `dueDate >= today` (not late). Gives `states` and `waitingDocumentsAll`. The pure `ringStates(lateByStatus, notLateByStatus)` lives in `service-cycle-rules.ts`. `late` must equal `summary.overdue`; a spec on the pure function and the parity run both check this. |
| client-services | `ServiceCyclesService.list` | Reused for the Today work rows. |
| follow-ups | `FollowUpsService.list` | Reused for the Today follow-up rows. |
| leads | `LeadsService.list` | Reused for the Today new-lead rows (status `NEW`, owner = the reader, sort `-createdAt`). |
| settings | `SettingsService.currencies(companyId)` | Only the default code is used. |

The rules of 5.2 apply in full. These quoted rules bind:

- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "Money uses `Decimal`, never floats." Sums come from `_sum` or `Decimal.plus`, and strings from `fixed(amount, currency)`. `changePercent` is `(this − last) / last × 100` in Decimal, rounded half up to a whole number. Only that rounded percent is turned into a number with `toNumber()`, because it is a percent, not money.
- "Records are archived (`archivedAt`) rather than hard-deleted …; archived records are excluded from lists and reports by default."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." The owning service provides each of the two where-fragments that cross modules: `wonWhere`, and the billing scope on tax invoices, as Part B planned.
- "Controllers contain no Prisma calls and no business logic."

### A2.5.3 Time and month buckets

- **Dates.** Company today, `monthStart`, `lastMonthSameDay` and the 12-month window come from `dashboardDays` (extended), using `user.company.timezone`.
- **DATE columns.** `paidOn`, `issueDate` and `dueDate` already hold company dates. A month key is `date.slice(0, 7)`, with no time zone conversion.
- **Instants.** `Lead.createdAt` and `FollowUp.dueAt` go through `startOfDay` / `startOfNextDay`, as in Part A.
- **Comparison.** "vs last month" compares this month so far with last month up to the same day (`lastMonthSameDay`), not with the whole of last month. Comparing part of a month with a full month would show a drop every month until its last day.
- **Current month.** It is drawn with a "so far" label ("Dec, so far").
- **Future dates.** Payments dated after today are not counted (`paidOn <= today`). Recording does not allow them, but the read does not rely on that.

### A2.5.4 Query budget

Measure this in the rolled-back run as Prisma queries per call. The backend agent counts them in the spec harness, or with a Prisma query event during that run only, never in production code.

- **`GET /dashboard`:** at most **60 queries**, all in parallel after the one stages read. Part A used about 27. A2 adds about 25: four row lists at about 3 each, the money card 1, waiting payments 1, proformas 1, overview quotations 2, the ring 2, and the bills list about 3. Sharing reads at Own reach saves about 5. Target: p95 under 400 ms on the dev data.
- **`GET /dashboard/money`:** 3 queries (payments by day, tax invoices by day, the test count).
- **`GET /dashboard/leads`:** 2 queries (the status groupBy, the won count).
- **Refresh:**
  - On open (`refetchOnMountOrArgChange: true`) and on tab focus, as decided in Q14.
  - A focus within 30 s of the last successful load does not refetch (`DASHBOARD_FOCUS_FLOOR_MS = 30_000`, client).
  - No timer.
  - The chart endpoints refetch with the main call, but only while their tab is shown.

### A2.5.5 Constants

- **Server** (`common/constants.ts`): `DASHBOARD_ROWS = 5`, `DASHBOARD_MONEY_MONTHS = 12`, `DASHBOARD_FUNNEL_PERIODS = ['THIS_MONTH','LAST_MONTH','LAST_3_MONTHS']`, plus Part A's `DASHBOARD_SOON_DAYS = 7`.
- **Client** (`lib/constants.ts`): mirrors `DASHBOARD_ROWS` and the funnel periods, and adds `DASHBOARD_FOCUS_FLOOR_MS`.

### A2.5.6 Transactions, events, audit

None, as in Part A.

## A2.6 Frontend contract

### A2.6.1 Layout, top to bottom

On desktop (`xl`), everything below the stat row splits into two columns, `grid-cols-[minmax(0,1fr)_22rem]` (vistahr's proportion). On a phone, everything is one column in the same order. The DOM order matches the visual order at every size, so keyboard and screen reader order match too.

1. **Header** (not a card): greeting, date, refresh.
2. **Stat row**: four `DashboardStatCard`s, `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`.
3. **Main column**:
   1. **Operations desk** (`OperationsDesk`): tabs "Needs attention (N)" and "Today".
   2. **Chart card** (`DashboardCharts`): tabs Money, Deals and Leads, only those the reader may see. Hidden when there are none.
4. **Side column**:
   1. **Service work** ring (`ServiceWorkRing`).
   2. **Bills coming up** (`BillsComingUp`).
   3. **Quick actions** (`QuickActions`).

The desk sits above the charts. Rows that need action are the "important data" the developer asked to find easily; the charts help with understanding, not with today's work.

Every panel is one `ContentSurface`: white, rounded, no border, `p-5`, never nested. Inner rows are separated by spacing or `divide-y divide-border/60`, not boxes. The page gap is `gap-4 md:gap-6`.

### A2.6.2 Header

- **Greeting.** An `h2`, because the page's `h1` "Dashboard" is already in `AppHeader`. It reads "Good morning, Sara", "Good afternoon, …" or "Good evening, …":
  - The hour is taken in the company time zone (`useCompanyTimeZone`): before 12 is morning, before 17 is afternoon, otherwise evening.
  - The name is the first name from the session. Without a name the greeting is just "Good morning".
- **Date.** Under the greeting, in `text-sm text-muted-foreground`: the company date in words from `useCompanyToday`, for example "Wednesday, 23 December 2026".
- **Refresh.** On the right, an outline icon button:
  - Size `size-10`, and `max-md:size-11` on phones.
  - `aria-label="Refresh the dashboard"`, Hugeicons `RefreshIcon`.
  - The icon spins while fetching (unless reduced motion is on), and the button is disabled while fetching.
  - It refetches `/dashboard` and the chart currently shown.
- **No period control.** Every figure on the dashboard is either about today (late, due, waiting) or has a fixed, labelled window: this month against last month to date, the last 6 or 12 months, or the funnel's own three periods. A page-wide period would change the meaning of half the cards and duplicate Part B's Reports. The funnel's period sits in its own tab, where it applies.

### A2.6.3 Stat cards (which four, by permissions and reach, never role names)

The pure function `statCardsFor(dashboard): StatCardSpec[]` in `lib/dashboard.ts` takes the first four available cards from one of two ordered lists.

**Business row.** Used when the reader has `BILLING.view` and `DEALS.view` and `overview.moneyReceived.reach` is TEAM or COMPANY. Someone who sees their team's or the whole company's money is running the business.

| # | Card | Icon (Hugeicons) | Figure | Detail line | Link |
| --- | --- | --- | --- | --- | --- |
| 1 | Money received this month | `MoneyReceive02Icon` | `thisMonth` of the `companyCurrency` line (or the first currency) | Arrow icon + "12% more than by this day last month" / "less", or "Nothing by this day last month". Other currencies as "+ USD 1,200" (at most 2, then "+N more") | money received link |
| 2 | Still to pay | `Invoice03Icon` | Outstanding, company currency first (`MoneyLines`, at most 2 lines) | "AED 4,200 late" with the alert icon in `text-destructive` when above 0, else "Nothing late" | `/billing?status=UNPAID,PARTIAL` |
| 3 | Open deals | `Agreement01Icon` | Number of open deals | Weighted value of the first line (company currency; one-time first, then /m, /q, /y), "+N more"; then "N waiting for payment" | all open stages |
| 4 | Leads added this month | `UserAdd01Icon` | `addedThisMonth` | "5 more than by this day last month" / "fewer", or "Same as by this day last month" | leads added this month |
| fill | Service work late | `Task01Icon` | `serviceWork.late` | "N due in 7 days" | `/services?layout=list&due=OVERDUE` |

**Own row.** Used by everyone else, usually readers at OWN reach: a salesperson who also does service work, or Service staff.

| # | Card | Icon | Figure | Detail | Link |
| --- | --- | --- | --- | --- | --- |
| 1 | Your follow-ups due | `Calendar03Icon` | `myWork.followUps` today + late | "N late" (alert icon, destructive), or "None late" | `/follow-ups?assignee=<me>` |
| 2 | New leads to contact | `UserAdd01Icon` | `myWork.leads.notContacted` | "N added this month" | `/leads?layout=list&status=new&owner=<me>` |
| 3 | Your open deals | `Agreement01Icon` | `myWork.deals.open` | "N waiting for payment" | own open stages |
| 4 | Your service work late | `Task01Icon` | `myWork.serviceWork.late` (destructive + icon when above 0) | "N due in 7 days" | `/services?layout=list&due=OVERDUE&who=<me>` |
| fill | Waiting for client documents | `FileAttachmentIcon` | `overview.serviceWork.waitingDocumentsAll` | "Asked, not yet received" | `/services?layout=list&status=WAITING_DOCUMENTS` |
| fill | Money received this month | as above | as above | as above | as above |

What each built-in role sees:

- **Salesperson** (Sales: everything at Own): follow-ups, new leads, open deals, service work late.
- **Service staff**: follow-ups, service work late, waiting for documents, and "Service work due in 7 days" as the fourth.
- **Admin and Manager**: money received, still to pay, open deals, leads added.

With fewer than four available, the row shows what there is, and a single card is not stretched. With none, the row is left out.

The Hugeicons names above are proposals. The frontend agent picks the final names from `@hugeicons/core-free-icons`, and each must exist in the installed package.

**How `DashboardStatCard` looks.** A quiet `ContentSurface`, with no coloured fill and no gradient. The whole card is one Next `Link` (`min-h-11`, focus ring).

- **Icon chip** (left): `size-10 rounded-xl bg-primary/10 text-primary`. It switches to `bg-destructive/10 text-destructive` only when the figure is a late count above 0. The chip is decorative (`aria-hidden`).
- **Label**: `text-sm text-muted-foreground`.
- **Figure**: `text-2xl font-semibold tabular-nums`; money through `MoneyValue`.
- **Detail**: `text-xs text-muted-foreground`.
- **Comparison arrow**: Hugeicons `ArrowUpRight01Icon` or `ArrowDownRight01Icon`, in the same muted colour and always with words. Colour never says whether a change is good or bad, so nothing relies on colour.
- **Accessible name**: label, then figure, then detail.

### A2.6.4 Operations desk

One `ContentSurface` titled "Operations desk", with the reach caption on the right ("Your team"). It uses shadcn `Tabs` (already installed) with two tabs:

- **Needs attention**, with a small `Badge variant="secondary"` showing how many items are above 0.
- **Today**.

The desk opens on Needs attention when it has any item, else on Today. The chosen tab is remembered in `localStorage` under `vista.dashboard.desk`.

**Needs attention.** A `grid sm:grid-cols-2 gap-2` of `AttentionItem` rows. Each row is an icon chip, a label and a count, and the whole row is a link (`min-h-11`, hover `bg-muted/50`). An item shows only when its count is above 0 and its section is not `null`. Late items come first, then items waiting on someone:

1. Service work late: `overview.serviceWork.late`. Late chip, alert icon, and the label says "late".
2. Bills late: `Σ receivables.byCurrency[].latePeriods`. The label also gives the late amount in the first currency: "AED 4,200 late".
3. Follow-ups due today or late: `overview.followUps.dueToday + late` → `/follow-ups`. The list's Due view shows the same number (Part A).
4. Lead follow-ups due: `myWork.leads.followUpLate + followUpToday`. Own only; opens the leads list's follow-up filter with `owner=<me>`.
5. Quotations expiring in 7 days: `overview.quotations.expiringNext7Days`.
6. Waiting for client documents: `overview.serviceWork.waitingDocumentsAll`.
7. Deals waiting for payment: the awaiting count from `overview.pipeline` → the awaiting stage.
8. Clients waiting for their first payment: `overview.clients.settingUp` → `/clients?status=SETTING_UP`.
9. Payments not on a bill yet: `overview.waitingPayments.count` → `/billing`.
10. Proformas not sent: `overview.proformas.drafts` → `/proformas?status=DRAFT`.
11. New leads not contacted: `overview.leads.notContacted` → `/leads?layout=list&status=new`.

Only items 1 and 2 use the late (destructive) chip. The others use the neutral `bg-muted text-muted-foreground` chip. When nothing needs attention, the tab shows a check icon and "Nothing needs attention right now."

**Today.** Up to three short groups, each shown only when its `myRows` part is not `null`. Each group has a `text-sm font-medium` heading, the total ("3 of 7") and a "See all" link.

- **Your follow-ups.** Up to 5 rows. Each row shows:
  - the type icon (the follow-ups list's own icon map);
  - the title, or the type word ("Call");
  - the record name;
  - the due text in company time: "Today 14:00", "Today", or "Late · 2 days" with an alert icon and the word.

  A row opens its record, or the follow-ups list when the record is hidden. Empty: "No follow-ups due today."
- **Your next service work.** Up to 5 rows, late ones first (the list's due-date order). Each row shows:
  - the client name, or "Hidden company";
  - the service name;
  - the period ("Dec 2026", "Q4 2026"), from the work list's own period formatter;
  - the due date: "Due 31 Dec", or "Late · due 20 Dec" with the icon.

  A row opens the work sheet. Empty: "No open service work for you."
- **New leads to contact.** Up to 5 rows, each with the name, the source and when it was added ("Added today", "2 days ago"). A row opens the lead. Empty: "No new leads waiting."

Rows are separated with `divide-y divide-border/60`. Each row is `min-h-11 py-2.5`, and the whole row is a link.

### A2.6.5 Recent activity: left out (Q2)

A feed like vistamanage's is not cheap to make safe here:

- **The change history.** The audit log keeps old and new values, personal details included (feature 08). History names are resolved per reader, record by record. A feed across records would need every module's `viewWhere` plus that per-reader hiding.
- **Notes and calls.** An activity feed is scope-safe through `viewWhere`, but it would mostly show colleagues' notes, which is not "important data".

A2 leaves the feed out. The Today tab and the side column show the useful rows instead.

### A2.6.6 Chart card

One `ContentSurface` with `Tabs`: **Money**, **Deals** and **Leads**.

- A tab shows only when its section is not `null` (`overview.moneyReceived`, `overview.pipeline`, `overview.leads`).
- The chosen tab is remembered in `localStorage` under `vista.dashboard.chart`. The default is the first tab shown.
- A tab's endpoint is called only while that tab is shown (RTK `skip`).

Every chart is built the same way:

- a shadcn `ChartContainer` inside a parent of fixed height (`h-64 md:h-72`);
- `accessibilityLayer`, a legend in words and a tooltip;
- no animation when reduced motion is on;
- a `figure` with a `figcaption`;
- a **Show as table** toggle button (`aria-expanded`) that shows the same numbers in a shadcn `Table`. The table is the text version of the chart and stays in the DOM as `sr-only` while hidden.

**Money** (`MoneyChart`)

- **Bars.** Grouped bars per month:
  - **Received**: `chart-1`, blue.
  - **Invoiced**: `chart-5`, grey. The bar is net + VAT, so gross is compared with gross; the tooltip and the table split net and VAT.
- **Range.** Two `Button`s inside the existing `ButtonGroup`, with `aria-pressed`, switch between **6 months** (the default, which fits 390 px) and **12 months**. `ToggleGroup` is not installed. The switch slices the one 12-month response in the browser, with no new request.
- **Currency.** A currency `Select` shows only when `currencies.length > 1`, defaulting to `companyCurrency`. The chart shows one currency at a time, so an axis never mixes currencies. The y-axis uses short numbers ("12k") in that currency; the tooltip shows the full `formatMoney` amount.
- **Totals line** under the chart: "Received AED 84,500 · Invoiced AED 80,000 in 6 months", and "2 test payments left out" when there are any.
- **Table links.** Each received cell links to `/billing/payments` for that month and currency. Invoiced cells are plain text (Q1).
- **Empty:** "No money received or invoiced in the last 12 months."

**Deals** (`DealStageChart`)

- **Bars.** One horizontal bar per open stage, in pipeline order. Bar length is the number of deals (`chart-1`), with the count printed at the end of the bar. The Awaiting Payment bar uses the same colour and its stage name.
- **Why counts.** The money in a stage mixes currencies and billing periods, so a bar of money would mislead. Counts make an honest bar, and the table shows the money line by line.
- **Stage table** below the chart:
  - Stage, linking to `/deals?layout=list&stage=<id>`.
  - Deals.
  - Value and Weighted, each as `MoneyLines` per currency and billing period, with `showOneTime`.
- "N deals without an amount" shows when there are any.
- **Empty:** "No open deals."

**Leads** (`FunnelChart`)

- **Period.** A `Select` with This month (the default), Last month and Last 3 months. It calls `/dashboard/leads?period=`.
- **Bars.** Horizontal bars, Added → Contacted → Qualified → Converted → Won (`chart-1`), each labelled with the count and "% of added". When `won` is null, Won shows "—" and "You can't see deals".
- **Also counted** below the bars: "Also: 4 still new, 2 tried to reach, 3 unqualified, 1 junk".
- **Step list.** Each step links to the leads list with `added` and `status`:

  | Step | `status` filter |
  | --- | --- |
  | Added | none |
  | Contacted | `contacted,qualified,unqualified,converted` |
  | Qualified | `qualified,converted` |
  | Converted | `converted` |
  | Won | links to "Won deals" instead |

- **Empty:** "No leads added in this period."

### A2.6.7 Side column

**Service work** (`ServiceWorkRing`), shown when `overview.serviceWork` is not null.

- **Ring.** A donut (recharts `Pie` inside `ChartContainer`, inner radius about 60%) with four segments:

  | Segment | Colour |
  | --- | --- |
  | Late | `chart-4` |
  | Waiting for documents | `chart-3` |
  | In progress | `chart-1` |
  | Not started | `chart-5` |

  The centre shows the open total and the word "open".
- **Legend.** Beside the ring on desktop, under it on phones. One link row per segment: a colour dot, the label, the count, and the percent of open work. The words carry the meaning; the dot is decoration.
- **Under the legend:** the reach caption, and "N due in 7 days", which links to the next-7-days list.
- **Empty:** "No open service work."

**Bills coming up** (`BillsComingUp`), shown when `comingUp.bills` is not null.

- Up to 5 rows. Each row shows the client, the due date ("Due 2 Jan"), and the outstanding amount, right-aligned with `tabular-nums`.
- A row opens the billing period sheet. "See all" opens the next-30-days list.
- **Empty:** "No bills due in the next 30 days."

**Quick actions** (`QuickActions`)

A `grid grid-cols-2 gap-2` of outline `Button`s, 40 px high (44 px on phones). Each shows only when the reader has the same right as the real button. These gates are for usability only; the API remains the security boundary.

| Action | Needs | What it does |
| --- | --- | --- |
| **Add lead** | `LEADS.create` | Opens `LeadFormSheet` on the dashboard; `onCreated` goes to the new lead |
| **Add deal** | `DEALS.create` | Opens `DealFormSheet` |
| **Add company** | `ACCOUNTS.create` | Opens `AccountFormSheet` |
| **Collect a payment** | `BILLING.create` (the right the Record payment button needs) and `DEALS.view` | Links to `/billing?status=UNPAID,PARTIAL`, where each bill has Record payment. Payments are always recorded on a bill, so there is no standalone dialog |
| **Services board** | `CLIENT_SERVICES.view` | Links to `/services` |
| **Follow-ups** | `TASKS.view` | Links to `/follow-ups`. A follow-up is added on its record, so there is no standalone add |

The panel shows at most 4: the first available in that order. It is hidden when none are available.

### A2.6.8 States

- **First load.** `DashboardSkeleton` (rebuilt) has the shape of the page: a header line, four stat card blocks, the desk with 5 row blocks, the chart panel (`h-72`) and three side panels. It has `role="status"`, `aria-busy` and `aria-label="Loading the dashboard"`.
- **Refetch.** The content stays on screen while the refresh icon spins.
- **Error on `/dashboard`.** The existing `Alert`, "The dashboard could not be loaded.", with **Try again**.
- **Error on a chart endpoint.** An error inside that card, "The chart could not be loaded.", with Try again. The rest of the page keeps working.
- **Chart loading.** A `Skeleton` of the chart's height inside the card.
- **Empty.** Each panel shows its own sentence, as listed above. When every section is `null`, the page shows the existing message: "There is nothing for you here yet. Ask an admin to give your role access to leads, deals, follow-ups or service work."
- **Live region.** None. The dashboard has no mutations, and the quick action sheets keep their own feedback.

### A2.6.9 Accessibility and phone

**Accessibility**

- **Never colour alone.**
  - Late states use an icon and the word "late".
  - Chart series have legends in words, plus tables.
  - Ring segments are listed with their counts.
  - The comparison arrow comes with words.
- **Dark view.** Charts must be readable in dark view through the 6.5 token values. Each series needs at least 3:1 contrast against `--card`. The frontend agent measures this and, if a value falls short, adjusts only its lightness. docs-keeper records the final values in `ui-tokens.md`.
- **Keyboard and screen readers.** Focus order follows the DOM. Tabs use the shadcn keyboard model. Every row and card is a single link with a full accessible name.

**Phone, at 390 px**

- One column; the stat cards stack, about 88 px tall each.
- The desk tabs ("Needs attention 5", "Today") and the chart tabs fit on one line.
- The money chart defaults to 6 months, with short month labels ("Jul").
- The ring stacks above its legend.
- Quick actions are 2 × 2, with 44 px targets (`max-md:h-11`).
- Only tables scroll sideways.

### A2.6.10 Files

**Reused**

- `MoneyLines`, for stat card money and the stage table.
- `MoneyValue` / `formatMoney`.
- `dashboardLinks`, extended in `lib/dashboard.ts` with `moneyReceived(from, to, currency)`, `serviceRing(state)`, `funnelStep(step, from, to)`, `proformaDrafts()`, `waitingDocuments()`, `billingCycle(id)`, `workSheet(id, me)` and `followUpRecord(row, me)`.
- `REACH_LABEL`, `LATE_TEXT_CLASS`, `hasAmount`.
- `ContentSurface`, `useCompanyToday`, `useCompanyTimeZone`, `PermissionGate`.
- shadcn `Tabs`, `Badge`, `Button`, `ButtonGroup`, `Select`, `Table`, `Skeleton`, `Alert`, `Tooltip`.
- `LeadFormSheet`, `DealFormSheet`, `AccountFormSheet`.

**Removed**

- `DashboardSection` and `KpiCard`. Their only user, the tile grid, is gone. Delete both files and move their registry entries to "Removed". Their late-colour rule moves to `AttentionItem` and `DashboardStatCard`.

**New** (register each in `ui-registry.md`)

- `components/dashboard/DashboardView.tsx`, rebuilt with the layout in A2.6.1.
- `components/dashboard/`: `DashboardHeader.tsx`, `DashboardStatCard.tsx`, `OperationsDesk.tsx`, `AttentionItem.tsx`, `TodayList.tsx`, `DashboardCharts.tsx`, `MoneyChart.tsx`, `DealStageChart.tsx`, `FunnelChart.tsx`, `ServiceWorkRing.tsx`, `BillsComingUp.tsx`, `QuickActions.tsx`, `DashboardSkeleton.tsx`.
- `components/billing/PaymentsManagement.tsx`, the payments list:
  - `ListPageLayout` with the toolbar.
  - Filters: **Paid between** (two `DatePicker`s), **Currency** (`MultiFilterSelect`), and **Owner** (`OwnerFilterSelect`, only when the reader's reach is wider than Own).
  - `ActiveFilterChips` and `ListPagination`.
  - A totals line per currency, from `/payments/summary`.
  - A row opens `/billing?cycle=<id>`, or the deal while the payment is still waiting for a set-up.
- `client/src/app/(protected)/billing/payments/page.tsx`, with the `PAGE_META` title "Payments received".
- A "Payments received" link in the `/billing` toolbar area. It is not a nav item.
- `lib/chart-colors.ts`, the only place chart colours are named (A2.6.12).
- In `lib/dashboard.ts`: `statCardsFor`, `attentionItemsFor` and `greetingFor(hour)`.

### A2.6.11 RTK Query

**`dashboardApi.ts`**

- `getDashboard` (already exists; `providesTags: ['Dashboard']`).
- `getDashboardMoney: query<DashboardMoney | null, void>` → `GET /dashboard/money`.
- `getDashboardFunnel: query<DashboardFunnel | null, FunnelPeriod>` → `GET /dashboard/leads?period=`.
- Both new endpoints: `providesTags: ['Dashboard']` and `refetchOnMountOrArgChange: true`.
- A `useDashboardFocusRefetch` hook in `components/dashboard/` applies the 30 s floor. It replaces RTK's plain `refetchOnFocus` for these three queries.

**`billingApi.ts`**

- `listPayments: query<Paginated<PaymentListRow>, PaymentListArgs>` and `getPaymentsSummary`.
- Both use `providesTags: ['Billing']`, the existing billing tag, so recording or voiding a payment refreshes them.

No new tag type and no mutation.

### A2.6.12 Chart colours and the shadcn chart component (approved; moved from Part B)

1. **Install.** Run `npx shadcn@latest add chart` from `client/`. It must add only `components/ui/chart.tsx`, against the installed `recharts ^3.11.3`. If the CLI wants to change the recharts version, add another package or edit any other file, stop and report. Do not edit the generated file.
2. **Tokens.** Set `--chart-1` … `--chart-5` in `globals.css` (`:root` and `.dark`) to the 6.5 values: blue, green, amber, red, grey. This is the theme change the developer approved; nothing else in `globals.css` changes.
3. **Palette file.** `lib/chart-colors.ts` exports one `ChartConfig` per chart. Each series key maps to `var(--chart-n)`, with a label in words:

   | Series key | Token | Label |
   | --- | --- | --- |
   | `received` | `chart-1` | "Received" |
   | `invoiced` | `chart-5` | "Invoiced" |
   | `deals` | `chart-1` | — |
   | `funnel` | `chart-1` | — |
   | `late` | `chart-4` | "Late" |
   | `waiting` | `chart-3` | "Waiting for documents" |
   | `inProgress` | `chart-1` | "In progress" |
   | `notStarted` | `chart-5` | "Not started" |

   Recharts reads them as `fill="var(--color-<key>)"` through `ChartContainer`. App code has no inline `style` props, no raw colours and no `dark:` classes.

## A2.7 Tests

Lean testing (developer decision). Pure unit specs are written together with the code. There is no `test-writer` run and no client test runner.

**Unit specs**

- `dashboard/dashboard-days.spec.ts` (extended):
  - `lastMonthSameDay` for 31 Mar (gives 28 or 29 Feb), 30 Jan and the 1st of a month.
  - The 12-month window start across a year boundary.
- `billing/money-received.spec.ts`:
  - By-day rows split into this month and last month to date by DATE string.
  - `changePercent` rounding: half up, negative values, and null when last month is 0.
  - Currencies never merged; the company currency first.
  - Voided and test payments excluded by the where-builder (assert the fragment).
  - Only `paidOn <= today` counts.
- `billing/money-months.spec.ts`:
  - 12 month keys, oldest first, with empty months present.
  - Payments and tax invoices merged per month and currency.
  - `invoicedTotal = net + vat`, in Decimal.
- `client-services/ring-states.spec.ts`:
  - The four states add up to the open total.
  - Late counts work in every open status.
  - `waitingDocumentsAll` = late waiting + waiting not late.
  - `late` equals the summary's overdue for the same rows.
- `leads/lead-funnel.spec.ts`:
  - Each status lands in the right steps.
  - Junk counts in Added only.
  - Won is null without DEALS view.
  - The period presets from a given company today (Dubai time zone; 1 Jan and 31 Mar).
- `deals/pipeline-summary.spec.ts` (extended):
  - `byStage` in pipeline order, empty stages included.
  - Weighting per stage, rounded once per line.
  - The stage lines add up to the totals line for each currency and interval.
- `billing/payments-dto.spec.ts`: bad dates, `paidTo` before `paidFrom`, the currency format, and 51 ids.
- `dashboard/dashboard.service.spec.ts` (extended):
  - Each new section is null without its View.
  - Rows are mapped from the list result, without `actions`.
  - Shared reads at Own reach call the owning method once.
  - Failure mapping: 5xx and unknown errors become the dashboard's 500; 4xx errors pass through.
- Guard metadata:
  - `/dashboard/money` and `/dashboard/leads` carry exactly `@AuthenticatedOnly()`.
  - `/payments` and `/payments/summary` carry `@RequirePermission(BILLING, 'view')`.

**Rolled-back dev DB run (orchestrator)**

This extends Part A's `b26.ts` run. It runs for Super Admin, Admin, a Manager with a team, Sales and Service staff.

- **Parity.** Each new figure must equal the list it opens with the same filters:
  - The money card, per currency, against `/payments/summary`; its payment count against the `/payments` total.
  - Each chart month's received figure against `/payments/summary` for that month. The 12-month invoiced sums against a direct count of live tax invoices in scope.
  - Every Needs attention count against its list's total.
  - Each ring segment against `/service-cycles` with that segment's filters.
  - Each stage bar against `/deals?stage=`.
  - Each funnel step against `/leads?added&status`.
  - The summed `latePeriods` against the `/billing-cycles?due=OVERDUE` total.
  - The Today rows against the first page of each list with the same filters: same ids, same order.
  - Bills coming up against page 1 of `/billing-cycles?due=NEXT_30_DAYS&sort=dueDate`.
- **Access.**
  - Service staff get `null` for money, pipeline, leads, quotations, proformas, waiting payments and bills, and `null` data from `/dashboard/money` and `/dashboard/leads`.
  - Sales sees only their own records; the Manager sees the team's.
  - A custom role with BILLING at Company and DEALS at Own sees only its own money.
- **Money.**
  - Two currencies are never added together.
  - A voided payment and a test payment are left out; the test payment is counted in the note.
  - A payment on the last day of a month lands in that month.
  - A payment recorded today shows on the card and in the current month.
- **Budget and safety.** `GET /dashboard` makes at most 60 queries for each role, with the timing logged. Row counts are unchanged after the rollback.

**Manual test (the developer)**

Use three logins: Admin, a Manager with one salesperson in the team, and that salesperson.

1. As the salesperson, open the app.
   - The greeting shows your name and today's date.
   - The four cards are your follow-ups, new leads to contact, your open deals and your late service work.
   - Each card opens its list, showing the same number.
2. Today tab: your follow-ups, next service work and new leads are listed with names. Clicking one opens it.
3. Needs attention: each item opens a list with the same count. Finish a follow-up, come back to the browser tab, and the count goes down (refresh on focus).
4. Chart card, still as the salesperson:
   - Money shows only payments on your deals.
   - Deals shows your open deals by stage.
   - Leads shows your funnel for This month; switch to Last 3 months and the numbers change.
5. As Admin:
   - The cards are money received this month (with the comparison), still to pay with the late amount, open deals with weighted value, and leads added this month.
   - Money received opens Payments received, which shows the same total.
6. Record a payment in USD on a bill, then come back. The money card shows a USD line and the Money chart gets a currency switch. AED and USD are never added together.
7. Service work ring: each segment opens the Services list with the same count. A row in Bills coming up opens that bill.
8. Quick actions: Add lead opens the lead sheet. The salesperson has no Collect a payment button (no Billing create).
9. As the Manager: figures say "Your team" and include the salesperson's records. Today shows only the Manager's own.
10. On a phone at 390 px and in dark view:
    - One column; charts are readable.
    - Every chart colour is easy to tell apart.
    - Tables scroll sideways; every target is easy to tap.

## A2.8 Work split

No `db-schema` run, because there is no Prisma change. Sections A2.3 to A2.6 are complete for the recommended answers, so the two builders run in parallel.

**`backend-api`**

- The A2.5.2 read methods.
- The extended `GET /dashboard` and the two chart routes.
- `GET /payments` and `GET /payments/summary`.
- The `latePeriods`, `byStage` and `wonStageId` additions.
- The error-mapping nit fix (A2.4.4).
- Constants and unit specs.
- `library-docs.md`: only if a Prisma behaviour, such as `groupBy` keys on DATE columns, needs a note.

**`frontend-ui`**

- The shadcn `chart` install and the chart tokens (A2.6.12).
- Types, plus the `dashboardApi` and `billingApi` endpoints.
- The rebuilt `DashboardView` and the new components.
- The payments page and its link from `/billing`.
- Removing `DashboardSection` and `KpiCard`.
- States, accessibility and the phone layout.

**Then, in order**

1. **Orchestrator.** Server and client typecheck, lint, build and unit tests; the rolled-back run in A2.7; a browser check at desktop width, 390 px and dark view if possible.
2. **`invariant-reviewer`.** Focus:
   - no figure wider than its list;
   - rows only from the owning list methods;
   - Decimal end to end;
   - month buckets from DATE strings;
   - no colour alone;
   - chart colours only through `lib/chart-colors.ts`;
   - quick actions gated by the real rights.
3. **`docs-keeper`.** Updates `build-plan.md`, `progress-tracker.md` and `ui-registry.md`: the new patterns, `KpiCard` and `DashboardSection` removed, `FunnelChart` registered, `ForecastChart` dropped. The orchestrator adds the agreed `CLAUDE.md` rows (below).

## A2.9 Open questions (A2)

### For the developer (plain words, each with a recommended answer)

1. **Invoiced figures have no list to open yet.** The Money chart shows money received next to what was invoiced (the Tally tax invoices). Money received opens the new Payments received list, but the app has no list of tax invoices, so invoiced figures cannot open one.
   - **Recommended:** show invoiced figures as plain numbers, not clickable, for now. Add a tax invoice list with Part B's Money report.
   - Other choice: build a small tax invoice list now, which makes A2 bigger.
2. **A "Recent activity" feed.** The reference dashboards have one. Here it would either have to read the change history across records, which holds personal details and needs hiding for each reader, or show colleagues' notes and calls.
   - **Recommended:** leave it out. The "Today" tab (your follow-ups, next work and new leads) and "Bills coming up" give the useful rows instead.
   - Other choice: a feed of only the newest payments and the newest leads, each taken from its own list, as a third desk tab.

### Carried forward, still open

- **The uncommitted edit in `client/src/lib/navigation.ts`** (Deals moved above Companies). It is not part of this feature, and no agent made it. A2 adds only a `PAGE_META` entry for `/billing/payments` to that file. The frontend agent must leave the Deals and Companies order exactly as it finds it. The developer still needs to say whether to keep or drop that edit before anything else that touches the file is committed.

### Proposed rows for the `CLAUDE.md` conflicts table (if A2 is accepted)

| Docs say | Use |
| --- | --- |
| Plan 26 Part A: the dashboard is a grid of number tiles ("My work", "Overview") with `KpiCard` and `DashboardSection` | Plan 26 A2: a header; four stat cards chosen by reach; an Operations desk (Needs attention, Today); a chart card (Money, Deals, Leads); a side column (service work ring, bills coming up, quick actions). `KpiCard` and `DashboardSection` are removed (developer direction, 2026-12-23) |
| Plan 26 Q15 / Part B: the money received card and its payments list come with Part B, as `GET /reports/money/payments` | Plan 26 A2: they come in A2, as `GET /payments` and `/payments/summary` (BILLING view, DEALS view) and the page `/billing/payments`; Part B links there (developer direction, 2026-12-23) |
| Plan 26 Part B: chart colours, the shadcn `chart` component, `FunnelChart`, `MoneyChart`, `LeadsService.funnel` and open deals by stage come with Part B | Plan 26 A2: they come with A2, and Part B reuses them (developer direction, 2026-12-23) |
| `ReceivablesSummary` (plan 22): `outstanding`, `overdue`, `dueNext30Days`, `periods` | Plan 26 A2: also `latePeriods` per currency |
| Plan 26 Q14: refresh on open and on tab focus | Plan 26 A2: the same, with at least 30 seconds between refreshes on focus |

### A2 status, 2026-12-23

- The developer asked for this redesign ("I need a robust dashboard not like this. check vistahr and vistamanage for reference. I need charts stat cards and important data and easy to find"). Building started the same day on the recommended answers, which the developer has not yet confirmed: invoiced figures shown without a list link until Part B; no "Recent activity" feed; "vs last month" compares with last month up to the same day. Each is cheap to change after they see it.
- The five proposed `CLAUDE.md` rows for A2 are NOT added yet; they wait for the developer to see the dashboard.
- Still open: whether the uncommitted edit in `client/src/lib/navigation.ts` is the developer's. A2 adds one page title entry there and leaves the order alone.

## A2.10 Leads by staff, and compact stat cards (developer direction, 2026-12-24)

The developer, after seeing the Bklit version: "still looks bad. for superadmin admins manager show the leads received and contacted or atc or converted count by each staff name like a count in today tab".

### Who sees it

- Anyone whose `LEADS.view` scope is Team or Company (Super Admin, Admin, Manager by default). Own-scope readers (Sales) get `null`. No role names in code (plan 26 rule).
- The rows are the reader's lead reach: Team = their team's owners, Company = everyone. Built on the leads list's own scope where-builder, with `companyId`, never wider.

### Definition (one definition, same as the funnel)

- Leads **received** in the period: not archived, `createdAt` in the period (company time zone), by `ownerId`. Uses `createdRangeWhere` / `lead-created-range.ts`, as the funnel and the leads "Added between" filter do.
- For those leads, how many are **now** at each status: `NEW`, `ATC` (shown "Tried to contact"), `CONTACTED`, `QUALIFIED`, `CONVERTED`, and `UNQUALIFIED` + `JUNK` together as "Closed". "Received" is the sum. Status is the current status, not the history (no status-change times are stored).
- Periods: `TODAY` (default), `THIS_MONTH`, `LAST_MONTH` (validated DTO, like the funnel's).

### Route

`GET /dashboard/leads-by-owner?period=TODAY|THIS_MONTH|LAST_MONTH`, `@AuthenticatedOnly()`, `LEADS.view` checked inside, `null` for Own scope.

```ts
type DashboardLeadsByOwner = {
  period: "TODAY" | "THIS_MONTH" | "LAST_MONTH";
  from: string; // DATE, inclusive
  to: string;   // DATE, inclusive
  reach: "TEAM" | "COMPANY";
  rows: {
    owner: { id: string; name: string; active: boolean };
    received: number;
    new: number; atc: number; contacted: number; qualified: number; converted: number; closed: number;
  }[];               // owners with at least one lead received in the period, by received desc then name; at most 50
  totals: { received: number; new: number; atc: number; contacted: number; qualified: number; converted: number; closed: number };
} | null;
```

One `groupBy` on `ownerId, status`; owner names from a second query on the ids found. No raw SQL. Unit spec for the folding (statuses into columns, totals, order).

### Screen

- In the Operations desk **Today** tab, above the reader's own rows, a "Leads by staff" table, with a period switch (Today, This month, Last month). Columns: Staff, Received, Tried to contact, Contacted, Qualified, Converted, Closed; a totals row. Every non-zero count links to `/leads?layout=list&owner=<id>&added=<from>,<to>&status=<status>` (Received: no status), the totals row the same without `owner`; the link's list total must equal the count. Names only; no emails or phones.
- Dense table, small coloured status dots in the header matching the lead status badge colours (through the existing lead status helpers). On phones: Staff, Received, Contacted, Converted, with the rest hidden behind a horizontal scroll.
- Empty: "No leads received today." etc.

### Stat cards, compact

- Copy the reference's stat card shape (vistamanage dashboard, first row): one compact horizontal card about 80 px high: tinted round icon chip on the left; small uppercase label above a large figure; on the right, a small caption or comparison ("12 vs last month"), aligned to the figure's baseline. No progress bars, no empty space below; every card the same height; four in a row on desktop, two on tablets, one on phones.

## A2.11 Rankings picked from the developer's Zoho dashboard (developer direction, 2026-12-24)

The developer showed their Zoho CRM dashboard: "pick if something usefull to show here". Picked, because the data exists here and a manager acts on it:

| Zoho card | Here | Why |
| --- | --- | --- |
| Leads By Source This Month | **Where leads came from** | Shows which source pays off; `Lead.sourceId` exists |
| Tasks By Users | **Follow-ups by staff** (open, due today, late) | Shows who is behind |
| Top 20 Accounts By Revenue | **Top clients by money received** | Money received is our revenue (plan 26 Q4) |
| Top 10 Reps By Revenue This Quarter (vs last) | **Top staff by money received** | Same, by deal owner |
| Deals Created This Month (vs last month) | a detail on the Open deals stat card | Cheap, one count |

Left out: the Today's Tasks table and the calls tables (our Today tab and follow-ups already cover tasks; calls are only logged notes here, there is no phone system), the stage funnel (the Deals tab already shows open deals by stage), Top closed deals (Won deals list covers it), Overdue tasks counts (already in Needs attention).

All rules of A2 hold: `@AuthenticatedOnly()`, module View checked inside, `null` when the reader may not see it, scope from the owning list's where-builder with `companyId`, never wider; money `Decimal`, strings, per currency, never mixed; every figure links to its list with filters giving the same total. No raw SQL, no events, no schema change. Pure unit specs for any folding.

### 1. `GET /dashboard/lead-sources?period=THIS_MONTH|LAST_MONTH|LAST_3_MONTHS`

LEADS view, any scope (Own readers see their own leads by source). Cohort = the funnel's (not archived, `createdAt` in period, `createdRangeWhere`).
```ts
{ period; from: string; to: string; reach: 'OWN'|'TEAM'|'COMPANY';
  rows: { source: { id: string; name: string } | null /* null = no source */; count: number }[]; // count desc, name; at most 10
  others: number; total: number } | null
```
Link: `/leads?layout=list&source=<id>&added=<from>..<to>`. If the leads list cannot filter "no source", the null row is shown without a link (say so).

### 2. `GET /dashboard/follow-ups-by-owner`

Follow-ups module View at Team or Company scope only (Own → `null`). Open follow-ups by assignee in reach, using the follow-ups list's own where and `dueRange` / `followUpFilter`.
```ts
{ reach: 'TEAM'|'COMPANY';
  rows: { assignee: { id; name; active }; open: number; today: number; late: number }[]; // late desc, open desc, name; at most 50
  totals: { open; today; late } } | null
```
Links: the follow-ups list with its assignee filter and `due` = late / today / all open (use that list's real URL keys; report them).

### 3. `GET /dashboard/top-clients?period=THIS_QUARTER|THIS_YEAR`

BILLING view and DEALS view (as `/payments`), scope DEALS ∩ BILLING. Money received = the same `receivedWhere` as `/payments` (live, non-test, `paidOn` in period, gross), grouped by account and currency.
```ts
{ period; from; to; companyCurrency: string;
  byCurrency: { currency: string; rows: { account: { id; name }; amount: string; payments: number }[] /* amount desc, at most 10 */ }[] } | null
```
Link: `/billing/payments?company=<accountId>&paid=<from>..<to>&currency=<cur>`. Add an account (company) filter to `GET /payments` and `/payments/summary` (UUID, inside the AND) if it is missing, and the matching filter on the payments page.

### 4. `GET /dashboard/top-staff?period=THIS_QUARTER|THIS_YEAR`

Same access and `receivedWhere`, grouped by the deal owner and currency, with the same window of the previous period (last quarter / last year, to the same day) for a comparison.
```ts
{ period; from; to; previousFrom; previousTo;
  byCurrency: { currency: string; rows: { owner: { id; name; active }; amount: string; previous: string; changePercent: number | null }[] /* amount desc, at most 10 */ }[] } | null
```
`changePercent` worked out on the server (null when previous is 0), rounded to whole percent. Link: `/billing/payments?owner=<id>&paid=<from>..<to>&currency=<cur>`.

### 5. Deals created this month

`overview.pipeline` gains `createdThisMonth: number` and `createdLastMonthToDate: number` (DEALS scope, `createdAt` in company dates, archived left out as the deals list does). The Open deals stat card's caption becomes "N new this month · M last month to date" when the space allows. Link: the deals list with a created range if it has one; if not, add `createdFrom` / `createdTo` to the deals list filter (validated, inside the AND) and its page.

### Screen

- **Operations desk Today tab** (wider reach): Leads by staff, then **Follow-ups by staff** (Staff, Open, Due today, Late; late in red with words), then Yours.
- A new row of three cards under the charts, on desktop: **Where leads came from** (ranked rows, each with a thin vibrant bar sized by count, count on the right, period switch), **Top clients by money received** and **Top staff by money received** (ranked rows, amount on the right as a server string, a small up/down pill with words for staff; currency switch when more than one currency; period switch This quarter / This year). Phones: one column. Cards hidden when `null`. Rank numbers like Zoho ("1.", "2."). Empty states per card.

---

## B. Part B, revised (2026-12-24)

Written 2026-12-24 against `5aa39fe` (Part A2 with A2.10 and A2.11 committed). This section is the contract for building Part B. Where it differs from sections 1 to 9 or from A2, this section applies to the reports pages; A2 still applies to `/dashboard`.

### B.0 What this replaces

**Superseded Part B items** (do not build them as written above):

| Earlier item | Now |
| --- | --- |
| 4.2 route table (five routes, including `/reports/money/payments` and `/reports/receivables`) | Three report routes (B.4.1) plus list filter additions (B.4.3). Payments open `/billing/payments` (A2.4.3); receivables are part of `GET /reports/money` |
| 4.2 `SalesReport`, `MoneyReport`, `ReportPayment`, `ReceivablesReport`, `ServiceWorkReport` types | B.4.2 types. `ReportPayment` is dropped (`PaymentListRow` exists) |
| 4.2 DTOs `MoneyPaymentsDto`, `ReceivablesReportDto` | Dropped. `ReportPeriodDto` kept with the same rules |
| 4.3 errors | B.4.4 |
| 5.2 Part B rows (`funnel(user, period, { ownerIds, sourceIds, alsoScope })`, `receivedSummary(…alsoScope)`, `invoicedSummary`, `ageing`, `outcomes`) | B.5.2: the A2 methods gain one optional `ReportNarrowing` argument; new `LeadsService.report`, `DealsService.closedSummary`, `BillingCyclesService.ageing`, `ServiceCyclesService.outcomes` |
| 5.10 `RECEIVABLES_TOP_CLIENTS = 20`, `AGEING_BUCKET_DAYS` | B.5.6 constants |
| 6.1 `reportsApi` with five endpoints | B.6.6: three endpoints |
| 6.2 Part B routes and nav | B.6.1 |
| 6.3 Part B components (`FunnelChart`, `MoneyChart`, `ReportsTabs`, `ReportPeriodPicker`, `AgeingChart`, `ServiceWorkChart`, three views) | B.6.4: the A2 `FunnelChart`, `MoneyChart`, `DealStageChart`, `LeadsByStaff` and ranking cards are split into presentational parts reused by both pages; new pieces listed there |
| 6.4 (`npx shadcn add chart`), 6.5 five colours | Done in A2: six tokens through `lib/chart-colors.ts` (CLAUDE.md row "Plan 26 A2: six vibrant tokens") |
| 7 Part B specs and manual test 9 to 15 | B.7 |
| 8 Part B work split | B.8 |

**Answers that still stand** (2026-12-23): Q3 report scope = module scope AND `REPORTS` scope; Q4 revenue = money received (headline) and invoiced; Q5 test payments left out with a count; Q6 deal value per currency and billing interval; Q7 funnel as a cohort; Q8 ageing buckets from the period's due date; Q9 on-time definition; Q12 list filters so every figure opens its list; Q13 periods (with Last year added, B.5.4); Q16 CSV waits for feature 27.

### B.1 Goal

People with **Reports: View** see **Reports** in the menu. It opens three tabs, each with a period picker (This month by default, up to one year) and a staff filter:

- **Sales**: four stat cards (leads received, converted, deals won, win rate); the lead funnel; **Where leads came from** with conversion per source; **Leads by staff** (received, where each lead is now, and won); **Deals won and lost** in the period (value per currency and billing period, lost reasons, by staff); **Open deals by stage** today.
- **Money**: four stat cards (received, invoiced, still to pay, late); money received and invoiced by month; **Receivables ageing** today (not due yet, 1 to 30, 31 to 60, 61 to 90, over 90 days late) per currency; **Who owes most**; **Top clients** and **Top staff** by money received in the period, against the same number of days before.
- **Service work**: four stat cards (work due, on-time rate, done late, late now); outcomes by month as stacked bars; **By service** and **By person** tables with the on-time rate.

Every count and amount opens its list with the same filters, and the list's total equals the figure. Money is per currency, never mixed, worked out on the server. Each figure is limited by both the reader's Reports reach and the module's reach. Works at 390 px and in dark view; nothing relies on colour alone.

### B.2 Scope

**In**

- Server module `server/src/reports/` with three routes (B.4.1); composition only.
- One optional narrowing argument on the A2 read methods, and four new read methods in the owning modules (B.5.2).
- List filter additions so every figure opens a list (B.4.3): billing `due` late buckets, `currencies`, page key `company`; service work `dueFrom`/`dueTo` and `outcomes`; deals `closedFrom`/`closedTo` and `lostReasons` (BQ3).
- A **Tax invoices** list (`GET /tax-invoices`, `GET /tax-invoices/summary`, page `/billing/tax-invoices`) so invoiced figures open a list (BQ1).
- Pages `/reports`, `/reports/sales`, `/reports/money`, `/reports/services`; the Reports nav item; `PAGE_META` entries.
- Splitting five A2 dashboard components into presentational parts, with no visible change to the dashboard.

**Out**

- CSV export (feature 27), saved or emailed reports, targets, commission.
- Currency conversion, MRR, profit, cost.
- Proforma, quotation and reminder delivery reports; activity or call counts (calls are only logged notes here).
- Lead status-change history ("contacted this month"): no status-change times are stored, so the funnel stays a cohort (Q7).
- Any write, migration, event or audit row.

### B.3 Prisma changes

**None.** No migration, no seed, no new enum value, no `Setting` key. Indexes used: the section 3 table; `Deal (companyId, stageId)` for closed deals (`closedAt` has no index; the read is bounded by stage type WON/LOST and the period; measure in the rolled-back run and add an index only if a call takes over 500 ms on real data, as section 3 says); `TaxInvoice (companyId, issueDate)` for the tax invoice list.

### B.4 API contract

`{ success, data }` envelope. Company dates `YYYY-MM-DD`. Money: decimal strings with the currency beside them, per currency (and billing interval for deal values), never added across currencies, no totals from the client. No raw SQL anywhere in Part B.

#### B.4.1 Report routes

All three on `ReportsController` (`@Controller('reports')`), routing only, each with exactly `@RequirePermission(PermissionModule.REPORTS, 'view')`. The service then checks the module Views.

| Method | Path | Also needs (else 403 "You can't see this report") | Query DTO | Response `data` |
| --- | --- | --- | --- | --- |
| GET | `/reports/sales` | `LEADS.view` or `DEALS.view` (each part is `null` without its own View) | `SalesReportDto` | `SalesReport` |
| GET | `/reports/money` | `BILLING.view` and `DEALS.view` | `MoneyReportDto` | `MoneyReport` |
| GET | `/reports/service-work` | `CLIENT_SERVICES.view` | `ServiceWorkReportDto` | `ServiceWorkReport` |

**DTOs** (`server/src/reports/dto/`; GET query DTOs with `transform`; id lists use the existing `toList` transform, `@IsOptional()`, `@IsArray()`, `@ArrayMaxSize(MAX_LIST_FILTER_ITEMS)` (50), `@IsUUID('4', { each: true })`):

`ReportPeriodDto`

| Field | Rules |
| --- | --- |
| `from: string` | required; `@Matches(DATE_PATTERN, { message: 'Enter a valid date' })`; a real date (`parseLocalDate` not null), else 400 on `from` "Enter a valid date" |
| `to: string` | same; `to >= from` else 400 on `to` "Choose a date on or after the first date"; days from `from` to `to` inclusive `<= REPORT_MAX_DAYS` (366) else 400 on `to` "Choose a period of up to one year" |

The cross-field checks run in the pure `reportPeriod(dto)` in `reports/report-period.ts` (throws `fieldError`), as `createdAtRange` does.

- `SalesReportDto extends ReportPeriodDto`: `ownerIds?: string[]` (lead and deal owners), `sourceIds?: string[]` (lead sources; narrows the lead parts only).
- `MoneyReportDto extends ReportPeriodDto`: `ownerIds?: string[]` (deal owners).
- `ServiceWorkReportDto extends ReportPeriodDto`: `assigneeIds?: string[]`, `serviceIds?: string[]`.

#### B.4.2 Response types (server `reports/reports.types.ts`, mirrored in `client/src/types/index.ts`)

```ts
type Reach = 'OWN' | 'TEAM' | 'COMPANY';
type PersonRef = { id: string; name: string; active: boolean };

/** How the page builds list links so each list total equals the figure (B.5.3). */
type ReportLinks = {
  /** Owner (or assignee) ids every link must carry; null = no extra owner filter. */
  ownerIds: string[] | null;
  /** false only when the ids would be more than 50: the page then shows figures without links and says why. */
  exact: boolean;
};

type ReportBase = { from: string; to: string; today: string; companyCurrency: string };

// ---- Sales ----
type LeadStaffRow = {
  owner: PersonRef;
  // A2.10 OwnerCounts: status today of the leads received in the period
  received: number; new: number; atc: number; contacted: number; qualified: number; converted: number; closed: number;
  won: number | null;                       // null without DEALS.view
};
type SalesReport = ReportBase & {
  leads: {
    reach: Reach;                            // narrowest of REPORTS and LEADS
    links: ReportLinks;
    funnel: FunnelCounts;                    // A2: added, contacted, qualified, converted, won | null
    alsoCounted: AlsoCounted;                // stillNew, attempted, unqualified, junk
    byOwner: LeadStaffRow[];                 // received desc, then name; at most LEADS_BY_OWNER_MAX_ROWS (50)
    ownerTotals: Omit<LeadStaffRow, 'owner'>;
    bySource: { source: { id: string; name: string } | null; received: number; converted: number; won: number | null }[]; // received desc, name
  } | null;
  closedDeals: {                             // null without DEALS.view (and when BQ3 is answered "leave it out")
    reach: Reach;                            // narrowest of REPORTS and DEALS
    links: ReportLinks;
    wonStageId: string | null; lostStageId: string | null;
    won: { deals: number; withoutAmount: number; byCurrency: { currency: string; billingInterval: BillingInterval; value: string; deals: number }[] };
    lost: { deals: number; byReason: { reason: DealLostReason | null; deals: number }[] };  // deals desc
    winRate: number | null;                  // whole percent of won / (won + lost), half up; null when both 0
    byOwner: { owner: PersonRef; won: number; lost: number; wonByCurrency: { currency: string; billingInterval: BillingInterval; value: string }[] }[]; // won desc, name; at most 50
  } | null;
  openDeals: (Pick<PipelineSummary, 'openDeals' | 'withoutAmount' | 'byCurrency' | 'openStageIds' | 'awaitingPaymentStageId' | 'byStage'> & {
    reach: Reach; links: ReportLinks;        // today, not limited to the period
  }) | null;
};

// ---- Money ----
type AgeingBucket = 'NOT_DUE' | 'LATE_1_30' | 'LATE_31_60' | 'LATE_61_90' | 'LATE_OVER_90';
type MoneyReport = ReportBase & {
  reach: Reach;                              // narrowest of REPORTS, BILLING and DEALS
  links: ReportLinks;
  currencies: string[];                      // any figure below; company currency first, then A to Z
  months: MoneyMonth[];                      // A2 MoneyCell per currency; every month touching the period, empty ones included
  totals: MoneyCell[];                       // per currency over the whole period
  testPaymentsLeftOut: number;
  topClients: ClientRank[];                  // A2.11 shape, at most REPORT_RANK_ROWS (10) per currency
  topStaff: { previousFrom: string; previousTo: string; byCurrency: StaffRank[] }; // A2.11 shape
  receivables: {                             // as of company today; the period does not apply
    byCurrency: {
      currency: string;
      outstanding: string; late: string;     // late = the four late buckets, summed on the server (equals /billing-cycles/summary overdue)
      periods: number; latePeriods: number;
      buckets: { bucket: AgeingBucket; amount: string; periods: number }[]; // all five, in order, zeros included
    }[];
    // late desc, then outstanding desc, then name; at most REPORT_OWING_ROWS (20) per currency
    topOwing: { currency: string; rows: { client: { id: string; name: string | null }; outstanding: string; late: string; oldestLateDueDate: string | null; periods: number }[] }[];
  };
};

// ---- Service work ----
type ServiceOutcomeCounts = {
  due: number;        // work with dueDate in the period, any status
  onTime: number;     // DONE and completedOn <= dueDate
  doneLate: number;   // DONE and completedOn > dueDate
  skipped: number;    // SKIPPED
  open: number;       // open status and dueDate >= today
  lateNow: number;    // open status and dueDate < today
  onTimeRate: number | null; // whole percent onTime / (onTime + doneLate + lateNow), half up; null when that is 0
};
type ServiceWorkReport = ReportBase & {
  reach: Reach;                              // narrowest of REPORTS and CLIENT_SERVICES
  links: ReportLinks;                        // ids go into `who`
  totals: ServiceOutcomeCounts;
  months: ({ month: string } & ServiceOutcomeCounts)[];  // by dueDate month, every month touching the period
  byService: ({ service: { id: string; name: string } } & ServiceOutcomeCounts)[]; // due desc, name
  byPerson: ({ person: PersonRef } & ServiceOutcomeCounts)[];                     // due desc, name; at most 50
};
```

`FunnelCounts`, `AlsoCounted`, `MoneyCell`, `MoneyMonth`, `ClientRank`, `StaffRank`, `PipelineSummary` are the existing A2 types (`lead-funnel.ts`, `money-months.ts`, `money-ranking.ts`, `deals.types.ts`). Names follow the list rules they summarise: people from the user record (names only, no email or phone); `topOwing` client names by the billing list's client rule (`name: null` when that list hides it); the `topClients` rule is A2.11's.

#### B.4.3 List additions (so every figure opens a list)

Each is ANDed with the list's scope and other filters; none widens. Existing routes and guards are unchanged.

| List | Server field (DTO) | Rules | Page URL key | Meaning |
| --- | --- | --- | --- | --- |
| `/billing-cycles`, `/billing-cycles/summary` | `due` gains `LATE_1_30`, `LATE_31_60`, `LATE_61_90`, `LATE_OVER_90` | `@IsIn(DUE_FILTERS, { each: true })` as today | `due` | open status and `dueDate` in the bucket's range (`ageingRange`, B.5.2). "Not due yet" opens `NEXT_30_DAYS,LATER` |
| same | `currencies?: string[]` | `toList`, `@ArrayMaxSize(50)`, each `@Matches(/^[A-Z]{3}$/)` | `currency` | `currency in` |
| same | `accountIds` (exists) | as today | `company` (new on the page; chip shows the company name) | as today |
| `/service-cycles`, `/service-cycles/board`, `/service-cycles/summary` | `dueFrom?`, `dueTo?` | `@IsOptional() @Matches(DATE_PATTERN)`, real date, `dueTo >= dueFrom` else 400 on `dueTo` "Choose a date on or after the first date" | `due-between=<from>..<to>` | `dueDate` between, any status |
| same | `outcomes?: ServiceOutcome[]` | `toList`, `@ArrayMaxSize(5)`, `@IsIn(SERVICE_OUTCOMES, { each: true })` (`ON_TIME`, `DONE_LATE`, `SKIPPED`, `OPEN`, `LATE_NOW`) | `outcome` | OR of `outcomeWhere(outcome, today)` (B.5.2). When `outcomes` is set and `statuses` is not, the list's default status set becomes all six statuses (so Skipped can be listed); the outcome decides |
| `/deals` (BQ3) | `closedFrom?`, `closedTo?` | as `createdFrom`/`createdTo` (through the generalised `dateRangeOn`, B.5.2) | `closed=<from>..<to>` | `closedAt` in company days |
| same (BQ3) | `lostReasons?: DealLostReason[]` | `toList`, `@ArrayMaxSize(10)`, `@IsEnum(DealLostReason, { each: true })` | `reason` | `lostReason in` |
| new `/tax-invoices` (BQ1) | `TaxInvoiceFiltersDto`: `issuedFrom?`, `issuedTo?` (as `paidFrom`/`paidTo`), `currencies?`, `ownerIds?` (deal owners), `accountIds?` | as `PaymentFiltersDto` | `issued`, `currency`, `owner`, `company` | live (`voidedAt: null`) tax invoices whose period is in `BillingCyclesService.scopeWhere` |

**Tax invoices list (BQ1)**: `GET /tax-invoices` (`ListTaxInvoicesDto extends TaxInvoiceFiltersDto`, `page = 1`, `limit = 25` max 100, fixed sort `issueDate desc, createdAt desc, id asc`) → `{ items: TaxInvoiceListRow[], total, page, limit }`; `GET /tax-invoices/summary` (`TaxInvoiceFiltersDto`) → `{ byCurrency: { currency: string; net: string; vat: string; total: string; invoices: number }[] }`. Both `@RequirePermission(BILLING, 'view')`; without `DEALS.view` the service returns an empty page and empty summary (as `/payments`). Both declared on the billing controller before the `tax-invoices/:id/...` routes. Errors: 400 field messages; 500 "The tax invoices could not be loaded" (logs `[tax-invoices:list]`, `[tax-invoices:summary]`).

```ts
type TaxInvoiceListRow = {
  id: string; invoiceNumber: string; issueDate: string; currency: string;
  subtotal: string; vatAmount: string; total: string;   // stored values as server strings
  client: { id: string; name: string | null };          // the billing list's client rule
  deal: { id: string; title: string; owner: { id: string; name: string } };
  billingCycleId: string;
};
```

#### B.4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| No session | 401 | (as today) |
| No `REPORTS.view` | 403 | (guard) |
| Module View missing (B.4.1) | 403 | "You can't see this report" |
| Bad or impossible dates, `to < from`, more than 366 days, bad ids, more than 50 ids, bad currency, bad outcome or reason | 400 | the field message |
| Service work: more than `REPORT_ROW_CAP` (20,000) rows in the period | 422 | "There is too much to show. Choose a shorter period." |
| Unexpected, or a 5xx from an owning module | 500 | "The report could not be loaded" (log `[reports:sales|money|service-work] user=<id>`, ids and counts only); 4xx pass through unchanged (the dashboard's `guarded` rule) |

### B.5 Service rules

#### B.5.1 Composition

- `ReportsService` has no `PrismaService`, writes nothing, emits nothing, writes no audit row. It checks Views, works out the period, calls the owning read methods with `{ alsoScope: REPORTS, ownerIds }` and composes. The parts of one response run in one `Promise.all`.
- `ReportsModule` imports `LeadsModule`, `DealsModule`, `BillingModule`, `ClientServicesModule`, `SettingsModule`.
- Quoted invariants that bind: "Controllers contain no Prisma calls and no business logic." "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." "`PrismaService` is the only way modules touch the database." "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." "Money uses `Decimal`, never floats." "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion; archived records are excluded from lists and reports by default."

#### B.5.2 Read methods (one definition each)

A shared type in `common/authorization/report-narrowing.ts`:

```ts
export type ReportNarrowing = { alsoScope?: PermissionModule; ownerIds?: string[] };
```

`alsoScope` adds `ownerScope(user, alsoScope, <the method's owner field>)` to the method's own scope AND; `ownerIds` is ANDed on the same owner field. Both only narrow. Dashboard calls pass nothing, so the dashboard and its parity run are unchanged.

| Module | Method | Change | Notes |
| --- | --- | --- | --- |
| leads | `LeadsService.report(user, window, { ownerIds?, sourceIds?, alsoScope? })` | new | Cohort = the funnel's (`scopeWhere` + REPORTS on `ownerId` + `archivedAt: null` + `createdRangeWhere`) + `ownerId in` + `sourceId in`. Query 1: `groupBy(['ownerId','sourceId','status'])` `_count`. Query 2 (only with `DEALS.view`): `groupBy(['ownerId','sourceId'])` over cohort ∧ `CONVERTED` ∧ `convertedDeal is DealsService.wonWhere(user, { alsoScope })`. Then owner names and source names (2 queries on the ids found). Pure fold `leadReport(groups, wonGroups, owners, sources)` in `leads/lead-report.ts`, reusing `funnelCounts` and `foldOwnerCounts`/`ownerRows`, so the funnel, A2.10 and the report cannot disagree |
| leads | `funnel`, `countByOwner`, `countBySource` | unchanged | dashboard only |
| deals | `wonWhere(user, narrowing?)` | extended | adds REPORTS on `ownerId` when asked |
| deals | `pipelineSummary(user, { ownerId?, stages?, ownerIds?, alsoScope? })` | extended | the same `groupBy`, narrowed |
| deals | `DealsService.closedSummary(user, window, narrowing)` (BQ3) | new | `groupBy(['stageId','ownerId','currency','billingInterval','lostReason'])` with `_sum.netAmount`, `_count._all`, `_count.netAmount` over the deals list's own `listWhere` with `stageIds = [won, lost]` of the default pipeline (found by type, never by name), the new `closedFrom/closedTo`, `archived: false`, plus REPORTS and `ownerIds`. So each count equals the list's total for `stage` + `closed` (+ `reason`). Owner names: 1 query. Pure fold `closedDeals(groups, stages, owners)` in `deals/closed-deals.ts`: `Decimal` sums per currency and interval, rounded once per line with `fixed`; `winRate` |
| common | `createdAtRange` → `dateRangeOn(field, range, timeZone)` in `created-range.ts` | generalised | `createdAtRange` stays as a wrapper; `closedAt` uses the same function |
| billing | `PaymentsService.receivedByDay(user, range, narrowing?)`, `receivedByDeal(user, windows, narrowing?)`, `testCount(user, range, narrowing?)` | extended | `receivedWhere` adds REPORTS on the deal's `ownerId` (inside `deal.is.AND`, beside DEALS and BILLING) and `ownerIds`. `/payments` and `/payments/summary` unchanged |
| billing | `BillingCyclesService.scopeWhere(user, narrowing?)` | extended | REPORTS beside DEALS and BILLING on the deal owner; `ownerIds` the same |
| billing | `TaxInvoicesService.invoicedByDay(user, range, narrowing?)` | extended | `billingCycle: { is: cycles.scopeWhere(user, narrowing) }`; moves onto the `liveInvoicedWhere` builder below |
| billing | `BillingCyclesService.ageing(user, narrowing)` | new | open periods (`UNPAID`, `PARTIAL`) in `scopeWhere(user, narrowing)`; select `currency`, `amount`, `paidAmount`, `dueDate`, the account id and the billing list's client-name inputs. Pure `foldAgeing(rows, today, REPORT_OWING_ROWS)` in `billing/ageing.ts`: outstanding = `outstandingOf`; bucket = `ageingBucket`. The same unbounded read of open periods as `summary` does today |
| billing | `ageingBucket(due, today)`, `ageingRange(bucket, today)` | new, pure, `cycle-rules.ts` | `NOT_DUE` = due ≥ today; `LATE_1_30` = today−30 ≤ due ≤ today−1; `LATE_31_60` = today−60 … today−31; `LATE_61_90` = today−90 … today−61; `LATE_OVER_90` = due < today−90. `listWhere` builds the new `due` values from `ageingRange`, so list and report cannot disagree |
| billing | `TaxInvoicesService.list`, `summary` (BQ1) | new | `liveInvoicedWhere(user, filters, narrowing?)` = company + `voidedAt: null` + `billingCycle is scopeWhere(user, narrowing)` + `issueDate` range + `currency in` + deal `ownerId in` + `accountId in`. One builder for the list, the summary, the dashboard chart and the report |
| client-services | `ServiceCyclesService.outcomes(user, window, { assigneeIds?, serviceIds?, alsoScope? })` | new | where = `whereOf` (scope + REPORTS on `assigneeId` + filters) with all six statuses and `dueDate` in `[from, to]`. `count` first; above `REPORT_ROW_CAP` → 422. Then `findMany` select `dueDate`, `status`, `completedOn`, `serviceId`, `assigneeId`; service and person names (2 queries). Pure `serviceOutcome(row, today)` and `outcomeCounts(rows, today)` in `service-cycle-rules.ts` |
| client-services | `outcomeWhere(outcome, today)` | new, pure, `service-cycle-rules.ts` | `ON_TIME`: `status DONE` ∧ `completedOn <= dueDate`; `DONE_LATE`: `status DONE` ∧ `completedOn > dueDate`; both through a Prisma field reference (`prisma.serviceCycle.fields.dueDate`). The backend agent confirms field references on DATE columns in the installed Prisma 7 and records it in `library-docs.md`; if they do not work it stops and reports (no raw SQL without the developer's word). `SKIPPED`: status. `OPEN`: open status ∧ `dueDate >= today`. `LATE_NOW`: open status ∧ `dueDate < today`. The classifier and the fragments are specced against the same rows |
| settings | `SettingsService.currencies` | reused | `companyCurrency` |

Month keys: `monthKeys`/`moneyMonths` from `money-months.ts` with `count = monthSpan(from, to)` (pure, `reports/report-period.ts`). DATE columns give month keys by `slice(0, 7)`; `Lead.createdAt` and `Deal.closedAt` go through `startOfDay` in the company zone. Payments dated after today never count (`receivedWhere` already caps at today).

#### B.5.3 Report scope and links (Q3, as answered)

- `reach` = `narrowestScope(user, [REPORTS, ...modules])`.
- Every figure: module scope AND `REPORTS` scope on the same owner field (leads `ownerId`; deals, billing, payments, tax invoices the deal's `ownerId`; work `assigneeId`), AND the query's `ownerIds`/`assigneeIds`.
- The lists the figures open do not apply `REPORTS`. So each part carries `links`, made by the pure `reportLinks(user, modules, queryIds)` in `reports/report-scope.ts`:
  - REPORTS reach not narrower than the narrowest module reach → `ownerIds` = the query ids or `null`, `exact: true`. This is every built-in role (Admin, Manager and Sales have the same reach on Reports as on these modules).
  - REPORTS narrower → `ownerIds` = `scopeUserIds(user, REPORTS)` intersected with the query ids when given; `exact: false` only when that list is longer than 50.
  - Per-person rows always link with that one person's id (their figure is already inside both scopes).
- An Own-reach reader never sees an owner filter, and their by-staff and by-person tables are hidden (one row).

#### B.5.4 Periods

- `from`, `to` inclusive company dates, at most 366 days. The server never guesses a preset.
- Presets worked out in the browser from `useCompanyToday` (`lib/reports.ts`, pure): **This month** (default, the 1st to today), Last month, This quarter (to today), Last quarter, This year (to today), Last year, Last 12 months (the 1st of the month 11 months back to today), Custom (two `DatePicker`s). The URL holds only `from` and `to`; the picker shows the preset whose dates match, else "Custom". No `from`/`to` in the URL means This month.
- Top staff compares with the same number of days just before `from` (`previousWindow(from, to)`, pure, `report-period.ts`); the caption names both ranges.
- The current month in charts is labelled "so far".

#### B.5.5 Query budget

Counted in the rolled-back run only: `/reports/sales` at most 14 queries, `/reports/money` at most 12, `/reports/service-work` at most 6. Target p95 under 500 ms on dev data.

#### B.5.6 Constants

Server `common/constants.ts`: `REPORT_MAX_DAYS = 366`, `REPORT_ROW_CAP = 20_000`, `REPORT_RANK_ROWS = 10`, `REPORT_OWING_ROWS = 20`, `SERVICE_OUTCOMES`, `AGEING_BUCKETS`. Client `lib/constants.ts` mirrors `REPORT_MAX_DAYS`, `SERVICE_OUTCOMES`, `AGEING_BUCKETS`. Section 5.10's `RECEIVABLES_TOP_CLIENTS` and `AGEING_BUCKET_DAYS` are not added.

#### B.5.7 Transactions, events, audit

None.

### B.6 Frontend contract

#### B.6.1 Routes and navigation

- `client/src/app/(protected)/reports/page.tsx`: redirects to the first tab the reader may open (Sales, Money, Service work); none → `AccessDenied`.
- `reports/sales/page.tsx`, `reports/money/page.tsx`, `reports/services/page.tsx`, each rendering its view inside `ReportsLayout`.
- `billing/tax-invoices/page.tsx` (BQ1) rendering `TaxInvoicesManagement`.
- `lib/navigation.ts`: a **Reports** item after Follow-ups and before Settings, no group, `requires: { module: 'REPORTS', action: 'view' }`, not `mobilePrimary` (phones: the Menu drawer); a Hugeicons chart icon that exists in `@hugeicons/core-free-icons` (for example `Analytics01Icon`). `PAGE_META`: `/reports` "Reports", `/billing/tax-invoices` "Tax invoices". Leave the Deals/Companies order and the `/billing/payments` entry as found until BQ2 is answered.
- Tab visibility (UX only; the API is the boundary): Sales needs `REPORTS.view` and (`LEADS.view` or `DEALS.view`); Money needs `REPORTS.view`, `BILLING.view` and `DEALS.view`; Service work needs `REPORTS.view` and `CLIENT_SERVICES.view`.
- URL state: `from`, `to`; `owner` (Sales, Money), `source` (Sales); `who`, `service` (Service work); `currency` for the Money cards. A shared link reproduces the page.

#### B.6.2 Layout (each tab)

Top to bottom; one column on phones in the same order:

1. **Toolbar** (not a card): `ReportsTabs` (link tabs, `SettingsTabs` pattern, `aria-label="Report sections"`); then `ReportPeriodPicker` and a **Filters** button opening the same Filters panel the lists use (`OwnerFilterSelect`, `MultiFilterSelect`); `ActiveFilterChips` below; the period in words ("1 – 24 Dec 2026") with the reach caption ("Your team").
2. **Stat row**: four equal compact `DashboardStatCard`s (A2.10 shape), `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`, built by pure spec functions in `lib/reports.ts`. A card whose part is `null` is left out; fewer cards are not stretched.
3. **Panels**: `ContentSurface`, never nested, `gap-4 md:gap-6`; two per row on `xl` where noted. Dense tables (`Table`, few borders, `divide-y divide-border/60`), numbers `tabular-nums` and right-aligned.

**Sales** (`SalesReportView`)

- Stat cards: **Leads received** (`funnel.added` → leads added in the period), **Converted** (`funnel.converted`, detail "N% of received" → the converted step), **Deals won** (`closedDeals.won.deals`, detail the first value line, company currency first, "+N more" → won deals closed in the period), **Win rate** (`winRate`%, detail "N won · M lost" → won and lost deals closed in the period).
- Row (`xl` two columns): **Lead funnel** (`FunnelView`, no period select; steps link with `owner` from `links`) | **Where leads came from** (ranked rows with a `MiniBar` per source sized by received; columns Received, Converted, Won, Conversion %; the no-source row unlinked, as A2.11).
- **Leads by staff** (full width; `LeadsByStaffTable` with extra **Won** and **Conversion** % columns; totals row; caption "Where each lead is now"). Hidden at Own reach.
- Row (`xl` two columns): **Deals won and lost** (`ClosedDealsCard`: won value lines through `MoneyLines` per currency and billing period; lost by reason rows with the deals list's reason words; by-staff rows Won, Lost, Won value) | **Open deals by stage** (`DealStageChart` fed by `openDeals`, caption "Today").

**Money** (`MoneyReportView`)

- Stat cards: **Received** (`totals`, company currency first, other currencies as "+ USD 1,200" → `/billing/payments?paid=from..to&currency=`), **Invoiced** (total, detail "net X · VAT Y" → `/billing/tax-invoices?issued=from..to&currency=`), **Still to pay** (`receivables.byCurrency[].outstanding` → `/billing?status=UNPAID,PARTIAL&currency=`), **Late** (`receivables.byCurrency[].late`; coral chip, icon and the word "late" above 0 → `/billing?due=OVERDUE&currency=`).
- **Money by month** (`MoneyBars` fed by `months`; no 6/12 switch; currency `Select` when there are several; table cells link to payments and tax invoices for that month and currency).
- Row (`xl` two columns): **Receivables ageing** (`AgeingChart`: one horizontal bar per bucket for one currency; Not due yet `chart-2`, the four late buckets `chart-4`; each bar labelled with the amount and the number of bills; table below; each row links to `/billing?due=<bucket>&currency=`, Not due yet to `due=NEXT_30_DAYS,LATER`) | **Who owes most** (`WhoOwesMost`: client, late amount with the word "late", outstanding → `/billing?company=<id>&status=UNPAID,PARTIAL&currency=`).
- Row (`xl` two columns): **Top clients** and **Top staff** (the A2 ranking bodies inside `RankCard`, fed by the report; no period switch, the page period applies; the staff pill says "12% more" / "8% less" in words).
- A note line when `testPaymentsLeftOut > 0`.

**Service work** (`ServiceWorkReportView`)

- Stat cards: **Work due** (`totals.due` → `/services?layout=list&due-between=from..to`), **On time** (`onTimeRate`%, detail "N of M finished or late" → `outcome=ON_TIME`), **Done late** (→ `outcome=DONE_LATE`), **Late now** (coral above 0 → `outcome=LATE_NOW`).
- **By month** (`ServiceWorkChart`: stacked bars per due month: On time `chart-2`, Done late `chart-3`, Late now `chart-4`, Still open `chart-1`, Skipped the muted token; legend in words; tooltip with the on-time rate; Show as table).
- **By service** and **By person** (`ServiceOutcomeTable`, `xl` two columns): Due, On time, Done late, Skipped, Open, Late now, On-time %; each count links with `due-between`, `outcome`, and `service=<id>` or `who=<id>` (plus `links.ownerIds` as `who`). By person hidden at Own reach.

#### B.6.3 States

- Loading: `ReportSkeleton` shaped like the tab, `role="status"`, `aria-busy`. A refetch keeps the content.
- Error: `Alert` "The report could not be loaded." with **Try again**. 403 → `AccessDenied`. 400 on dates → the picker shows the field message.
- 422 (service work): `Alert` "There is too much to show. Choose a shorter period."
- Empty: each panel says so ("No leads received in this period.", "No deals won or lost in this period.", "No money received or invoiced in this period.", "Nobody owes anything.", "No service work due in this period.").
- A `null` part shows one line in its place, for example "You can't see deals", never a zero.
- `links.exact === false`: figures are plain text and one line under the toolbar says "These figures follow your report reach, which is narrower than the lists, so they do not open a list."

#### B.6.4 Components

**Split for reuse** (the dashboard looks the same; its wrappers keep fetching):

| A2 component | Presentational part | Used by |
| --- | --- | --- |
| `FunnelChart` | `FunnelView({ data, linkFor })` | dashboard wrapper, Sales |
| `MoneyChart` | `MoneyBars({ months, currencies, companyCurrency, caption, linkFor })` | dashboard wrapper (keeps its 6/12 switch), Money |
| `LeadsByStaff` | `LeadsByStaffTable({ rows, totals, from, to, extraColumns, linkFor })` | dashboard wrapper, Sales |
| `RankingCards` (`LeadSourcesCard`, `TopClientsCard`, `TopStaffCard`) | `SourceRows`, `TopClientsList`, `TopStaffList` inside `RankCard` | dashboard, Sales, Money |
| `DealStageChart` | gains an optional `ownerIds` for its links | dashboard, Sales |

**New** (register in `ui-registry.md`):

- `components/reports/`: `ReportsLayout.tsx`, `ReportsTabs.tsx`, `ReportPeriodPicker.tsx` (`OptionSelect` of presets plus two `DatePicker`s for Custom, native on phones), `ReportFilters.tsx`, `SalesReportView.tsx`, `ClosedDealsCard.tsx`, `MoneyReportView.tsx`, `AgeingChart.tsx` (recharts horizontal `BarChart` in `ChartContainer` inside `ChartFrame`), `WhoOwesMost.tsx`, `ServiceWorkReportView.tsx`, `ServiceWorkChart.tsx` (recharts stacked `BarChart`), `ServiceOutcomeTable.tsx`, `ReportSkeleton.tsx`.
- `components/billing/TaxInvoicesManagement.tsx` (BQ1), the `PaymentsManagement` pattern: filters Issued between, Currency, Owner (when the reach is wider than Own), Company; a totals line per currency from the summary; a row opens `/billing?cycle=<id>`. A "Tax invoices" link beside "Payments received" on `/billing`.
- `lib/reports.ts`: presets, `periodText`, `reportLinks` (wraps `dashboardLinks`, adding `owner`/`who` from `links.ownerIds`), `salesStatCards`, `moneyStatCards`, `serviceStatCards`, outcome and bucket labels.
- `lib/chart-colors.ts`: `AGEING_CHART_CONFIG`, `SERVICE_OUTCOME_CONFIG` (still the only place colours are named; coral = late; amber only for Done late on this page, itself a kind of lateness).
- List filter UI: Billing Due gains "1–30 days late", "31–60 days late", "61–90 days late", "Over 90 days late", plus Currency and a Company chip; Services gains **Due between** (two `DatePicker`s) and **Outcome**; Deals gains **Closed between** and **Lost reason** (BQ3).

Reused: `ContentSurface`, `DashboardStatCard`, `MoneyLines`, `MoneyValue`/`formatMoney`, `MiniBar`, `ChartFrame`, `ChartLoading`, `ChartEmpty`, `ChartError`, `OptionSelect`, `useCompanyToday`, `useUrlQuery`, `OwnerFilterSelect`, `MultiFilterSelect`, `ActiveFilterChips`, `listFilterChips`, `ListPagination`, `ListPageLayout`, `AccessDenied`, `PermissionGate`, shadcn `Table`, `Tabs`, `Badge`, `Button`, `Select`, `Skeleton`, `Alert`, `Tooltip`, `ChartContainer`. No new shadcn primitive, no new package.

#### B.6.5 Phone and accessibility

- 390 px: tabs on one line (scroll sideways if needed); toolbar stacked (picker full width, Filters button 44 px); stat cards in one column; every panel full width; charts `h-64` with short month labels; tables scroll sideways with the name column first; Leads by staff shows Staff, Received, Contacted, Converted first (A2.10).
- Every chart: legend in words, tooltip, **Show as table** (`ChartFrame`). Late uses an icon and the word. Percent pills say "more"/"less". Links are whole rows with full accessible names; 44 px targets on phones.

#### B.6.6 RTK Query

- `client/src/store/api/reportsApi.ts`: `getSalesReport: query<SalesReport, SalesReportArgs>` → `GET /reports/sales`; `getMoneyReport` → `GET /reports/money`; `getServiceWorkReport` → `GET /reports/service-work`. Each `providesTags: ['Dashboard']`, `refetchOnMountOrArgChange: true`; id lists sent comma-separated.
- `billingApi.ts`: `listTaxInvoices`, `getTaxInvoicesSummary` (`providesTags: ['Billing']`); billing list and summary args gain `currencies`, `accountIds` and the new `due` values. Tax invoice upload and void must invalidate `Dashboard` as well as `Billing` (add it if missing).
- `clientServicesApi.ts`: list, board and summary args gain `dueFrom`, `dueTo`, `outcomes`.
- `dealsApi.ts`: list args gain `closedFrom`, `closedTo`, `lostReasons`.
- No new tag type, no mutation.

### B.7 Tests

Lean testing: pure unit specs written with the code; no `test-writer`; DB and e2e at the combined test pass.

**Unit specs (backend-api)**

- `reports/report-period.spec.ts`: 366 days allowed, 367 refused; `to < from`; an impossible date; `monthSpan` across a year; `previousWindow` of the same length (including a leap day).
- `reports/report-scope.spec.ts`: reach is the narrowest of REPORTS and the modules; Super Admin COMPANY; links `null` for equal reach; REPORTS TEAM with LEADS COMPANY gives the team ids; query ids intersect; 51 ids give `exact: false`.
- `leads/lead-report.spec.ts`: groups fold into funnel, by owner and by source; owner and source totals add up to the funnel; won `null` without Deals; the no-source row; the fold equals `funnelCounts` and A2.10's fold on the same rows.
- `deals/closed-deals.spec.ts` (BQ3): won and lost split by stage type; currencies and intervals apart; rounding once per line; `winRate` half up and `null`; a `null` lost reason; by-owner order.
- `billing/ageing.spec.ts`: bucket edges (due today = not due; 1, 30, 31, 60, 61, 90, 91 days late); partial periods count what is left; `ageingRange` selects exactly the days `ageingBucket` puts in each bucket (walk 120 days); `late` equals the sum of the late buckets; top owing order and cap; currencies apart.
- `client-services/service-outcome.spec.ts`: Done on the due day = on time; a day after = done late; skipped; open due today = open; due yesterday = late now; rate rounding and `null`; month keys by due date.
- DTO specs: `ReportPeriodDto` and the three report DTOs (51 ids, a bad UUID); billing `due` new values and `currencies`; service work `dueFrom`/`dueTo` and `outcomes`; deals `closedFrom`/`closedTo` and `lostReasons`; tax invoice filters.
- `reports/reports.service.spec.ts` (mocks): 403 without the module View; Sales parts `null` per missing View; every owning call receives `alsoScope: REPORTS` and the query ids; 5xx mapping; no Prisma injected.
- Guard metadata: the three report routes carry exactly `@RequirePermission(REPORTS, 'view')`; `/tax-invoices` and `/tax-invoices/summary` carry `@RequirePermission(BILLING, 'view')`.

**Rolled-back dev DB run (orchestrator, extends `b26`)** for Super Admin, Admin, a Manager with a team, Sales, Service staff, and a custom role with REPORTS at Team and LEADS, DEALS, BILLING, CLIENT_SERVICES at Company:

- Parity: every funnel step, staff cell, source cell, won and lost count and value line, stage line, month received and invoiced, ageing bucket, who-owes row, top client and top staff row, and service outcome cell equals the linked list's `total` or summary with the same filters (including `links.ownerIds`).
- Access: Service staff 403 on all three; Sales sees own figures only; Manager team; the custom role sees team figures and its links carry the team ids; REPORTS without BILLING → 403 on Money.
- Money: currencies never added; voided and test payments left out; a payment on the last day of a month lands in that month.
- Archived leads and deals left out. Query counts within B.5.5. Row counts unchanged after rollback.

**Manual test (the developer)** — build-plan 26: "Role-aware dashboards, receivables ageing, service compliance, conversion funnel, revenue". Logins: Admin, a Manager with one salesperson in the team, that salesperson, a Service staff user.

1. As Admin open **Reports**: it opens Sales for This month. Switch to Last quarter, then Custom: the figures change and the URL keeps the dates.
2. Sales: click a funnel step, a staff cell and a source row: each list shows the same number with its chips set.
3. Deals won and lost: Won opens the won deals with "Closed between" set; a lost reason opens the lost deals with that reason.
4. Money for This year: bars per month; a month's Received opens Payments received with the same total; Invoiced opens Tax invoices with the same total.
5. Receivables ageing: each bar opens Billing with that bucket and currency, and the strip there shows the same amount.
6. Who owes most: a row opens Billing for that company with the same amount still to pay.
7. Service work for Last quarter: the on-time rate by month, service and person; "Done late" opens exactly those pieces of work.
8. Record a payment in USD: Money offers a USD choice; AED and USD are never added together.
9. As the Manager: "Your team", with the salesperson's records; as the salesperson: only their own and no staff tables; as Service staff: no Reports in the menu, and `/reports` shows "You don't have access".
10. Phone at 390 px and dark view: tabs, picker and filters usable; charts readable; tables scroll sideways; colours easy to tell apart, with words beside them.
11. The dashboard looks and counts exactly as before.

### B.8 Work split

No `db-schema` run. Sections B.3 to B.6 are complete for the recommended answers, so the two builders run in parallel once BQ1 to BQ3 are answered (or on the recommended answers if the developer says so):

1. In parallel:
   - `backend-api`: `ReportNarrowing`; the B.5.2 extensions and new methods; the `reports/` module, DTOs and pure files; list filter additions (billing, service work, deals); the tax invoice list and summary; constants; unit specs; the `library-docs.md` note on field references.
   - `frontend-ui`: types; `reportsApi` and the API arg additions; the component splits (no visible dashboard change); report pages, layout, picker, filters, views and charts; list filter UI on Billing, Services and Deals; the Tax invoices page and its link; the nav item and `PAGE_META`; states, phone and accessibility.
2. Orchestrator: server and client typecheck, lint, build, unit tests; the rolled-back run (B.7); a browser pass at desktop width, 390 px and dark view if possible; a check that `/dashboard` is unchanged.
3. `invariant-reviewer` (focus: no figure wider than its list or than REPORTS; links carry the owner ids when needed; `Decimal` end to end and no client money arithmetic; month keys from DATE strings; colours only through `lib/chart-colors.ts`; no Prisma in `reports/`).
4. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md` (new patterns; the A2 splits). The orchestrator adds the agreed `CLAUDE.md` rows (B.9).

No `test-writer` run.

### B.9 Open questions (Part B, revised)

For the developer, in plain words, each with a recommended answer:

1. **BQ1. A list of tax invoices.** The Money report shows what was invoiced (the Tally invoices you attach) next to money received. There is no list of tax invoices today, so those numbers could not be clicked.
   - **Recommended:** add a small **Tax invoices** page under Billing, like Payments received, so every invoiced figure opens the invoices behind it.
   - Other choice: show invoiced figures as plain numbers for now.
2. **BQ2. The menu file.** `client/src/lib/navigation.ts` has two changes that are not committed: Deals moved above Companies, and the page title "Payments received" for `/billing/payments` (missed in the A2 commit, so that page has no title in the committed code). Part B adds Reports to the same file.
   - **Recommended:** keep both and commit them with Part B.
   - Other choice: drop the Deals move and keep only the page title.
3. **BQ3. Deals won and lost by date.** The Sales tab can show the deals won and lost in the chosen period (by the date they were closed), with lost reasons and by staff. For those numbers to open a list, the Deals list needs two new filters: "Closed between" and "Lost reason".
   - **Recommended:** yes, include it; it is what a manager looks at at month end.
   - Other choice: leave it out; Sales then shows only open deals by stage, and the Deals won and Win rate cards become Open deals and Weighted value.

**Proposed rows for the `CLAUDE.md` conflicts table (when accepted)**

| Docs say | Use |
| --- | --- |
| Plan 26 4.2: five report routes, including `/reports/money/payments` and `/reports/receivables` | Plan 26 B: `GET /reports/sales`, `/reports/money` (with ageing), `/reports/service-work`; payments open `/billing/payments`, invoiced opens `/billing/tax-invoices` (developer decision, 2026-12-24) |
| Plan 26 5.3: report figures open the list with the same filters | Plan 26 B: when the Reports reach is narrower than the module's, report responses carry `links.ownerIds` and every link adds them, so list totals still equal the figures (developer decision, 2026-12-24) |
| Lists: billing `due` is OVERDUE / NEXT_30_DAYS / LATER; service work and deals have no due-between, outcome or closed-date filters | Plan 26 B: billing `due` gains four late buckets plus `currencies` and page key `company`; service work `dueFrom`/`dueTo` and `outcomes`; deals `closedFrom`/`closedTo` and `lostReasons` (developer decision, 2026-12-24) |

### Answered 2026-12-24

The developer: "all as recommended". BQ1: add the Tax invoices page under Billing. BQ2: keep both uncommitted `navigation.ts` changes (Deals above Companies, and the Payments received title) and commit them with Part B. BQ3: include deals won and lost by closing date, with the Deals list filters "Closed between" and "Lost reason".

## A2.12 Desk tabs by subject, date ranges, calmer tables (developer direction, 2026-12-24)

The developer: "no need to show this whole company thing. utilize spaces in dashboard page ... instead of today put leads then followups so we can move followups there. in the leads and follow ups instead of button filter add a date with range selector. improve the leads and followups table this looks full white and difficult to differentiate play with muted colors. so the whole dashboard doesn't look too bright."

### Screen

- Remove the reach captions ("Whole company", "Your team", "Yours") from every dashboard card. Reach stays in the data; scope rules are unchanged.
- Operations desk tabs: **Needs attention · Leads · Follow-ups** (the "Today" tab goes).
  - **Leads**: the Leads by staff table (wider reach), then the reader's own "New leads to contact" rows (3, with See all).
  - **Follow-ups**: the Follow-ups by staff table (wider reach), then the reader's own follow-ups due today or late (3, with See all).
  - Own-reach readers (no staff tables) see only their own rows in each tab; a tab with nothing shows one short line.
  - The reader's next service work moves to the Service work side card, under the ring, as "Your next work" (3 rows, See all), shown only when they have some.
- Leads and Follow-ups tabs each have a **date range picker** (presets Today, Yesterday, This week, This month, Last month, plus custom from–to with DatePicker; at most 366 days; remembered per tab with `useStoredChoice`), replacing the period buttons. Default Today.
- Tables, calmer: header row on a muted background (`bg-muted/50`), muted-foreground header text, row hover `bg-muted/40`, totals row on `bg-muted/60` with medium weight, zeros muted, softer dividers. The desk and other dashboard cards may use a muted inner surface where it helps separate parts; nothing in `components/ui/*` or the theme changes. Overall the dashboard should read less bright: prefer muted surfaces for inner panels, keep colour for charts, chips and figures.
- The Service work card: drop its reach caption; layout must still fit with the new "Your next work" rows.

### Server

- `GET /dashboard/leads-by-owner` accepts `from`, `to` (company DATEs, inclusive, validated, `to >= from`, at most 366 days) instead of `period`; `period` is removed. Response keeps `from`, `to`; drop `period`. Same cohort rule (`createdRangeWhere`).
- `GET /dashboard/follow-ups-by-owner` accepts optional `from`, `to` (same validation; default company today..today). Rows are follow-ups **due** in the range (`dueAt` within the company days, not archived), by assignee, in reach:
  ```ts
  { reach; from; to; rows: { assignee: { id; name; active }; due: number; done: number; open: number; late: number }[]; totals: { due; done; open; late } } | null
  ```
  `due` = all due in range (any status except cancelled if such a status exists; say which statuses count), `done` = status DONE, `open` = status OPEN, `late` = OPEN and `dueAt < now`. `due = done + open (+ others if any)`; say exactly.
- `GET /follow-ups` gains `dueFrom`, `dueTo` (company days on `dueAt`, validated, ANDed with view/`due`/scope) so every figure links: due → `view=ALL` + range; done → `view=DONE` + range; open → `due=OPEN` + range; late → `due=LATE` + range. Page URL key `due-between=<from>..<to>`, shown as a chip and in the filter panel ("Due between").
- Unit specs for the new folds, the range validation and the list fragment.
