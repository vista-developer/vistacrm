# CLAUDE.md

Vista Client Platform: a CRM, client lifecycle and billing-reminder platform for a finance, tax and accounting firm.
NestJS + Prisma + PostgreSQL in `server/`. Next.js App Router + RTK Query + shadcn/ui in `client/`.
**Account** = any outside company (prospect or client), never a user login. Staff see it as **Company / Companies** (UI label and `/companies` URLs, developer decision 2026-12-14); code, API routes (`/accounts`) and the Prisma model stay `Account`, because `Company` is already the firm (tenant) model. **Client** = an onboarded Account, shown under `/clients`; there is no Client table.
There are only two app folders: `server/` (backend) and `client/` (frontend). Never create `apps/`, `apps/api` or `apps/web`.

@AGENTS.md

## How work is split between agents

The main session is the **orchestrator**. It does not write feature code itself. It delegates to the subagents in `.claude/agents/`:

| Agent                | Writes to                                           | Job                                                        |
| -------------------- | --------------------------------------------------- | ---------------------------------------------------------- |
| `feature-planner`    | `context/plans/` only                               | Turns one build-plan feature into a contract               |
| `db-schema`          | `server/prisma/`                                    | Prisma models, migrations, seed                            |
| `backend-api`        | `server/src/`                                       | NestJS module, controller, service, DTOs, events           |
| `frontend-ui`        | `client/`                                           | RTK Query slice, pages, composed shadcn components         |
| `test-writer`        | `server/test/`, `server/src/**/*.spec.ts`, `client/**/*.test.tsx` | Guard, scope, flow and invariant tests       |
| `invariant-reviewer` | nothing (read-only)                                 | Checks the diff against the invariants, reports violations |
| `docs-keeper`        | `context/build-plan.md`, `progress-tracker.md`, `ui-registry.md` | Records what was built and verified    |

Run `/build-feature <NN>` to build one build-plan feature end to end. Run `/review-feature` to review the current diff on its own.

Rules for the orchestrator:

- One feature at a time. Never start feature N+1 until the developer has seen feature N.
- The plan file in `context/plans/` is the contract. Backend and frontend agents both build against it, which is what lets them run in parallel.
- If an agent reports a conflict between context docs, stop and ask the developer. Do not pick a side silently.
- A feature is `[x]` only after typecheck, lint, tests and the reviewer all pass. Otherwise it stays `[~]` with the gap written down.

## Known conflicts in the context docs (resolved here)

These are inconsistencies in `context/`. Until the docs are fixed, follow this table:

| Docs say                                             | Use                                                         |
| ---------------------------------------------------- | ----------------------------------------------------------- |
| NestJS module list in code-standards omits catalog, quotations, billing, etc. | The repo tree in `architecture.md` is complete |
| Client paths `client/app`, `client/components`, `client/store`, `client/lib` | `client/src/app`, `client/src/components`, `client/src/store`, `client/src/lib` (developer decision, 2026-12-14) |
| ui-rules / approved list say Lucide icons (`lucide-react`) | Hugeicons (`@hugeicons/react`, `@hugeicons/core-free-icons`), from the shadcn preset (developer decision, 2026-12-14) |
| library-docs says the nodemailer transport comes from the company `MAIL` Setting | `SMTP_*` env vars until the Settings feature moves it (developer decision, 2026-12-14) |
| db-schema `Deal` has no VAT fields or catalog link; VAT exists only on quotation lines | Plan 18: `vatMode` on catalog prices and deals; `Deal.vatRate`, `netAmount`, `vatAmount`, `serviceId?`, `packageId?`; forecasts sum `netAmount` (developer decision, 2026-12-18) |
| build-plan: the VAT setting comes with feature 19 | The `VAT` key and its 5.00 default come with feature 18; 19 adds the screen (developer decision, 2026-12-18) |
| db-schema / project-overview catalog shape (`Service.code` required, `isActive`, package prices monthly/quarterly/yearly only, no price currency or VAT option, `/settings/services` holds both) | Plan 18 section 9 amendment table: optional `code`, `archivedAt`, any `BillingInterval`, `currency` and `vatMode` on every price, `/settings/services` and `/settings/packages` (developer decision, 2026-12-18) |
| Quotation statuses are five; quotations have an owner like other owned records | Plan 19: sixth status `SUPERSEDED` (shown as Replaced); quotations follow their deal's owner, no `ownerId` (developer decision, 2026-12-19) |
| Accepting a quotation moves the deal through a `quotation.accepted` event listener (feature 21) | Plan 19: `DealsService.moveToAwaitingPayment` inside the accept transaction (developer decision, 2026-12-19) |
| db-schema `COMPANY_BRANDING` has no shape; architecture storage table has no logo | Plan 19 5.12: `COMPANY_BRANDING.logo`, PNG or JPEG up to 1 MB, stored under `branding/{companyId}/logo/`, `SETTINGS.configure`, Super Admin only by default (developer decision, 2026-12-19) |
| Quotation and proforma PDFs are drawn with pdfkit | Plan 19a: HTML templates printed by headless Chromium through `puppeteer`; pdfkit removed (developer decision, 2026-12-19) |
| E-signature on quotations is out of scope | In scope for feature 19b: online link, typed name plus drawn signature with an audit trail, offline signed upload, manual payment link after acceptance (developer decision, 2026-12-19) |
| `/settings/templates` holds quotation templates | Plan 19a: `/settings/quotation-templates` |
| `COMPANY_BRANDING` holds the logo file | Plan 19a: it points at a `BrandImage`; brand images and quotation templates are tables |
| db-schema `Engagement` has `mode` + `interval`, `ownerId`, optional `dealId`, `autoGenerateCycles` | Plan 21: one `billingInterval`, no `ownerId` (follows the deal owner), required unique `dealId` and `quotationId`; `autoGenerateCycles` left to 22 (developer decision, 2026-12-22) |
| architecture: `POST /deals/:id/onboard` with billing mode and amount | Plan 21: `POST /deals/:dealId/engagement { startDate, endDate?, billingContactIds, services }`; mode, interval and amount come from the accepted quotation (developer decision, 2026-12-22) |
| architecture: onboarding emits `engagement.created` | Plan 21: no event; feature 23 plans reminders from a change feed (feature 17 decision) (developer decision, 2026-12-22) |
| Plan 20 5.17: feature 22 adds `ProformaInvoice.billingCycleId` | Plan 21 adds it and joins the first-payment proforma to the first billing period; setting up a client never makes a bill (developer decision, 2026-12-22) |
| `/clients` shows only ACTIVE / PAUSED / CHURNED | Plan 21: also companies with a set-up, shown as "Waiting for first payment" (developer decision, 2026-12-22) |
| ui-rules onboarding steps "Client → Billing mode → Services → Review" with RadioGroup; six client tabs | Plan 21: Company → Billing (read-only) → Services → Review; tabs Overview and Engagement only (developer decision, 2026-12-22) |
| db-schema `ClientService`: `engagementId` or `accountId`, `assigneeId` required | Plan 21: both `engagementId` and an `accountId` copy; `assigneeId` optional until feature 24 (developer decision, 2026-12-22) |
| db-schema `BillingCycle` dates all required | Plan 21: `periodEnd` null for one-time work (developer decision, 2026-12-22) |
| architecture: changing an engagement regenerates only future cycles that are unpaid and have no issued document | Plan 21 5.7: the first period's dates may move while nothing is paid, even after its proforma was sent (a first-payment proforma prints no dates) (developer decision, 2026-12-22) |
| architecture: `payment.recorded` → listeners set Engagement ACTIVE, Account ACTIVE, Deal WON and emit `engagement.activated`, `deal.won`, `billing-cycle.created` | Plan 22: No events: activation runs inside the payment's transaction through `ActivationService`, `AccountsService`, `DealsService` (exactly once, never on rolled-back data); 23 plans reminders from a change feed (developer decision, 2026-12-22) |
| db-schema `Payment`: `billingCycleId` required, `paidAt` DATE | Plan 22: `billingCycleId` null only while waiting for the setup, `dealId` always; `paidOn`; plus `source`, `currency`, `onlinePaymentId`, `testMode`, void columns (developer decision, 2026-12-22) |
| plan 20 5.17: 22 drops the five paid-by-hand columns and points Mark as paid at real payments | Plan 22: Columns stay; each mark writes (and its clearing voids) one `PROFORMA_MARK` payment in the same transaction (developer decision, 2026-12-22) |
| db-schema `Engagement.autoGenerateCycles` (left to 22 by the 2026-12-22 row) | Plan 22: Not added: every active recurring engagement gets its periods until its end date (developer decision, 2026-12-22) |
| architecture "keep N future cycles", constant `BILLING_CYCLE_HORIZON = 3` | Plan 22: Periods appear `BILLING_CYCLE_LEAD_DAYS = 30` before they start; the constant is replaced (developer decision, 2026-12-22) |
| architecture: tax invoice records "number/date/amount/VAT" | Plan 22: Staff send subtotal and VAT; the server works out the total (the client never submits totals); the record can be voided (not in db-schema) (developer decision, 2026-12-22) |
| db-schema `TaxInvoice` has no void; `invoiceNumber` unique per company | Plan 22: `voidedAt` etc.; number unique among live ones, so a corrected upload can reuse it (developer decision, 2026-12-22) |
| ui-rules: deal and client tabs "Overview, Quotations, Billing, Services, Documents, Timeline" | Plan 22: Client: Overview, Billing, Engagement; deal: no new tab (its Client setup card links to Billing) (developer decision, 2026-12-22) |
| db-schema `Payment` "optional proof attachment" (an `Attachment` row) | Plan 22: Proof columns on `Payment` itself, stored under `payments/…` as the architecture storage table says (developer decision, 2026-12-22) |
| plan 20 5.17: `LATER_PERIOD` proformas join by start date alone | Plan 22: Join by start date only when currency and total also match, as the first period does (plan 21 5.5) (developer decision, 2026-12-22) |
| architecture: onboarding emits `engagement.created` / `billing-cycle.created` → reminders planner schedules `PAYMENT_*` | Plan 23: no events; a change feed on `BillingCycle`, `Engagement`, `Deal`, joined `ProformaInvoice` and the account's `Contact` `updatedAt`, plus the 6-hour full pass (developer decision, 2026-12-22) |
| architecture recipient roles "Later: `OWNER`, `ADMINS`, `CLIENT_BILLING_CONTACT`, `CLIENT_PRIMARY_CONTACT`" | Plan 23: `ADMINS` = active users with `BILLING.view` at Company scope; one client role `CLIENT_BILLING_CONTACTS` (billing contacts, else the primary contact); no separate primary role (developer decision, 2026-12-22) |
| db-schema `ReminderEvent` recipient "userId or contactId + email snapshot" | Plan 23: `recipientId` or `contactId` (CHECK exactly one); no email snapshot, the address is read at send time (developer decision, 2026-12-22) |
| architecture: client-facing emails use templates from `/settings/templates` | Plan 23: a fixed approved template file `mail/templates/payment-reminder.template.ts`; editable wording later (developer decision, 2026-12-22) |
| plan 17 / architecture: email reminders are at least once | Plan 23: client emails are at most once (`ReminderEvent.sendStartedAt`) and at most one per contact per period per day; staff emails stay at least once (developer decision, 2026-12-22) |
| plan 17 Q6: a due-day reminder is sent even on a day off | Plan 23: client emails never go on a day off (specific days move to the next working day, every-day mode skips it, nothing after 30 days late); staff rules unchanged (developer decision, 2026-12-22) |
| plan 17 / architecture `ReminderRule` timing: `DAY_AT_TIME` (one `offsetDays`) or `BEFORE_TIME` | Plan 23: payment subjects use `DAYS_AT_TIME` (`offsetDaysList`, 1 to 10 days) or `DAILY` (every working day from `offsetDays`, up to 30 days late); one client schedule per company on `PAYMENT_DUE`, days 0 to 30, by email only; other subjects unchanged (developer decision, 2026-12-22) |
| plan 17: one message group per subject | Plan 23: `PAYMENT_DUE` and `PAYMENT_OVERDUE` share a group family, so one message per person or contact per moment (developer decision, 2026-12-22) |
| plan 20 5.17 / plan 22 Q6: automatic later proformas "after 23", "22 brings its own schedule row" | Plan 23: `AutoPeriodProforma` keyed by billing cycle in `proformas/`, made `daysBefore` (7) before the due date at `sendTime` (09:00), setting `PERIOD_PROFORMAS` (developer decision, 2026-12-22) |
| project-overview: payment reminders "e.g. 7 days before, on due date, 3 and 7 days overdue" to client and staff | Plan 23: the client's "7 days before" message is the proforma email itself; client reminders start on the due day, on specific days or every working day, only for periods with a proforma sent on an earlier day (developer decision, 2026-12-22) |
| plan 22: Overdue means `dueDate` before today | Plan 23: reminders count from the later of the period's due date and its proforma's due date (`reminderDueDate`); `/billing`'s Overdue flag is unchanged (developer decision, 2026-12-22) |
| db-schema / project-overview `ServiceCycle` status `PENDING`, `IN_PROGRESS`, `SUBMITTED`, `COMPLETED`, `OVERDUE` | Plan 24: `NOT_STARTED`, `WAITING_DOCUMENTS`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `SKIPPED`; overdue is worked out from `dueDate`, never stored (developer decision, 2026-12-23) |
| db-schema `ServiceCycle` fields (`completedAt`, `notes`; `periodEnd` required) | Plan 24: `completedOn` DATE + `completedById`, `skipReason`, `note`, `referenceNumber`, `dueSetByHand`, `statusChangedAt`, `sequence`, copies `accountId`, `serviceId`, required `assigneeId`; `periodEnd` null for one-time work (developer decision, 2026-12-23) |
| db-schema `ClientService` "optional per-client due-day override", status `ACTIVE` / `PAUSED` / `ENDED` | Plan 24: per-client `dueMonthsAfter` + `dueDaysAfter` override, `nextPeriodStart`, `pausedAt`, `endedAt`; status adds `WAITING` (before the first payment) (developer decision, 2026-12-23) |
| db-schema `Service` has no due rule | Plan 24: `Service.dueMonthsAfter`, `dueDaysAfter` (catalog default due rule) (developer decision, 2026-12-23) |
| Plan 21 Q8: "feature 24 will require an assignee" | Plan 24: `ClientService.assigneeId` stays nullable; work is generated only for assigned services, so every piece of work has an assignee (developer decision, 2026-12-23) |
| architecture: first payment → client-services listener generates ServiceCycles; events `service-cycle.created`, `service-cycle.due-changed` | Plan 24: no events; activation calls `ClientServicesService.startWithin` in the payment transaction, an hourly job generates work, feature 25 plans reminders from a change feed (developer decision, 2026-12-23) |
| architecture: "keep N future … ServiceCycles generated" | Plan 24: work appears `SERVICE_CYCLE_LEAD_DAYS = 30` before its period starts (developer decision, 2026-12-23) |
| architecture: changing a service regenerates only future cycles that are unpaid and have no issued document | Plan 24: only untouched, not-started work from a chosen date is replaced; started work is never changed (developer decision, 2026-12-23) |
| ui-rules / plan 21: client tabs Overview, Billing, Engagement | Plan 24: Overview, Billing, Services, Engagement; Services shown with `CLIENT_SERVICES.view` (developer decision, 2026-12-23) |
| db-schema / architecture: `Attachment` has four links (lead, account, contact, deal) | Plan 24 Part B: a fifth home, `serviceCycleId`, with `CLIENT_SERVICES` access (developer decision, 2026-12-23) |
| ui-tokens: `lead-*` and `stage-*` colours only through their own badges | Plan 24 (as plan 22's billing badge): the service work badge reuses their values through `lib/service-work.ts` (developer decision, 2026-12-23) |
| architecture: first payment → client-services listener; reminders planner schedules `SERVICE_*`; event `service-cycle.due-changed` | Plan 25: no events; a change feed on `ServiceCycle` and `ClientService` `updatedAt` (documents: plus `DocumentRequest` and the account's `Contact`), plus the 6-hour full pass (developer decision, 2026-12-23) |
| db-schema `ReminderRule`: "The service/package filter and `templateKey` come with feature 25" | Plan 25: `ReminderRule.serviceIds` (service subjects only, empty = all, at most 20); no package filter; no `templateKey` (one fixed template file per client subject) (developer decision, 2026-12-23) |
| architecture recipient roles "Later: … `CLIENT_PRIMARY_CONTACT`"; invariant "Reminders to clients go only to contacts flagged as billing/primary contacts" | Plan 25: `CLIENT_DOCUMENT_CONTACTS` = contacts with `Contact.isDocumentsContact`, else the primary contact; billing contacts never get document requests (developer decision, 2026-12-23) |
| Plan 23: `ADMINS` = active users with `BILLING.view` at Company scope | Plan 25: `ADMINS` means the subject module's Company-scope viewers: `BILLING` for payment subjects, `CLIENT_SERVICES` for service subjects (developer decision, 2026-12-23) |
| Plan 23: `DAYS_AT_TIME` / `DAILY` are for payment subjects; one client schedule per company on `PAYMENT_DUE` | Plan 25: also `SERVICE_DUE` (days −30 to 0), `SERVICE_OVERDUE` (1 to 30) and `DOCUMENT_REQUEST` (1 to 30 days after asking); a second client schedule per company on `DOCUMENT_REQUEST`; `DAILY` not allowed with `ADMINS` on service subjects (developer decision, 2026-12-23) |
| db-schema `ReminderEvent` typed subject links "`serviceCycleId` comes with 25" | Plan 25: `serviceCycleId` for `SERVICE_*`, `documentRequestId` for `DOCUMENT_REQUEST`; CHECK exactly one of five links (developer decision, 2026-12-23) |
| architecture subject `DOCUMENT_REQUEST`; project-overview "clients can be reminded to send documents" | Plan 25: table `DocumentRequest` (one open per work); the first email is sent by staff with **Ask the client for documents** (`CLIENT_SERVICES.send`); follow-ups by the documents schedule until the work leaves Waiting for documents (developer decision, 2026-12-23) |
| architecture: client-facing emails use templates from `/settings/templates` (documents) | Plan 25: a fixed approved file `mail/templates/document-request.template.ts`; editable wording later (developer decision, 2026-12-23) |
| Plan 23: at most one client email per contact per period per day | Plan 25: documents: at most one per contact per piece of work per day, the first email included (developer decision, 2026-12-23) |
| Plan 24 5.3: touched work = moved, note, reference, hand-set due date, file | Plan 25: also any document request (developer decision, 2026-12-23) |
| Plan 24 answer: Sales `CLIENT_SERVICES` View and Edit at Own scope | Plan 25: Admin, Manager, Sales and Service staff also get `CLIENT_SERVICES` Send (developer decision, 2026-12-23) |
| project-overview Dashboard: separate Admin, Manager, Sales and Service staff dashboards | Plan 26: one `/dashboard`; "My work" (assigned to or owned by me) and "Overview" (my reach); each card needs its module's View and follows that list's scope; no role names in code (developer decision, 2026-12-23) |
| Plan 01 open question: a permission module for the dashboard | Plan 26: none; `GET /dashboard` is `@AuthenticatedOnly()` with per-section module checks; `REPORTS` gates `/reports` only (developer decision, 2026-12-23) |
| architecture invariant: "Forecast = sum(amount × stage probability) over open deals" | Plan 26: sum of `netAmount × probability / 100` over open deals (Awaiting Payment included), per currency and billing interval, rounded once per line (developer decision, 2026-12-23) |
| project-overview / build-plan "revenue" (undefined) | Plan 26: money received = live, non-test payments by `paidOn`, gross; invoiced = live tax invoices by `issueDate`, net and VAT (developer decision, 2026-12-23) |
| Reports scope (not defined) | Plan 26: module scope AND `REPORTS` scope on the same owner field; `ownerIds` only narrows (developer decision, 2026-12-23) |
| ui-tokens / globals.css `--chart-1` … `--chart-5` (a grey ramp) | Plan 26: blue, green, amber, red and grey, light and dark values in plan 26 6.5, used only through `lib/chart-colors.ts` (developer decision, 2026-12-23) |
| ui-registry planned `KpiCard`, `FunnelChart`, `ForecastChart` | Plan 26: `KpiCard`, `FunnelChart`; no `ForecastChart` (open deals by stage table instead) (developer decision, 2026-12-23) |
| code-standards RTK tag list | Plan 26: reports reuse the `Dashboard` tag; no `Report` tag (developer decision, 2026-12-23) |
| progress-tracker: `DashboardPlaceholder` keeps `max-w-xl` until 26 | Plan 26 Part A deletes it (developer decision, 2026-12-23) |
| Plan 26 Part A: the dashboard is a grid of number tiles (`KpiCard`, `DashboardSection`) | Plan 26 A2: header; equal compact stat cards; Operations desk (Needs attention; Today with Leads by staff, Follow-ups by staff, Yours); chart card (Money, Deals, Leads funnel); Operational overview rings; service work ring; bills coming up; ranking cards (lead sources, top clients, top staff); no quick actions; `KpiCard` and `DashboardSection` removed (developer direction, 2026-12-23/24) |
| Plan 26 Q15 / Part B: the money received list comes with Part B (`GET /reports/money/payments`) | Plan 26 A2: `GET /payments`, `/payments/summary` (BILLING view and DEALS view) and the page `/billing/payments`; Part B links there (developer direction, 2026-12-23) |
| Plan 26 Part B: chart colours, the shadcn `chart` component, funnel, money chart, `LeadsService.funnel`, open deals by stage | Plan 26 A2: they come with A2 and Part B reuses them (developer direction, 2026-12-23) |
| `ReceivablesSummary` (plan 22): `outstanding`, `overdue`, `dueNext30Days`, `periods` | Plan 26 A2: also `latePeriods` per currency |
| Plan 26 Q14: refresh on open and on tab focus | Plan 26 A2: the same, with at least 30 seconds between refreshes on focus |
| Plan 26 6.5: chart colours blue, green, amber, red, grey; charts drawn with shadcn `chart` / recharts | Plan 26 A2: six vibrant tokens `--chart-1`..`--chart-6` (blue, emerald, amber, coral, violet, cyan) through `lib/chart-colors.ts`; rings and funnel use the vendored Bklit charts in `components/charts/` (motion, visx, number-flow), as in the developer's vistamanage app; money and deals charts stay recharts (developer direction, 2026-12-24) |
| Lists had no filter for leads by source per period on the dashboard, follow-ups late/today only, payments by company, deals by created date | Plan 26 A2.11: `/follow-ups?due=LATE\|TODAY\|OPEN` (page `due`), `/payments?accountIds` (page `company`), `/deals?createdFrom&createdTo` (page `created`) (developer direction, 2026-12-24) |
| Plan 26 4.2: five report routes, including `/reports/money/payments` and `/reports/receivables` | Plan 26 B: `GET /reports/sales`, `/reports/money` (with ageing), `/reports/service-work`; payments open `/billing/payments`, invoiced opens `/billing/tax-invoices` (developer decision, 2026-12-24) |
| Plan 26 5.3: report figures open the list with the same filters | Plan 26 B: when the Reports reach is narrower than the module's, report responses carry `links.ownerIds` and every link adds them, so list totals still equal the figures (developer decision, 2026-12-24) |
| Lists: billing `due` is OVERDUE / NEXT_30_DAYS / LATER; service work and deals have no due-between, outcome or closed-date filters | Plan 26 B: billing `due` gains four late buckets plus `currencies` and page key `company`; service work `dueFrom`/`dueTo` and `outcomes`; deals `closedFrom`/`closedTo` and `lostReasons` (developer decision, 2026-12-24) |
| architecture: CSV imports run on a BullMQ queue (Redis) | Plan 27: imports run on a database-polled timer like the other jobs (no Redis); 200-row batches, each its own transaction (developer decision, 2026-12-24) |
| Plan 01 open question / architecture: who may open the audit log | Plan 27: new permission module `AUDIT_LOG`, View only, always Company scope (DB CHECK), Admin on by default; the viewer shows stored old and new values; the log is never exported (developer decision, 2026-12-24) |
| ui-rules: export is a bulk action on selected rows; CSV only | Plan 27 (B2): an Export button in each list toolbar opens an export dialog: CSV or Excel (.xlsx via `exceljs`, with formats, frozen header, filters and validation lists), all matching rows or only the selected ones, editable filters, column checklist, live row count, cap 10,000 (developer decision, 2026-12-24) |
| architecture: CSV import (leads, companies, contacts) | Plan 27: CSV or .xlsx (first sheet); a dry-run check first; leads arrive New, companies as Prospects; duplicates skipped by default ("Add them anyway" for leads only) (developer decision, 2026-12-24) |
| Plan 26 B: the Money report opens with REPORTS + BILLING view + DEALS view (any scope) | Money report (page and table exports) also needs BILLING scope Team or Company; own-only billing readers (built-in Sales) keep the Sales and Service work reports (developer decision, 2026-12-24) |
| ui-tokens "Standard control `h-8`, large `h-9`" | 40 px controls, 44 px targets on phones (developer direction, 2026-12-22) |
| Architecture repo tree / code-standards module list have no Meta module; `integrations/` holds AccountingProvider adapters | Plan 28: new module `server/src/meta-leads/`; `integrations/` unchanged (developer decision, 2026-12-24) |
| Architecture extensibility rule 7: company options as `Setting` JSON keys | Plan 28: the Meta connection, Pages, forms and lead events are tables (encrypted tokens); tokens never in `Setting` (developer decision, 2026-12-24) |
| db-schema `PermissionModule` list | Plan 28: adds `INTEGRATIONS`, View and Configure only, always Company scope (DB CHECK); Super Admin and Admin on by default (developer decision, 2026-12-24) |
| Plan 10 / db-schema: automatic channels write custom form questions to `Lead.intakeAnswers` | Plan 28: unmapped Meta answers go into `Lead.requirement` ("What they need"), one "Question: answer" line each; `intakeAnswers` only when that text is cut at 2,000 characters (developer decision, 2026-12-24) |
| db-schema Setting `DEFAULT_LEAD_OWNER`; plan 10 Q1 "one default person" for automatic leads | Plan 28: no automatic assignment; each Meta form has a holding person, plus a fallback person on the connection; no `DEFAULT_LEAD_OWNER` key (developer decision, 2026-12-24) |
| db-schema `Lead` fields | Plan 28: `Lead.assignPendingSince` ("Needs assigning", automatic leads only, DB CHECK), cleared by reassign, handover, conversion or "Keep with" (`POST /leads/:id/keep-owner`, `LEADS.assign`) (developer decision, 2026-12-24) |
| Architecture: "you were given a lead" notifications come later with real-time notifications | Plan 28: a bell notice to the holding person for each Meta lead; `NotificationKind` adds `NEW_LEAD` and `INTEGRATION_ATTENTION` (developer decision, 2026-12-24) |
| Invariant: every POST/PATCH/DELETE has a class-validator DTO | Plan 28: `POST /webhooks/meta` has none (signature over the raw bytes plus a narrowing parser), like the Stripe webhook (developer decision, 2026-12-24) |
| code-standards: list endpoints accept `search` and `sort` | Plan 28: the Meta lead events list is newest first with no `search` or `sort`, like the audit log (developer decision, 2026-12-24) |
| code-standards RTK tag list | Plan 28: adds `MetaIntegration` (developer decision, 2026-12-24) |
| code-standards Environment Variables | Plan 28: adds `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `INTEGRATIONS_ENCRYPTION_KEY` (all five or none) (developer decision, 2026-12-24) |
| code-standards: `@nestjs/throttler` Redis storage "in feature 28" | Feature 28 is now Meta lead ads; Redis-backed throttling belongs to 30 Hardening (developer decision, 2026-12-24) |
| project-overview pages list | Plan 28: `/settings/integrations`, `/settings/integrations/meta` (+ `/callback`), and public `/privacy-policy`, `/terms-of-service`, `/data-deletion` (developer decision, 2026-12-24) |
| ui-rules: record forms use a wide right side sheet | Plan 28: Meta form settings use the wide two-pane dialog (not a record form) (developer decision, 2026-12-24) |
| Plan 10: page, form, campaign and ad ids go on a later intake record | Plan 28: that record is `MetaLeadEvent`; no ad ids on `Lead` (developer decision, 2026-12-24) |
| db-schema company boundary: services take `companyId` from the signed-in user | Plan 28: `GET /public/legal-entity` uses the deployment's one company (oldest row); the Meta webhook uses the switched-on Page's company (single company per deployment in v1) (developer decision, 2026-12-24) |
| `COMPANY_PROFILE` fields (legal name, address, TRN, phones, email, website) | Plan 28: adds optional `privacyEmail` ("Contact for privacy requests", falls back to `email`) (developer decision, 2026-12-24) |
| db-schema `User` has no picture or signature; architecture storage table has no profile pictures | Plan 28d: table `UserAvatar` (one per user, new row per upload, re-encoded 256 x 256 WebP or PNG) and `User.emailSignature` (plain text, at most 500 characters and 8 lines); pictures under `users/{companyId}/avatars/{userId}/{uuid}.{ext}`, served by `GET /user-avatars/:id/content` to any signed-in user of the same company, cached as immutable (developer decision, 2026-12-25) |
| project-overview `/profile` (password only) | Plan 28d: `/profile` has a header card, picture, email signature, read-only work info and password; admins with `USERS` Edit change another person's picture and signature in `/settings/users`; a person cannot change their own name or email (developer decision, 2026-12-25) |
| code-standards approved list has no image library | Plan 28d: pictures are cropped and re-encoded by the existing puppeteer Chromium (canvas), which also strips metadata; no `sharp` or other image package (developer decision, 2026-12-25) |
| Staff document emails are the staff message plus the footer; client-facing wording is fixed | Plan 28d: the sender's own signature follows the message in quotation, proforma and tax invoice emails and in the first document request email; automatic proformas use the signature of the person they sign as (none when they fall back to the company name); scheduled client reminders have none; no company-wide signature (developer decision, 2026-12-25) |
| ui-rules: keep generated geometry; shadcn `Avatar` sizes `sm`, `default`, `lg` | Plan 28d: `UserAvatar size="xl"` sets `size-24` on the `Avatar` root for the profile header (size only, shape unchanged) (developer decision, 2026-12-25) |
| ui-rules: record forms use a wide right side sheet | Plan 28d: the admin "Edit details" for a user is a wide two-pane dialog (picture left, name, email and signature right) (developer decision, 2026-12-25) |
| architecture: "New users get an emailed set-password invite link …; admins never type passwords"; plan 04 Q12: no admin-triggered reset | Plan 28e: people with USERS Configure (built-in Admin; Super Admin by bypass) may send a reset link or set a password for people they manage (scope + assignable-role rule), never their own; invites unchanged; no forced change at next sign-in (developer decision, 2026-12-25) |
| db-schema `PermissionModule` capabilities: USERS Configure has no meaning | Plan 28e: USERS Configure = reset other people's passwords (send a link or set one) (developer decision, 2026-12-25) |
| code-standards: auth rate limits only on `/auth` routes | Plan 28e: throttler `adminPassword` (10 per 15 minutes per admin) on the two password routes, with its own guard; auth limits unchanged (developer decision, 2026-12-25) |
| architecture / ui-rules: the bell is polled every minute | Plan 28c: Socket.IO live events (namespace `/notifications`) from a 2 s database feed; the bell polls every 5 min while connected, every minute while not (developer decision, 2026-12-25) |
| architecture: "you were given a lead" notifications come later with real-time notifications; feature 17 note "lead, company or follow-up" | Plan 28c: `LEAD_ASSIGNED` for reassign, hand-over and create-for-someone only; not self-assignment, imports or conversion; other records later (developer decision, 2026-12-25) |
| library-docs Socket.IO: authenticate with the access token, fall back to the access cookie | Plan 28c: the cookie first, then handshake `auth.token` (the same order as HTTP); Origin must equal `CLIENT_URL`; sessions re-checked every 15 s and before every emit, socket closed at token expiry (developer decision, 2026-12-25) |
| architecture: Socket.IO and more servers need Redis | Plan 28c: no Redis; one server process; the database feed and the `pushStartedAt` claim also work with several servers; the Redis adapter and Redis throttling stay with feature 30 (developer decision, 2026-12-25) |
| db-schema `Notification` fields; `NotificationKind` | Plan 28c: `Notification.pushStartedAt`, index `(createdAt, id)`; kind `LEAD_ASSIGNED`; new `NotificationPreference` and `PushSubscription` tables (developer decision, 2026-12-25) |
| code-standards approved list | Plan 28c: adds `web-push` and `@types/web-push` (server) (developer decision, 2026-12-25) |
| code-standards Environment Variables | Plan 28c: adds `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (all three or none; none = push off); the client fetches the public key from `GET /notifications/push/config`, no `NEXT_PUBLIC_*` (developer decision, 2026-12-25) |
| ui-rules: a new notice shows one sonner toast with Open | Plan 28c: the same toast, which can be turned off per device ("Pop-up messages") (developer decision, 2026-12-25) |
| project-overview `/profile` (password only) | Plan 28c: `/profile` gains a Notifications panel at the bottom (push on this device, devices, per-kind bell and push) (developer decision, 2026-12-25) |
| build-plan order: one feature at a time; 28 Part B next | 28c real-time notifications built after 28d and 28e and before 28 Part B and 28f; 28 stays `[~]`; deploy after 28c (developer decision, 2026-12-25) |
| ui-rules / layout: settings pages are tabs under `/settings` | Plan 28f: `/settings` is a grouped overview of cards (Company & people; Sales; Catalog & billing; Automation & integrations; Data & security); each page opened from it has a "Back to settings" button (developer decision, 2026-12-25); `/settings/pipelines` stays "Deal stages" (developer decision, 2026-12-26) |
| Governing law of the public legal pages (not defined) | Plan 28: UAE federal law, courts of the Emirate of Ajman (firm in an Ajman free zone, not DIFC/ADGM); one constant in `client/src/lib/legal/legal-status.ts`; adviser confirms (developer decision, 2026-12-24) |

## Commands

```bash
# server
cd server && npm run build && npm run lint && npm test
cd server && npm run test:db          # DB tests on the dev DB, inside rolled-back transactions
cd server && npx prisma migrate dev --name <descriptive_name>
cd server && npx prisma db seed

# client
cd client && npm run build && npm run lint
cd client && npx tsc --noEmit
```

Replace these with the real scripts once `package.json` files exist.
