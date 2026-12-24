# Feature 27: Global Search, CSV Import/Export, Audit Log Viewer

Build-plan entry: `context/build-plan.md` → Phase 10 → 27 (no detail lines; this plan defines it).
Built in four parts, each with its own build check, manual test and commit, in this order:

- **Part A — Global search** (no schema change)
- **Part B — CSV and Excel export** of lists and report tables, through an export dialog (one enum value; revised by **B2** at the end)
- **Part C — CSV and Excel (.xlsx) import** of leads, companies and contacts (new `ImportJob` table and a database-polled runner; .xlsx added by **C2** at the end)
- **Part D — Audit log viewer** (new permission module `AUDIT_LOG`)

Facts found while planning that the orchestrator should know:

- **No CSV import exists today.** There is no `imports/` module, no `ImportJob` model and no import UI. `csv-parse` is installed but unused. Part C builds the first one.
- No `search/` module exists. `ImportJob` is listed in `db-schema.md` and the `ImportJob` RTK tag exists on the client, but the table was never built.
- `IMPORTS` exists as a `PermissionModule` (Admin: View, Create, Import at Company scope) but nothing on the server uses it. Every module already has `canImport` / `canExport` flags. Seeded Export rights: Admin on LEADS, CONTACTS, ACCOUNTS, DEALS, QUOTATIONS, PROFORMAS, BILLING, CLIENT_SERVICES, ACTIVITIES, TASKS, REPORTS; Manager on LEADS, CONTACTS, ACCOUNTS, DEALS, REPORTS; Sales and Service staff have none. Import rights: Admin on LEADS, CONTACTS, ACCOUNTS only. **None of these defaults change in this feature.**
- Plan 26 Q16 (answered "as recommended"): CSV export of reports waits for feature 27. Report figures already open their lists with matching filters (plan 26 Q12).

---

## 1. Goal

When done, a signed-in person can press **Search** in the header (or Ctrl/Cmd + K), type a name, email, phone, company or document number, and jump straight to the matching lead, company, contact, deal, quotation or proforma. They see only records their role and scope already let them open. A person with the Export right on a list (for example Admin on Leads) can press **Export** on that list and get a CSV of exactly the rows the list shows with the current filters. On a report tab they can download each table as CSV. A person with the Import right on Leads, Companies or Contacts can upload a CSV file and see a check of every row first: how many are ready, which are duplicates, and which have problems, by row and column. They then start the import, which runs in the background, and follow its progress. Import history is under **Settings → Imports**. A person with the new **Audit log** right can open **Settings → Audit log** and see every recorded change across the company: who did it, when, to which record, and which fields changed from what to what. They can filter by date range, person, record type and kind of change.

---

## 2. Scope

### In

- **Part A:** `GET /search` across six record types (leads, companies, contacts, deals, quotations, proformas), each in its own module's View right and scope. Header search button, Ctrl/Cmd + K, a grouped result dialog, and "See all" links into the matching list with `?search=`.
- **Part B:** `GET /<list>/export` on twelve lists (Leads, Companies, Contacts, Deals, Quotations, Proformas, Billing periods, Payments, Tax invoices, Clients, Service work, Follow-ups). Each needs that module's Export right and takes the list's own query DTO, so filters, search, archived view, sort and scope match the list exactly. Capped at 10,000 rows. One audit row per export (counts and filter names only). Report table CSVs (`GET /reports/<tab>/export?table=`) with `REPORTS.export`. An Export button on each list toolbar and a download icon on each report table.
- **Part C:** Import of Leads, Companies and Contacts from CSV (UTF-8, comma, semicolon or tab). The upload is checked first without writing anything (dry run), then the import starts. A background runner adds rows in batches of 200, one transaction per batch, with the cursor saved in the same transaction (safe to resume, never adds a row twice). Duplicate handling, per-row errors without cell values, a template download, cancel, and an import history page.
- **Part D:** New permission module `AUDIT_LOG` (View only, always whole company). `GET /audit-log` with filters, `GET /audit-log/people`, and the `/settings/audit-log` page with a details sheet.

### Out

- Importing deals, quotations, payments, engagements, client services or anything with money. Imported companies are always **Prospect**: an existing client becomes a client only through the normal onboarding and first-payment flow (architecture invariant "A deal reaches WON only through its first recorded payment"). See Q12.
- Updating existing records from a CSV (upsert). Import only adds.
- Undoing a whole import. Each added record can be archived as usual. Every added record's `*.created` audit row carries the `importJobId`, so a later feature could undo an import.
- Exporting the audit log, scheduled or emailed exports. (Excel files and exporting selected rows are now in scope: see B2.)
- A bell notification when an import finishes (the dialog and the Imports page show progress).
- Search inside notes, activity bodies, files or form answers; search of payments, tax invoices, billing periods or service work; recent searches; trigram or full-text indexes (see Part A 5.3).
- Changing any seeded Export or Import default; giving Sales or Service staff export rights.
- Record-name resolution in the audit viewer (it shows record type plus an **Open** link, not the record's name; see Part D 5.3).
- Rate limiting of search and export (feature 28 Hardening).

---

## 3. Prisma changes

### Part A

None. Search uses Prisma `contains` / `startsWith` with `mode: 'insensitive'` on columns already indexed for list search. At the firm's volumes (thousands of rows per table) this needs no index. `db-schema.md` says "consider `pg_trgm` only after measuring". If measurement later shows slow searches, a separate migration would add `CREATE EXTENSION IF NOT EXISTS pg_trgm` and GIN trigram indexes in raw SQL. That migration is not part of this feature.

### Part B

- `AuditEntity` gains `DATA_EXPORT`.
- Migration `20261228090000_add_data_export_audit_entity`: `ALTER TYPE "AuditEntity" ADD VALUE 'DATA_EXPORT';` (on its own, because Postgres cannot use a new enum value in the same transaction that adds it).
- No table changes. No seed changes.

### Part C

> Amended 2026-12-24 by C2.1 (`ImportFileFormat`, `format`, nullable `delimiter`).

Enums:

```prisma
enum ImportEntity { LEADS ACCOUNTS CONTACTS }
enum ImportStatus { PREVIEWED QUEUED RUNNING COMPLETED FAILED CANCELLED EXPIRED }
enum ImportFailure { IMPORTER_INACTIVE PERMISSION_LOST FILE_MISSING UNEXPECTED }
```

`AuditEntity` gains `IMPORT_JOB`.

Model:

```prisma
model ImportJob {
  id              String         @id @default(uuid()) @db.Uuid
  companyId       String         @db.Uuid
  createdById     String         @db.Uuid
  entity          ImportEntity
  status          ImportStatus   @default(PREVIEWED)
  /// Sanitized display name (same sanitizer as Attachment names), max 200. Never logged or audited.
  fileName        String         @db.VarChar(200)
  byteSize        Int
  /// imports/{companyId}/{id}.csv while the content is kept; null once removed.
  storageKey      String?
  /// [{ header, field | null }] in file order; null field = ignored column.
  columns         Json
  /// { defaultSourceId?, ownerId?, duplicates: 'SKIP' | 'IMPORT' }
  options         Json
  delimiter       String         @db.VarChar(1)
  totalRows       Int
  readyRows       Int
  duplicateRows   Int
  errorRows       Int
  processedRows   Int            @default(0)
  insertedCount   Int            @default(0)
  skippedCount    Int            @default(0)
  failedCount     Int            @default(0)
  /// [{ row, column | null, kind: 'ERROR' | 'DUPLICATE', message }], at most IMPORT_ERRORS_MAX. Never a cell value.
  errors          Json           @default("[]")
  errorsTruncated Boolean        @default(false)
  failure         ImportFailure?
  attempts        Int            @default(0)
  leaseUntil      DateTime?      @db.Timestamptz(3)
  startedAt       DateTime?      @db.Timestamptz(3)
  finishedAt      DateTime?      @db.Timestamptz(3)
  expiresAt       DateTime       @db.Timestamptz(3)
  createdAt       DateTime       @default(now()) @db.Timestamptz(3)
  updatedAt       DateTime       @updatedAt @db.Timestamptz(3)

  company   Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User    @relation("ImportJobCreator", fields: [createdById], references: [id], onDelete: Restrict)

  @@index([companyId, createdAt])
  @@index([companyId, createdById, createdAt])
}
```

Back-relations: `Company.importJobs ImportJob[]`, `User.importJobs ImportJob[] @relation("ImportJobCreator")`.

Raw SQL in the migration (verify with an empty `prisma migrate diff` afterwards):

- CHECK `ImportJob_counts`: every count `>= 0`; `processedRows = insertedCount + skippedCount + failedCount`; `processedRows <= totalRows`; `totalRows <= 5000`; `readyRows + duplicateRows + errorRows = totalRows`; `attempts >= 0`.
- CHECK `ImportJob_content`: `status NOT IN ('QUEUED','RUNNING') OR "storageKey" IS NOT NULL`.
- CHECK `ImportJob_failure`: `(status = 'FAILED') = ("failure" IS NOT NULL)`.
- CHECK `ImportJob_finished`: `(status IN ('COMPLETED','FAILED','CANCELLED','EXPIRED')) = ("finishedAt" IS NOT NULL)`.
- CHECK `ImportJob_delimiter`: `delimiter IN (',', ';', E'\t')`.
- Partial index `ImportJob_runnable` on `("leaseUntil")` WHERE `status IN ('QUEUED','RUNNING')`.
- Partial index `ImportJob_previewed` on `("expiresAt")` WHERE `status = 'PREVIEWED'`.

Migrations: `20261228090100_add_import_enums` (the three enums and `AuditEntity` `IMPORT_JOB`), then `20261228090200_add_import_jobs` (table, FKs, indexes, CHECKs). Hand-written SQL applied with `prisma migrate deploy`, as features 08 onwards.

Seed: none (dev seed may add nothing; imports are made through the UI).

### Part D

- `PermissionModule` gains `AUDIT_LOG` (declared after `IMPORTS`).
- Migration `20261228090300_add_audit_log_permission_enum`: `ALTER TYPE "PermissionModule" ADD VALUE 'AUDIT_LOG';`
- Migration `20261228090400_add_audit_log_permission_rows`:
  - For every `CompanyRole` that has permission rows (every role except Super Admin, which has none), insert an `AUDIT_LOG` row if missing: scope `COMPANY`, all flags false, except built-in `ADMIN` (`systemRole = 'ADMIN'`), which gets `canView = true` (see Q3).
  - CHECK `RolePermission_audit_log_view_only`: `module <> 'AUDIT_LOG' OR (scope = 'COMPANY' AND NOT "canCreate" AND NOT "canEdit" AND NOT "canDelete" AND NOT "canImport" AND NOT "canExport" AND NOT "canAssign" AND NOT "canSend" AND NOT "canConfigure")`.
- Seed (`prisma/seed/built-in-roles.ts`): `AUDIT_LOG: p('COMPANY', 'V')` for ADMIN; `p('COMPANY', '-')` for MANAGER, SALES, SERVICE_STAFF (a new constant `NONE_COMPANY`, because the CHECK requires Company scope). Add `AUDIT_LOG` to `PERMISSION_MODULES` there. The seed still only inserts missing rows.

---

## 4. API contract

Conventions for every route below: `{ success, data }` envelope (except file answers); errors `{ success: false, error }`; 401 without a session; 403 `"You do not have permission to do this."` (the existing `FORBIDDEN_MESSAGE`) when the guard or a service check refuses; ids validated with the UUID pipe; hidden and missing records both answer 404 with the module's not-found message.

### Part A: search

#### `GET /search`

- Guard: `@AuthenticatedOnly()`. Each group is included only if the reader has that module's View (same pattern as `GET /dashboard`, plan 26). A reader with no View on any of the six gets `groups: []`.
- DTO `SearchQueryDto` (query):
  - `q: string`: `@Transform(trimString)`, `@IsString()`, `@MinLength(SEARCH_MIN_LENGTH)` (2) with the message "Type at least 2 characters", `@MaxLength(SEARCH_MAX_LENGTH)` (120).
  - `limit?: number = 5`: `@Type(() => Number)`, `@IsInt()`, `@Min(1)`, `@Max(SEARCH_GROUP_MAX_LIMIT)` (10). Items per group.
- Response `data`:

```ts
type SearchKind = 'LEAD' | 'ACCOUNT' | 'CONTACT' | 'DEAL' | 'QUOTATION' | 'PROFORMA';

type SearchHit =
  | { kind: 'LEAD'; id: string; title: string /* name */; subtitle: string | null /* company name */;
      detail: string | null /* email, else phone */; status: LeadStatus; archived: false }
  | { kind: 'ACCOUNT'; id: string; title: string /* name */; subtitle: string | null /* domain */;
      detail: string | null /* city, country */; status: AccountStatus; archived: false }
  | { kind: 'CONTACT'; id: string; title: string /* "First Last" */; subtitle: string | null /* visible company name, else null */;
      detail: string | null /* email, else phone */; status: null; archived: false }
  | { kind: 'DEAL'; id: string; title: string; subtitle: string | null /* visible company name, else null */;
      detail: null; status: { name: string; type: PipelineStageType }; archived: false }
  | { kind: 'QUOTATION'; id: string; title: string /* number + " v" + version */; subtitle: string /* deal title */;
      detail: null; status: QuotationStatus; archived: false }
  | { kind: 'PROFORMA'; id: string; title: string /* number */; subtitle: string /* deal title */;
      detail: null; status: ProformaState; archived: false };

type SearchGroup = { kind: SearchKind; items: SearchHit[]; more: boolean };
type SearchResult = { q: string; groups: SearchGroup[] }; // fixed order: LEAD, CONTACT, ACCOUNT, DEAL, QUOTATION, PROFORMA; only groups the reader may view; a group with no hits is still returned with items: []
```

- Errors: 400 for `q` too short or too long, or `limit` out of range; 500 "Search failed. Try again." (log `[search:search]` with the error class only, never `q`).

### Part B: export

> Revised 2026-12-24: B2 (end of this plan) replaces the parts of this section that differ (routes, DTOs, columns, file headers, audit payload).

#### List exports

Each route:

- Is declared **before** the controller's `:id` routes.
- Takes **the list's own query DTO unchanged**. `page` and `limit` are accepted and ignored, so the client sends the list's exact URL query. Because the global `ValidationPipe` uses `forbidNonWhitelisted`, reusing the DTO is what makes the filters identical.
- Answers a file, not the envelope: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="<name>-<company date YYYY-MM-DD>.csv"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, through `StreamableFile` (the `ResponseInterceptor` already passes it through).

| Route | Guard | Query DTO | Rows (same as) | File name |
| --- | --- | --- | --- | --- |
| `GET /leads/export` | `@RequirePermission(LEADS, 'export')` | `ListLeadsDto` | `GET /leads` | `leads` |
| `GET /accounts/export` | `@RequirePermission(ACCOUNTS, 'export')` | `ListAccountsDto` | `GET /accounts` | `companies` |
| `GET /contacts/export` | `@RequirePermission(CONTACTS, 'export')` | `ListContactsDto` | `GET /contacts` | `contacts` |
| `GET /deals/export` | `@RequirePermission(DEALS, 'export')` | `ListDealsDto` | `GET /deals` (list view) | `deals` |
| `GET /quotations/export` | `@RequirePermission(QUOTATIONS, 'export')` | `ListQuotationsDto` | `GET /quotations` | `quotations` |
| `GET /proformas/export` | `@RequirePermission(PROFORMAS, 'export')` | `ListProformasDto` | `GET /proformas` | `proformas` |
| `GET /billing-cycles/export` | `@RequirePermission(BILLING, 'export')` | `ListBillingCyclesDto` | `GET /billing-cycles` | `billing-periods` |
| `GET /payments/export` | `@RequirePermission(BILLING, 'export')` | `ListPaymentsDto` | `GET /payments` | `payments` |
| `GET /tax-invoices/export` | `@RequirePermission(BILLING, 'export')` | `ListTaxInvoicesDto` | `GET /tax-invoices` | `tax-invoices` |
| `GET /clients/export` | `@RequirePermission(ACCOUNTS, 'export')` | `ListClientsDto` | `GET /clients` | `clients` |
| `GET /service-cycles/export` | `@RequirePermission(CLIENT_SERVICES, 'export')` | `ListServiceCyclesDto` | `GET /service-cycles` | `service-work` |
| `GET /follow-ups/export` | `@RequirePermission(TASKS, 'export')` | `ListFollowUpsDto` | `GET /follow-ups` | `follow-ups` |

Every service check the list route makes beyond its guard (for example a second module's View that a list needs) applies to its export too.

**Columns.** Each export is built only from that list's own row type (`LeadListItem`, `AccountSummary`, `ContactSummary`, `DealListItem`, `QuotationListItem`, `ProformaListItem`, `BillingCycleRow`, `PaymentListRow`, `TaxInvoiceListRow`, `ClientListItem`, `ServiceWorkCard`, `FollowUpItem`), plus, for Leads, Companies and Contacts only, the record's own fields shown on its detail page, read in the same scope (see Q6). A linked record the list hides (`account: null`, `accountHidden`, `contactHidden`, `recordHidden`, `proforma.id === null`) exports as an empty cell, never a name. Column headings, in order:

- **Leads:** Name, Company name, Job title, Email, Phone, Source, Status, Assigned to, Tags, Requirement, Next follow-up, Added on. Detail fields: Job title, Requirement.
- **Companies:** Name, Status, Website, Phone, Industry, Size, TRN, Trade license, Address line 1, Address line 2, City, Region, Postal code, Country, Assigned to, Tags, Added on. Detail fields: Phone, TRN, Trade license, address lines, Region, Postal code.
- **Contacts:** First name, Last name, Email, Phone, Job title, Company, Primary contact, Billing contact, Documents contact, Assigned to, Tags, Added on.
- **Deals:** Title, Company, Contact, Stage, Amount, VAT, Total, Currency, Billing, Expected close, Lost reason, Assigned to, Tags, Added on.
- **Quotations:** Number, Version, Status, Deal, Company, Currency, Billing, Total, Valid until, Sent on, Added on.
- **Proformas:** Number, Status, Purpose, Deal, Company, Period start, Period end, Currency, Total, Due on, Paid on, Sent on, Added on.
- **Billing periods:** Client, Deal, Period start, Period end, Due on, Status, Overdue, Currency, Amount, Paid, Outstanding, Proforma, Tax invoice, Deal owner.
- **Payments:** Paid on, Client, Deal, Currency, Amount, Method, Source, Proforma, Deal owner.
- **Tax invoices:** Invoice number, Issue date, Client, Deal, Currency, Subtotal, VAT, Total, Deal owner.
- **Clients:** Name, Status, Billing, Amount, Currency, Start date, Assigned to, Added on.
- **Service work:** Client, Service, Period start, Period end, Due on, Overdue, Status, Reference number, Assigned to, Service status.
- **Follow-ups:** Type, Title, Due, All day, Status, Outcome, Record type, Record, Assigned to, Added by, Closed on, Closed by.

Values: money as a plain decimal string with two places (`1299.50`) and a separate Currency column, never added across currencies; DATE columns as `YYYY-MM-DD`; timestamps in company time as `YYYY-MM-DD HH:mm`; enums in the same plain words the UI shows (for example "Attempted to contact", "Waiting for first payment"), from one label map per module; booleans `Yes` / `No`; tags joined with `; `.

**Cap.** The service counts first. If `total > EXPORT_MAX_ROWS` (10,000) it answers **400** "This list has {n} rows. Narrow the filters to 10,000 or fewer to export." Otherwise it reads the rows in pages of `EXPORT_PAGE_SIZE` (1,000) with the list's own `orderBy` plus `id`, inside one read transaction (`isolationLevel: RepeatableRead`, `timeout: EXPORT_TX_TIMEOUT_MS` 30 s) so all pages see one snapshot, builds the CSV in memory (at most about 5 MB), writes the audit row, then answers.

Errors: 400 (bad filter, too many rows), 403, 500 "The export could not be made. Try again." (log `[<module>:export]` with the error class only).

#### Report table exports

| Route | Guard | Query DTO | `table` values |
| --- | --- | --- | --- |
| `GET /reports/sales/export` | `@RequirePermission(REPORTS, 'export')` | `SalesReportExportDto extends SalesReportDto` + `table` | `leads-by-staff`, `leads-by-source`, `closed-by-staff`, `lost-reasons`, `open-by-stage` |
| `GET /reports/money/export` | `@RequirePermission(REPORTS, 'export')` | `MoneyReportExportDto extends MoneyReportDto` + `table` | `months`, `top-clients`, `top-staff`, `receivables` |
| `GET /reports/service-work/export` | `@RequirePermission(REPORTS, 'export')` | `ServiceWorkReportExportDto extends ServiceWorkReportDto` + `table` | `months`, `by-service`, `by-person` |

- `table`: `@IsIn(<list for that tab>)`, required.
- The export calls the same `ReportsService` method as the page with the same period and narrowing, then maps the one table. The table's own View checks apply exactly as on the page: a table that is `null` for this reader (for example closed deals without `DEALS.view`) answers **403**. The columns and headings are the ones the page table shows, one row per page row, money per currency as on the page. `won: null` (no DEALS view) exports as an empty cell, never 0.
- File name `report-<tab>-<table>-<from>-<to>.csv`. The audit row is the same as for list exports (list name `REPORT_SALES`, `REPORT_MONEY`, `REPORT_SERVICE_WORK`).
- Errors: 400 (bad period, unknown table), 403, 500 as above.

#### Audit row per export

`AuditService.recordExport(user, input)` writes one row with `this.prisma` (a single insert): action `dataexport.downloaded`, entity `DATA_EXPORT`, `entityId` a new random UUID (an export has no record), and `after`:

```ts
{ list: ExportListName; rows: number; filters: string[] /* names of query keys that were set, e.g. ['statuses','ownerIds','search'], never their values */; table?: string }
```

`ExportListName` = `'LEADS' | 'ACCOUNTS' | 'CONTACTS' | 'DEALS' | 'QUOTATIONS' | 'PROFORMAS' | 'BILLING_CYCLES' | 'PAYMENTS' | 'TAX_INVOICES' | 'CLIENTS' | 'SERVICE_WORK' | 'FOLLOW_UPS' | 'REPORT_SALES' | 'REPORT_MONEY' | 'REPORT_SERVICE_WORK'`. Add `'dataexport.downloaded'` to `AuditPayloads`, `ACTION_ENTITY` and `AUDIT_FIELD_ALLOW_LIST` (`['list','rows','filters','table']`). If the audit write fails, no file is sent (500). See Q5.

### Part C: import

> Amended 2026-12-24: C2 (end of this plan) adds `.xlsx` files.

All import routes live in the new `imports/` module.

#### `POST /imports/leads`, `POST /imports/accounts`, `POST /imports/contacts` (check a file; nothing is added)

- Guard: `@RequirePermission(LEADS | ACCOUNTS | CONTACTS, 'import')`. The service also requires the same module's `create` (403 otherwise). Importing adds records, so both rights are needed.
- Multipart, `IMPORT_UPLOAD_OPTIONS` (one `file` part, at most `IMPORT_MAX_BYTES` 5 MB + 1, `fields: 3`, `parts: 4`, `defParamCharset: 'utf8'`).
- DTO `CreateImportDto` (text fields):
  - `defaultSourceId?: string`: `@IsOptional() @IsUUID('4')`. Leads only, **required for leads** (400 "Choose a source for rows without one"); 400 "This field is not used for this import" on companies and contacts.
  - `ownerId?: string`: `@IsOptional() @IsUUID('4')`. "Assign to" for rows without an Assigned to column value. Not the importer → requires `<module>.assign` (403) and an eligible assignee checked with `UsersService.lockAssignee` (400 on the field, the existing message).
  - `duplicates?: 'SKIP' | 'IMPORT' = 'SKIP'`: `@IsOptional() @IsIn(['SKIP','IMPORT'])`. `IMPORT` is allowed for leads only (400 on the field otherwise): companies and contacts have unique keys, so their duplicates are always skipped.
- File checks: 400 "Choose a CSV file" (missing), 413 (over 5 MB, the existing JSON 413 path), 400 "Save the file as CSV UTF-8 and try again" (not valid UTF-8; a leading BOM is allowed), 400 "The file has no header row" / "The file has no rows", 400 "The file has {n} rows. Import at most 5,000 rows at a time." (counted while streaming, stopped at 5,001), 400 "Add a column for {Field}" when a required column is missing (Leads: Name; Companies: Name; Contacts: First name).
- Work: parse (5.11), map headers, check every row (5.12) **without writing records**, store the file, create the `ImportJob` as `PREVIEWED` with `expiresAt = now + IMPORT_PREVIEW_TTL_HOURS` (24 h).
- Response `data`: `ImportJobView` (below), status `PREVIEWED`.

#### `POST /imports/:id/start`

- Guard `@AuthenticatedOnly()`. Service: the job must be the reader's own (`createdById = user.id`), else 404. The reader must still hold `<module>.import` and `create` (403). Status must be `PREVIEWED` and not expired (409 "This check has expired. Upload the file again."; 409 "This import has already started." for anything else). The swap from `PREVIEWED` to `QUEUED` is a conditional `updateMany` on the status, so a double click starts it once.
- No body (an empty DTO class `StartImportDto` for the POST rule).
- Sets `QUEUED`, `startedAt`, clears `errors`; audit `importjob.started`.
- Response `data`: `ImportJobView`. Errors: 404, 403, 409.

#### `POST /imports/:id/cancel`

- Guard `@AuthenticatedOnly()`; own job only (404 otherwise). Allowed from `PREVIEWED`, `QUEUED`, `RUNNING` (409 "This import has already finished."). A running job stops after its current batch; rows already added stay. Status `CANCELLED`, `finishedAt`, the file is removed (5.13). Audit `importjob.cancelled`. Empty DTO `CancelImportDto`.
- Response `data`: `ImportJobView`.

#### `GET /imports/:id`

- Guard `@AuthenticatedOnly()`. Visible when `createdById = user.id`, or the reader has `IMPORTS.view` and the creator is in `ownerScope(user, IMPORTS, 'createdById')`. Otherwise 404.
- Response `data`: `ImportJobView`.

#### `GET /imports`

- Guard `@AuthenticatedOnly()`. Rows: the reader's own jobs, plus (with `IMPORTS.view`) jobs whose creator is in IMPORTS scope.
- DTO `ListImportsDto`: `page = 1` (`@IsInt @Min(1)`), `limit = 25` (`@IsInt @Min(1) @Max(100)`), `entities?: ImportEntity[]` (`toList`, `@ArrayMaxSize(MAX_LIST_FILTER_ITEMS)`, `@IsIn` each), `statuses?: ImportStatus[]` (same), `createdByIds?: string[]` (`toList`, `@IsUUID('4', { each: true })`, only narrows). Sort: newest first, then id.
- Response `data`: `{ items: ImportJobListItem[], total, page, limit }`.

#### `GET /imports/leads/template`, `/imports/accounts/template`, `/imports/contacts/template`

- Guard `@RequirePermission(<module>, 'import')`. Answers a CSV file with only the header row (the import's column headings, 5.11) and a BOM. File name `<entity>-import-template.csv`. No audit row (no data).

#### Types

```ts
type ImportRowError = { row: number /* 1-based data row; the header is row 0 */; column: string | null /* heading as in the file */; kind: 'ERROR' | 'DUPLICATE'; message: string /* never a cell value */ };

type ImportJobListItem = {
  id: string; entity: ImportEntity; status: ImportStatus; fileName: string;
  createdBy: { id: string; name: string; active: boolean };
  createdAt: string; startedAt: string | null; finishedAt: string | null;
  totalRows: number; insertedCount: number; skippedCount: number; failedCount: number;
};

type ImportJobView = ImportJobListItem & {
  readyRows: number; duplicateRows: number; errorRows: number; processedRows: number;
  columns: { header: string; field: string | null; label: string | null /* "Email"; null = ignored */ }[];
  options: { defaultSource: { id: string; name: string } | null; owner: { id: string; name: string } | null; duplicates: 'SKIP' | 'IMPORT' };
  errors: ImportRowError[]; errorsTruncated: boolean;
  failure: ImportFailure | null; expiresAt: string;
  actions: { start: boolean; cancel: boolean };
};
```

Audit actions (add to `AuditPayloads`, `ACTION_ENTITY` with `AuditEntity.IMPORT_JOB`, and `AUDIT_FIELD_ALLOW_LIST`):

- `importjob.started`: `after { entity, totalRows, readyRows, duplicates }`
- `importjob.finished`: `after { status, insertedCount, skippedCount, failedCount, failure }` (written for COMPLETED and FAILED)
- `importjob.cancelled`: `after { processedRows, insertedCount }`

No file name and no cell value in any of them.

### Part D: audit log

#### `GET /audit-log`

- Guard `@RequirePermission(AUDIT_LOG, 'view')`. Always the whole company (scope does not apply; 5.15).
- DTO `ListAuditLogDto`:
  - `page = 1` (`@Type(() => Number) @IsInt @Min(1)`), `limit = 50` (`@IsInt @Min(1) @Max(AUDIT_LOG_MAX_LIMIT)` 100).
  - `from?: string`, `to?: string`: `@Matches(DATE_PATTERN)`, company dates, inclusive. Default: the last 30 days up to company today. Both set: `from <= to` and at most `AUDIT_LOG_RANGE_MAX_DAYS` (366) apart (400 on the field otherwise).
  - `actorIds?: string[]`: `toList`, `@ArrayMaxSize(50)`, `@IsUUID('4', { each: true })`. The literal value `system` is also accepted and means "no actor" (rows written by a job or by a signed-out password reset).
  - `entities?: AuditEntity[]`: `toList`, `@ArrayMaxSize(50)`, `@IsIn(Object.values(AuditEntity), { each: true })`.
  - `kinds?: AuditKind[]`: `toList`, `@IsIn(AUDIT_KINDS, { each: true })`, where `AuditKind = 'CREATED' | 'CHANGED' | 'REMOVED' | 'RESTORED' | 'REASSIGNED' | 'SENT' | 'OPENED' | 'MONEY' | 'EXPORTED' | 'IMPORTED' | 'ACCESS'`. Each kind maps to a fixed list of actions in `audit/audit-kinds.ts` (typed `Record<AuditAction, AuditKind>`, so a new action fails typecheck until it is given a kind).
  - `entityId?: string`: `@IsUUID('4')`. One record's whole trail, including actions its History does not show.
- Order: `createdAt desc, id desc`. Index use: `(companyId, createdAt)` and `(companyId, entity, entityId, createdAt)`, both existing.
- Response `data`: `{ items: AuditLogItem[], total, page, limit, people: Record<string, { name: string; active: boolean }> }`:

```ts
type AuditValue = string | number | boolean | string[] | null | { json: string /* compact JSON, at most 2,000 characters, cut with "…" */ };
type AuditChange = { field: string; from: AuditValue; to: AuditValue };
type AuditLogItem = {
  id: string;
  at: string;                    // ISO timestamp; the client shows it in company time
  actor: { id: string; name: string; active: boolean } | null; // null = System
  action: string;                // "lead.updated"
  kind: AuditKind;
  entity: AuditEntity;
  entityId: string;
  changes: AuditChange[];        // union of before/after keys in stored order; created rows: from = null; deleted rows: to = null
};
```

`people` resolves user ids found in payload fields (`ownerId`, `assigneeId`, `assigneeIds`, `managerId`, `reportingManagerId`, `previousOwnerId`, `newOwnerId`, `fromOwnerId`, `toOwnerId`; the exact key list is the union used in `audit.types.ts`) to staff names. Users are loaded company-wide through `UsersService` (staff names, not customer data). Other ids in payloads (company, contact, deal, quotation, proforma, billing period, service) are returned as plain ids. The client shows them as **Open** links where a page exists and never as names (5.16).

- Errors: 400 bad filter; 403; 500 "The audit log could not be loaded. Try again."

#### `GET /audit-log/people`

- Guard `@RequirePermission(AUDIT_LOG, 'view')`. Every user of the company: `{ id, name, active }[]`, active first, then name. Used by the Person filter (so the viewer does not also need `USERS.view`).

#### Roles

- `RolesService` (create/update) refuses an `AUDIT_LOG` row with any flag other than `view` or a scope other than `COMPANY`: 400 "The audit log can only be viewed, by the whole company" on that row. The DB CHECK is the backstop.
- `permission-matrix.ts` needs no change: Super Admin bypass gives View, and a missing row is denied.

---

## 5. Service rules

### 5.1 Part A: module boundaries

- New module `server/src/search/` (`search.module.ts`, `search.controller.ts`, `search.service.ts`, `search.types.ts`, `search-rank.ts`, `dto/search-query.dto.ts`). `SearchService` has **no `PrismaService`**, writes nothing, emits nothing and writes no audit row. It imports `LeadsModule`, `AccountsModule`, `ContactsModule`, `DealsModule`, `QuotationsModule`, `ProformasModule` and calls one exported method per module (architecture: "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables").
- Each owning module adds `searchCandidates(user: AuthUser, q: string, take: number): Promise<SearchCandidate[] | null>`. It returns `null` when the reader lacks that module's View, so the group is left out. It uses the module's own scope where-builder (`scopeWhere` / `quotationScope` / `proformaScope`), `archivedAt: null` where the model has it, and the module's own search clauses, so a hit can never be a record the list would not show:
  - Leads: `searchClauses` (every word in name, company name or email; phone-like text in `normalizedPhone` / `phone`).
  - Companies: the list's clauses (name, `normalizedDomain`; digits also `trn startsWith`).
  - Contacts: `searchClauses` (first name, last name, email, visible company name; phone-like text in `normalizedPhone`).
  - Deals: `searchClauses` (title; company name only through `visibleAccountWhere`).
  - Quotations and proformas: `number` only (`contains`, insensitive). The list also matches deal title and company name, but those belong to the deals and companies groups. This avoids matching a company name the reader cannot see.
- Two reads per module, run together: (1) prefix matches on the main text (`name` / `title` / `number` `startsWith q`, insensitive, take `take`), (2) the module's search clauses ordered by `updatedAt desc, id asc`, take `SEARCH_CANDIDATES` (20). They are merged by id. Each candidate carries `hit: SearchHit`, `matchText: string[]` (the fields searched, lowercased) and `updatedAt`. Hit fields come from data the list row already exposes (for example the contact's company name only when the list would show it).
- All six modules run in one `Promise.all`.

### 5.2 Part A: ranking (pure, `search/search-rank.ts`)

`rankCandidates(q, candidates, take): { items: SearchHit[]; more: boolean }`:

- Score 3: some `matchText` equals `q` (trimmed, lowercased), or the phone digits equal `phoneSearchDigits(q)`.
- Score 2: some `matchText` starts with `q`, or a word inside it does.
- Score 1: anything else returned by the module.
- Order: score desc, `updatedAt` desc, id asc. `more` is true when more than `take` candidates remained.
- Groups keep the fixed order of 4.A; groups are not reordered by score.

### 5.3 Part A: Postgres approach

`ILIKE` through Prisma, no raw SQL and no migration. Expected cost: 12 short queries per search. The client sends at most one search per 250 ms of typing and only from 2 characters. Logs: `[search:search] actor=<id> groups=<n> hits=<n> ms=<n>`, never `q`.

### 5.4 Part B: export rules

> Revised 2026-12-24 by B2.3 to B2.7.

- Each owning module adds `exportCsv(user, query): Promise<CsvFile>` (`{ fileName: string; content: Buffer; rows: number }`) beside `list`. Where `list` builds its where-clause inline (leads, accounts, contacts, quotations, proformas, clients, follow-ups, payments, tax invoices, service cycles), the backend agent first extracts it into a private `listWhere(user, query)` used by **both** `list` and `exportCsv`, with no change in behaviour. The scope fragment, archived rule, filters, search and sort are therefore one code path (architecture: "Every service method that touches owned records takes the current user and applies company + permission scope"; code-standards: filters "always ANDed with the scope filter").
- Rows are mapped by the same `toListItem` / row mapper the list uses, then by a pure `<entity>-csv.ts` column map in the owning module. The export cannot show what the list hides: hidden companies, contacts and proformas stay empty cells (4.B Columns).
- Shared pure helpers in `server/src/common/csv/`:
  - `csv-writer.ts`: `toCsv(headers, rows): Buffer`. UTF-8 with BOM, CRLF line ends, RFC 4180 quoting (quote a cell containing `"`, `,`, `;`, CR or LF; double inner quotes). **Formula guard:** a cell starting with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`, unless the whole cell matches `^[+-]?\d[\d\s().-]*$` (a plain number or phone, which cannot run as a formula, so phones stay `+971…` and negative amounts stay `-100.00`).
  - `csv-reader.ts` (Part C, 5.11).
- One export at a time per request; the transaction is read-only. Money uses `Decimal.toFixed(2)`, never floats. Totals are never computed for the CSV: only stored or list-computed values are written.
- Logs: `[<module>:export] actor=<id> rows=<n>`, never filter values or cell text.

### 5.5 Part B: report exports

> Revised 2026-12-24 by B2.2.

`ReportsService` gains `exportTable(user, tab, query, table)`. It calls the same composed report method as the page (so `{ alsoScope: REPORTS, ownerIds }` narrowing is identical, plan 26 B.5.2), picks the one table, and maps it with a pure `reports/report-csv.ts`. It still has no `PrismaService`. The audit row is written through `AuditService.recordExport`.

### 5.6 Part C: module boundaries and registry

- New module `server/src/imports/` (`imports.module.ts`, `imports.controller.ts`, `imports.service.ts`, `import-runner.service.ts`, `import-registry.ts`, `imports.types.ts`, `dto/`). It owns only `ImportJob`.
- Import targets are plug-ins, like reminder resolvers (architecture extensibility rule 2 pattern). An `ImportTarget` interface lives in `imports/import-target.ts`:

```ts
interface ImportTarget {
  entity: ImportEntity;
  module: PermissionModule;                  // LEADS | ACCOUNTS | CONTACTS
  columns: ImportColumn[];                   // field, heading, aliases, required
  /** Pure: one raw row → a create DTO instance or field errors. Runs class-validator on the module's own Create DTO. */
  parseRow(raw: Record<string, string>, ctx: ImportContext): Promise<ParsedRow>;
  /** Duplicate check against stored records (company-wide; returns only a reason code, never a name or id). */
  findDuplicates(tx: Prisma.TransactionClient, user: AuthUser, rows: ParsedRow[]): Promise<Map<number, DuplicateReason>>;
  /** Adds one row through the module's own create path, inside the batch transaction. */
  insert(tx: Prisma.TransactionClient, user: AuthUser, row: ParsedRow, ownerId: string, importJobId: string): Promise<void>;
}
```

  `LeadsModule`, `AccountsModule` and `ContactsModule` each implement one target (`leads/lead-import.target.ts`, and so on) and register it with `ImportRegistry` in `onModuleInit`. The imports module never reads `Lead`, `Account` or `Contact`.
- `insert` reuses `LeadsService.createWithin`, `AccountsService.createWithin` and `ContactsService.createWithin`. `ContactsService.createWithin` gains an `ownerId` parameter (as accounts already have); the default stays `user.id`. Each records its normal `*.created` audit row with `after` extended by `importJobId`. Normalization, phone validation, tags (new tag names only with `LEADS.configure`, as today), and `UsersService.lockAssignee` for another owner all stay in the owning module.
- Leads are always created as **New** (as `createWithin` does today), so no follow-up plan starts (`FollowUpPlanService` runs only on status changes). Companies are always **Prospect**.

### 5.7 Part C: columns and matching

Headings are matched case-insensitively after trimming and collapsing spaces, with aliases. Unknown headings are ignored and listed as ignored in the check. A heading matched twice → 400 "The column {Field} appears twice".

- **Leads:** Name* (aliases: Full name, Lead name), Email, Phone (Mobile, Phone number), Company name (Company), Job title (Title), Requirement (Notes, Requirement details), Source (Lead source; matched by name to an active source, ignoring case; empty → the chosen default source; unknown → row error "This source does not exist or is switched off"), Assigned to (Owner; a user's email, matched to an active user; empty → `ownerId` option or the importer), Tags (split on `;` or `,`). Status, Next follow-up and Added on are ignored (columns from a Leads export can be re-imported).
- **Companies:** Name*, Website (Domain), Phone, Industry (label or code, e.g. "Real estate" or `REAL_ESTATE`), Size (label or code), TRN, Trade license, Address line 1, Address line 2, City, Region (Emirate, State), Postal code (PO Box), Country (name or ISO-2 code), Assigned to, Tags.
- **Contacts:** First name*, Last name, Email, Phone, Job title, Company (matched by exact name, ignoring case, or by domain, among companies the importer can see in ACCOUNTS scope; without `ACCOUNTS.view` a non-empty Company fails the row; no match → row error "Company not found. Import companies first or leave Company empty"; two matches → "More than one company has this name"), Assigned to, Tags. The Primary, Billing and Documents contact flags are not imported (they would collide with "one primary per company"); they are set on the contact afterwards.
- A cell's leading `'` before `= + - @` is removed (undoes the export formula guard).

### 5.8 Part C: duplicates

- **Leads:** a row is a duplicate when its normalized email or normalized phone matches a lead in the company (any owner, archived included, as the create form's duplicate warning checks), or an earlier row in the same file. With `duplicates = 'SKIP'` the row is skipped and counted as `DUPLICATE`; with `IMPORT` it is added.
- **Companies:** duplicate when the normalized domain matches an existing company (unique per company), or the normalized company name and TRN match (the create form's warning reasons NAME / DOMAIN / TRN, using the same `normalize/` helpers), or an earlier row. Always skipped.
- **Contacts:** duplicate when the normalized email matches (unique per company), or an earlier row. Always skipped. A phone-only match is not a duplicate (it is a warning on the form, not a key).
- Messages say only what matched and never name or link the existing record: "A lead with this email already exists", "Same phone as row 12". This keeps hidden records hidden.

### 5.9 Part C: the check (dry run)

`ImportsService.preview(user, entity, dto, file)`:

1. Permission: `<module>.import` (guard) + `<module>.create` (service); `assign` if `ownerId` is someone else; lock nothing yet.
2. Parse the whole file (5.11); map headings (5.7).
3. For every row: `parseRow` (DTO validation, source and owner lookup, company lookup), then `findDuplicates` (read-only, outside a write transaction).
4. Write a `FileCleanup` row for `imports/{companyId}/{jobId}.csv` with `runAfter = now + 25 h`, save the content through `StorageProvider.save`, then in **one transaction** create the `ImportJob` (`PREVIEWED`, counts, the first `IMPORT_ERRORS_MAX` (200) errors, `errorsTruncated`) and delete that `FileCleanup` row (architecture: "Stored content is only written or removed with a `FileCleanup` row to settle it"). Register `ImportJob.storageKey` with the storage module's stored-content registry so the clean-up job keeps content a job still uses.
5. No record is added and no audit row is written at this step.

### 5.10 Part C: the runner

`ImportRunnerService`: an in-process timer like `ReminderDispatcherService` (first run 20 s after start, then every `IMPORT_POLL_INTERVAL_MS` 5 s; `unref`'d; one run at a time; stopped in `onModuleDestroy`; not started under tests; code-standards: "Every scheduled/BullMQ processor is idempotent and safe to run twice").

Each tick:

1. **Expire:** `PREVIEWED` jobs past `expiresAt` → `EXPIRED`, `finishedAt`, `storageKey = null`, and a `FileCleanup` row (`runAfter = now`) in the same transaction.
2. **Claim:** one job with `status IN ('QUEUED','RUNNING') AND ("leaseUntil" IS NULL OR "leaseUntil" < now())`, `FOR UPDATE SKIP LOCKED`, set `RUNNING`, `leaseUntil = now + IMPORT_LEASE_MS` (2 min), `attempts + 1`. Two servers never take the same job.
3. **Act as the importer:** load the creator with `UsersService.recipientFor` (the same access as a sign-in). Inactive → `FAILED`/`IMPORTER_INACTIVE`. Missing `<module>.import` or `create` → `FAILED`/`PERMISSION_LOST`. These checks run again before every batch.
4. Open the file. If it is missing → `FAILED`/`FILE_MISSING`. Parse once for this claim.
5. **Batches:** from row `processedRows`, take the next `IMPORT_BATCH_SIZE` (200) rows. In one transaction:
   - `pg_advisory_xact_lock(hashtext(companyId || ':import:' || entity))`, so two imports of the same entity never add the same new record at once.
   - Re-read the job row `FOR UPDATE`. If it is no longer `RUNNING` (cancelled) or `processedRows` changed, stop without writing.
   - Re-run `parseRow` and `findDuplicates` (data may have changed since the check), and re-check the owner and source.
   - `insert` each good row. A per-row validation failure is recorded as an error, not thrown.
   - Update the job: `processedRows += batch length`, the three counts, append errors up to the cap, `leaseUntil` renewed.

   Because the cursor moves in the same transaction as the inserts, a crash either commits both or neither, so no row is ever added twice.
6. If the batch transaction throws (for example a unique-index race), run that batch again one row per transaction, so one bad row fails alone ("This row could not be added"). Anything else unexpected: log `[imports:run] job=<id> batch=<n> error=<class>`, keep the lease. After `IMPORT_MAX_ATTEMPTS` (3) claims → `FAILED`/`UNEXPECTED`.
7. **Finish:** `COMPLETED`, `finishedAt`, `storageKey = null`, a `FileCleanup` row and audit `importjob.finished`, all in one transaction. FAILED does the same with its `failure`. Rows already added always stay.

Logs carry job ids, counts and reasons only (code-standards: "Job logs carry counts, ids and reasons only").

### 5.11 Part C: CSV reading (`common/csv/csv-reader.ts`)

> Amended 2026-12-24: `.xlsx` files are read by `xlsx-reader.ts` (C2.3).

- `csv-parse` as a stream: `bom: true`, `columns: false` (headings handled by 5.7), `relax_quotes: false`, `skip_empty_lines: true`, `trim: true`, `max_record_size` 64 KB, `to_line` set so that row 5,002 stops parsing.
- Delimiter: the first of `,`, `;`, tab that appears in the header line outside quotes (Excel in some regions saves with `;`).
- Encoding: decode with `new TextDecoder('utf-8', { fatal: true })`; failure → the 400 above.
- A row with more cells than headings → row error "This row has more cells than the header"; fewer → missing cells are empty.
- Each cell is capped by the target DTO's own `MaxLength`; no other limits.

### 5.12 Part C: transactions, invariants and audit

- Quoted invariants that apply: "A record has exactly one owner"; "Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison; uniqueness on normalized values is enforced per company where the model declares it"; "Use `$transaction` for multi-write flows (… import batches)"; "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request"; "Stored content is only written or removed with a `FileCleanup` row to settle it".
- Audit: each added record writes its normal `lead.created` / `account.created` / `contact.created` row (actor = importer) with `importJobId`. The job writes `importjob.started`, `importjob.finished` and `importjob.cancelled`. The preview writes none.
- No domain events.

### 5.13 Part C: file retention and access

- The stored CSV is kept only while the job can still run (`PREVIEWED`, `QUEUED`, `RUNNING`). It is removed on COMPLETED, FAILED, CANCELLED or EXPIRED. The job row keeps counts and value-free errors only (see Q13).
- The file is never downloadable through the API (architecture storage table: "Authenticated, Admin only"; nobody needs it back).

### 5.14 Part C: who sees which job

- Own jobs: always (start and cancel only your own).
- Others' jobs: `IMPORTS.view` with the creator in `ownerScope(user, IMPORTS, 'createdById')` (see Q11). Seeded: Admin at Company scope.

### 5.15 Part D: audit viewer rules

- `AuditService.list(user, query)` and `AuditService.people(user)`. Reads only `AuditLog` (its own table) and staff names through the exported `UsersService` method. Filters are ANDed; `companyId = user.companyId` always.
- `AUDIT_LOG` has no scope: a reader sees the whole company or nothing. Per-scope filtering of a cross-module log cannot be done safely. A row about a record outside the reader's scope in that module would still show its stored values, so the right is all-or-nothing and Company only (Q3).
- What is shown is exactly what the row holds after the write-time allow list and `FORBIDDEN_KEY` filter (passwords, hashes, tokens and links were never stored). No new data is joined in. Record names are not resolved (5.16). Viewing the log writes no audit row and is not logged beyond `[audit:list] actor=<id> rows=<n>`.
- "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths": the viewer adds read paths only.
- No export of the audit log.

### 5.16 Part D: links instead of names

The client turns `entity` + `entityId` into an **Open** link where a detail page exists: LEAD `/leads/:id`, ACCOUNT `/companies/:id`, CONTACT `/contacts/:id`, DEAL `/deals/:id`, QUOTATION `/quotations/:id`, PROFORMA `/proformas/:id`. The page itself applies the reader's scope and answers "not found" when hidden. Other entities show the type only. Payload ids for those same six kinds (for example `accountId`, `dealId`) get the same link. Resolving names would need every module's `viewWhere` per reader (plan 26 noted the same for an activity feed) and is out of scope.

### 5.17 Constants (`server/src/common/constants.ts`, mirrored in `client/src/lib/constants.ts` where the UI needs them)

`SEARCH_MIN_LENGTH = 2`, `SEARCH_MAX_LENGTH = 120`, `SEARCH_GROUP_MAX_LIMIT = 10`, `SEARCH_CANDIDATES = 20`, `EXPORT_MAX_ROWS = 10_000`, `EXPORT_PAGE_SIZE = 1_000`, `EXPORT_TX_TIMEOUT_MS = 30_000`, `IMPORT_MAX_ROWS = 5_000`, `IMPORT_MAX_BYTES = 5 * 1024 * 1024`, `IMPORT_BATCH_SIZE = 200`, `IMPORT_ERRORS_MAX = 200`, `IMPORT_PREVIEW_TTL_HOURS = 24`, `IMPORT_POLL_INTERVAL_MS = 5_000`, `IMPORT_LEASE_MS = 120_000`, `IMPORT_MAX_ATTEMPTS = 3`, `AUDIT_LOG_MAX_LIMIT = 100`, `AUDIT_LOG_RANGE_MAX_DAYS = 366`, `AUDIT_LOG_DEFAULT_DAYS = 30`.

---

## 6. Frontend contract

All paths under `client/src/` (CLAUDE.md). Hugeicons only. shadcn primitives only; `components/ui/*` untouched. Controls 40 px, phone targets 44 px (`max-md:h-11` / `max-md:size-11`). Solid blue primary buttons, dense full-width lists, few borders, plain words. Types mirrored in `types/index.ts`.

### 6.1 Part A: global search

- **RTK** `store/api/searchApi.ts`: `search: builder.query<SearchResult, { q: string; limit?: number }>` → `GET /search`. `providesTags: ['Lead', 'Account', 'Contact', 'Deal', 'Quotation', 'Proforma']` (type-level, so any edit of those records refetches an open search), `keepUnusedDataFor: 30`.
- **Components** (`components/search/`):
  - `GlobalSearchButton`: in `AppHeader` between the title block and `NotificationBell`. From `md` up it is an outline button that looks like a field (`w-56 lg:w-72 h-10 justify-start text-muted-foreground`, `Search01Icon`, "Search", and a `Kbd`-style hint "Ctrl K" / "⌘ K" in `text-xs`). Below `md` it is a 44 px ghost icon button with `aria-label="Search"`. Registers Ctrl/Cmd + K (`keydown` on `window`, ignored while another dialog is open).
  - `GlobalSearchDialog`: shadcn `Dialog` holding the shadcn `Command` (see Q2): `CommandInput` (placeholder "Search leads, companies, contacts, deals, quotations…"), `CommandList` with one `CommandGroup` per returned group (heading "Leads", "Contacts", "Companies", "Deals", "Quotations", "Proformas"), each `CommandItem` = `SearchResultRow`, then a last item per group "See all in Leads" when `more` (→ `/leads?search=<q>`, and likewise `/contacts`, `/companies`, `/deals`, `/quotations`, `/proformas`). `shouldFilter={false}` (the server filters). On phones the dialog content is full screen (`max-md:h-svh max-md:max-w-none max-md:rounded-none`).
  - `SearchResultRow`: kind icon in a muted `size-8` box (`UserIcon` leads, `ContactBookIcon` contacts, `Building03Icon` companies, `Agreement01Icon` deals, `Invoice03Icon` quotations, `Invoice01Icon` proformas), title `text-sm font-medium truncate`, subtitle and detail `text-xs text-muted-foreground truncate`, and the record's own badge on the right: `LeadStatusBadge`, `AccountStatusBadge`, `StageBadge`, `DocumentStatusBadge`, `ProformaStatusBadge`. Enter or click navigates and closes.
- **States:** under 2 characters: "Type at least 2 characters" (muted); loading: three `Skeleton` rows; no hits in any group: `CommandEmpty` "No matches for “{q}”"; error: inline `Alert` "Search failed. Try again." with a Retry button; no groups at all (no View anywhere): "You have no records to search." Input debounced with `useDebouncedValue(q, 250)`; previous results stay visible while the next query loads.
- **PermissionGate:** not needed; the server returns only allowed groups.
- Registry: `AppHeader` entry updated; new `GlobalSearchButton`, `GlobalSearchDialog`, `SearchResultRow` entries; `Command` (shadcn) entry.
- shadcn to install: `npx shadcn@latest add command` (and `kbd` if the CLI offers it for the hint) after Q2 is answered.

### 6.2 Part B: export

> Replaced 2026-12-24 by B2.8.

- **RTK:** each list's existing slice gains one endpoint (1:1 with the server module): `exportLeads` (leadsApi), `exportAccounts` (accountsApi), `exportContacts`, `exportDeals`, `exportQuotations`, `exportProformas`, `exportBillingCycles` / `exportPayments` / `exportTaxInvoices` (billingApi), `exportClients` (clientsApi), `exportServiceWork` (clientServicesApi), `exportFollowUps` (followUpsApi), and `exportReportTable` (reportsApi). Each is `builder.mutation<string, <the list's params type>>` with `method: 'GET'`, `responseHandler: fileResponseHandler`, `cache: 'no-store'` (the `openTaxInvoiceFile` pattern), and `invalidatesTags: ['AuditLog']` (it writes an audit row). New tag type `AuditLog` in `lib/constants.ts` `TAG_TYPES`.
- **Hook** `hooks/useCsvExport.ts`: one export at a time; `dispatch(endpoint.initiate(params, { track: false })).unwrap()` → `downloadObjectUrl(url, "<name>-<company today>.csv")`; error → `toast.error(apiError.message)` (the "Narrow the filters" message comes from the server). Returns `{ exporting, run }`.
- **Component** `components/common/ExportButton.tsx`: outline `size="sm"` button, `Download04Icon`, label "Export" (icon-only below `sm`, `aria-label="Export to CSV"`, `max-md:size-11`), spinner while exporting, `disabled` while the list has 0 rows. Placed in each list's `ListToolbar` children after Columns, wrapped in `PermissionGate module=<module> action="export"`. Lists: `/leads`, `/companies`, `/contacts`, `/deals` (list view only; hidden on the board), `/quotations`, `/proformas`, `/billing`, `/billing/payments`, `/billing/tax-invoices`, `/clients`, `/services` (list view only), `/follow-ups`. It passes the same params object the list query uses (from `useUrlQuery` / `list-params`).
- **Reports:** each report table card header gets a ghost `icon-sm` button `Download04Icon` with `aria-label="Download <table title> as CSV"` (44 px on phones), inside `PermissionGate module="REPORTS" action="export"`, shown only when that table is not null. Component `ReportTableDownload`.
- **States:** the button shows a spinner; success is the browser download (no toast); failure toast. No skeleton needed.
- Registry: `ExportButton`, `useCsvExport`, `ReportTableDownload`.

### 6.3 Part C: import

> Amended 2026-12-24 by C2.4.

- **RTK** `store/api/importsApi.ts`:
  - `checkImport: mutation<ImportJobView, { entity: 'leads' | 'accounts' | 'contacts'; file: File; defaultSourceId?: string; ownerId?: string; duplicates?: 'SKIP' | 'IMPORT' }>`: `POST /imports/<entity>` as `FormData`; `invalidatesTags: [{ type: 'ImportJob', id: 'LIST' }]`.
  - `startImport: mutation<ImportJobView, string>`: `POST /imports/:id/start`; invalidates `{ type: 'ImportJob', id }`, `{ type: 'ImportJob', id: 'LIST' }`, `'AuditLog'`.
  - `cancelImport: mutation<ImportJobView, string>`: `POST /imports/:id/cancel`; invalidates the same plus the entity tag (`Lead` / `Account` / `Contact`), because rows may have been added.
  - `getImport: query<ImportJobView, string>`: `providesTags: (r, e, id) => [{ type: 'ImportJob', id }]`; polled every 2 s while status is `QUEUED` or `RUNNING` (through `usePollWhileVisible`). When it turns terminal, the component dispatches `baseApi.util.invalidateTags([<entity tag>, 'Dashboard', 'Tag'])` once so the list shows the new rows.
  - `listImports: query<Paginated<ImportJobListItem>, ListImportsParams>`: `providesTags: [{ type: 'ImportJob', id: 'LIST' }]`.
  - `downloadImportTemplate: mutation<string, 'leads' | 'accounts' | 'contacts'>`: file pattern, no invalidation.
- **Entry points:** on `/leads`, `/companies` and `/contacts`, an outline `size="sm"` "Import" button (`FileImportIcon`; icon-only on phones, `aria-label="Import from CSV"`) placed in the toolbar `actions` before the primary New button, inside `PermissionGate` for `<module>.import` and `<module>.create` (both).
- **`ImportDialog`** (`components/imports/`, a `Dialog` sized like other wide dialogs; full screen on phones), three steps shown with `StepPath` ("Choose file → Check → Import"):
  1. **Choose file:** `input type="file" accept=".csv,text/csv"` inside a drop area (same look as `RecordFileDrop`), file name and size shown, client check for size (5 MB) and extension. A "Download template" link button. Options: **Source for rows without one** (leads only, required; `OptionSelect` from lead sources), **Assign rows without an owner to** (`OwnerSelect`, shown only with `<module>.assign`; default "Me"), **Duplicates** (leads only; `ChoiceButtons` "Skip them" / "Add them anyway"). Primary "Check file".
  2. **Check:** four figures in one quiet row (Rows, Ready, Duplicates, Problems), the column mapping as a compact two-column list ("Email ← E-mail address", ignored columns in muted text "Not used"), then the problems table (`Table`, dense: Row, Column, Problem; duplicates use a secondary `Badge` "Duplicate") with "Showing the first 200" when truncated. Buttons: "Choose another file" (outline) and primary "Import {ready} rows" (or "Import {ready + duplicates} rows" when adding duplicates); disabled when nothing is ready. A note "Leads are added as New." / "Companies are added as Prospects."
  3. **Import:** shadcn `Progress` with "{processed} of {total} rows", then the result: Added, Skipped, Failed, the problems table, and failure words (`IMPORTER_INACTIVE` "Your account was switched off, so the import stopped." / `PERMISSION_LOST` "You no longer have the right to import, so the import stopped." / `FILE_MISSING` "The file was lost, so the import stopped." / `UNEXPECTED` "Something went wrong, so the import stopped."), always followed by "Rows already added stay." Buttons: "Close" and, while running, outline "Stop import" (AlertDialog: "Stop this import? Rows already added stay."). Closing the dialog while it runs shows a toast "The import goes on. Follow it under Settings → Imports." with an **Open** action.
- **`/settings/imports`** (new `SETTINGS_ITEMS` entry "Imports", `FileImportIcon`, `requires: { module: 'IMPORTS', action: 'view' }`; `PAGE_META` "Imports"): `ImportJobTable`, a dense list (When, What (Leads / Companies / Contacts), File, By, Status `ImportStatusBadge`, Added, Skipped, Failed) with filters What and Status (`MultiFilterSelect`, URL state) and `ListPagination`. A row opens `ImportJobSheet` (right `Sheet`) with the same content as dialog step 3, plus Stop for own running jobs. Readers without `IMPORTS.view` follow their own imports in the dialog and through the toast link. The page answers `AccessDenied` for them.
- `ImportStatusBadge`: Badge variants with text and icon (Checked = outline, Waiting / Running = secondary with a spinner icon for Running, Done = default, Stopped / Expired = outline muted, Failed = destructive). No new tokens.
- **States:** check request loading (button spinner, "Checking {n} rows…"); server 400 shown inline under the file area with `role="alert"`; list empty "No imports yet."; list loading `Skeleton` rows; list error `Alert` with Retry.
- shadcn: all installed (`dialog`, `progress`, `table`, `sheet`, `alert-dialog`, `badge`).
- Registry: `ImportDialog`, `ImportJobTable`, `ImportJobSheet`, `ImportStatusBadge`, `ImportButton`.

### 6.4 Part D: audit log viewer

- **RTK** `store/api/auditApi.ts` (mirrors `server/src/audit/`):
  - `listAuditLog: query<AuditLogPage, ListAuditLogParams>`: `providesTags: [{ type: 'AuditLog', id: 'LIST' }]`, `refetchOnMountOrArgChange: true` (almost every mutation writes audit rows, and invalidating `AuditLog` everywhere is not worth it; the page has Refresh).
  - `auditLogPeople: query<{ id: string; name: string; active: boolean }[], void>`: `providesTags: ['User']`.
- **Route** `/settings/audit-log` (new `SETTINGS_ITEMS` entry "Audit log", `FileSearchIcon` or `Clock01Icon`, `requires: { module: 'AUDIT_LOG', action: 'view' }`; `PAGE_META` "Audit log"). Without the right: `AccessDenied`.
- **`AuditLogManagement`**: `ListToolbar` (no text search; refresh; Filters), `FilterPanel` with **Dates** (`DateRangeFilter`, default last 30 days), **People** (`MultiFilterSelect` from `auditLogPeople`, plus "System"), **Record type** (`MultiFilterSelect` from `AuditEntity` labels: Lead, Company, Contact, Deal, Quotation, Proforma, Client setup (ENGAGEMENT), Payment, Tax invoice, Client service, Service work, Follow-up, User, Team, Role, Lead source, Tag, Deal stage, Setting, Reminder rule, Service, Package, Quotation template, Brand image, Export, Import), **What happened** (`MultiFilterSelect` of `AuditKind`: Added, Changed, Removed, Restored, Reassigned, Sent, Opened a file, Money, Exported, Imported, Access). All filters in the URL. When `entityId` is set, a removable chip "One record". `ListPagination` at the bottom.
- **`AuditLogTable`** (dense, full width, `ListPageLayout` pattern; `max-md:[&_td]:py-3`): When (company time, `text-sm tabular-nums`), Who (name; "System" muted; "(inactive)" muted suffix), What (plain words from `lib/audit-log.ts`: `"Lead changed"`, `"Payment recorded"`; one label per action, falling back to entity + verb), Record (type, plus an **Open** link button `ghost sm` where 5.16 allows), Changes (`"3 fields"` muted, or empty). The row opens `AuditEntrySheet`.
- **`AuditEntrySheet`** (right `Sheet`): heading = what happened; lines Who / When / Record (with Open) / Record id (copyable, `CopyButton`); a "Show everything about this record" link that sets `entityId` and the record type in the URL; then a dense change table Field / Before / After. Field names are humanized from camelCase through a label map (`ownerId` → "Assigned to"). User ids show names from `people`. The six linkable id kinds show **Open**. Booleans show Yes/No. Arrays are joined with ", ". `{ json }` values show in a `pre` block `text-xs` with `whitespace-pre-wrap break-all` inside a `Collapsible` "Show details". Empty values show "—".
- `lib/audit-log.ts`: `AUDIT_ACTION_LABEL: Record<string, string>` for every action, `AUDIT_ENTITY_LABEL: Record<AuditEntity, string>` (typed, so a new entity fails typecheck), `AUDIT_KIND_LABEL`, `AUDIT_FIELD_LABEL` and `auditRecordHref(entity, id)`.
- **Roles UI:** `PERMISSION_MODULE_META.AUDIT_LOG = { label: "Audit log", description: "Every recorded change across the company. View only, always the whole company", group: "Administration" }`. In `PermissionMatrixTable`, for `AUDIT_LOG` every checkbox except View is disabled and the scope select is fixed to Whole company (a small `MODULE_LIMITS` map in `lib/permission-modules.ts`).
- **States:** loading `Skeleton` rows; empty "Nothing was recorded for these filters."; error `Alert` + Retry; a 400 on dates shows under the date filter.
- shadcn: installed (`sheet`, `table`, `collapsible`, `badge`).
- Registry: `AuditLogManagement`, `AuditLogTable`, `AuditEntrySheet`, `lib/audit-log.ts`, the matrix limit note on `PermissionMatrixTable`.

---

## 7. Tests

Lean policy (developer decision 2026-12-14): unit specs below run in `npm test`. DB, e2e and per-role guard suites go on the combined test pass list in `progress-tracker.md`. The backend agent writes the unit specs unless the orchestrator runs `test-writer`.

### 7.1 Unit specs

- **Part A:** `search/search-rank.spec.ts` (exact > prefix > contains; phone digits exact; tie by `updatedAt` then id; `more`); `search/dto/search-query.dto.spec.ts` (1 char refused, 121 refused, trim, limit bounds); `search/search.service.spec.ts` (a module returning `null` drops the group; fixed group order; `q` never in a log line); `search.controller.spec.ts` (route is `@AuthenticatedOnly()`).
- **Part B:** `common/csv/csv-writer.spec.ts` (BOM, CRLF, quoting of `"` `,` `;` newlines, formula guard on `=SUM(1)`, `@x`, `-cmd`, not on `+971501234567` or `-100.00`, Arabic text round-trips); one `<entity>-csv.spec.ts` per list (headings in order; hidden company/contact/proforma gives an empty cell; money with two places; DATE vs timestamp formatting; enum labels); a controller metadata spec per module asserting each `/export` route carries `@RequirePermission(<module>, 'export')` and is declared before `:id`; the export service refuses `total > 10,000` with the 400 message; `report-csv.spec.ts` (a null table answers 403; `won: null` is an empty cell); `audit.spec.ts` additions (`dataexport.downloaded` payload keeps only `list`, `rows`, `filters`, `table`; filter values are never stored).
- **Part C:** `common/csv/csv-reader.spec.ts` (BOM, `;` and tab detection, invalid UTF-8 refused, 5,001 rows refused, extra cells, quoted newlines); heading matching (aliases, case, duplicate heading 400, unknown ignored); each target's `parseRow` (required fields, the Create DTO limits, source by name, owner by email, contact company lookup outcomes, leading `'` removed); duplicate planning within a file ("Same email as row N"); the runner's pure batch planner (cursor never moves past a failed transaction; a resumed job starts at `processedRows`; a cancelled job writes nothing); error messages never contain the cell value (a property test over random cells); DTO checks for `duplicates = 'IMPORT'` on contacts and `defaultSourceId` on companies.
- **Part D:** `audit/audit-kinds.spec.ts` (every `AuditAction` has a kind; each kind's list is not empty); `list-audit-log.dto.spec.ts` (range over 366 days refused, `from > to` refused, `system` accepted in `actorIds`); `audit-view.spec.ts` (changes from before/after unions; created / deleted rows; user ids collected into `people`; long JSON cut at 2,000 characters); roles service refuses `AUDIT_LOG` with a non-view flag or a non-Company scope; `built-in-roles` spec (Admin has AUDIT_LOG View, others none, all Company scope).

### 7.2 Guard and scope tests (combined test pass, not run per feature)

For each built-in role (Super Admin, Admin, Manager, Sales, Service staff) and a custom role:

- `GET /search`: groups present exactly for modules with View. Sales (Own) finds only own leads, deals, quotations; a Manager (Team) finds their team's; a contact's company name appears only when the company is visible; archived records never appear.
- Every `/export` route: 403 without Export (Sales, Service staff by default); with Export the row set equals the list's for the same query at Own, Team and Company scope (same ids, same order); `ownerIds` outside scope never widens; `archived=true` follows Delete/View exactly as the list.
- Report exports: 403 without `REPORTS.export` (Sales); a table that is null on the page answers 403.
- Imports: 403 without `<module>.import` or without `create`; `ownerId` of another user without `assign` → 403; an assignee outside the importer's scope → 400; another user's job → 404 unless `IMPORTS.view` in scope; start and cancel of another user's job → 404.
- Audit log: 403 for every role without `AUDIT_LOG.view` (Manager, Sales, Service staff by default); Admin sees rows of every module whatever their other scopes.

### 7.3 Invariant tests (combined test pass)

- Export: the CSV row count equals the list `total` for the same query; a cell starting with `=` is guarded; no hidden company name appears for a Sales reader whose deal's company is someone else's.
- Import: a job restarted after a forced crash mid-batch adds no row twice (`processedRows` equals the added plus skipped plus failed counts and the record count); two imports of the same file at once add each new lead once with `SKIP`; the importer deactivated mid-run → FAILED, earlier batches stay; a source switched off between check and start → those rows fail; `ImportJob` CHECKs refuse bad counts; the stored file is gone after finish (a `FileCleanup` row exists, the clean-up job removes it).
- Audit: `AuditLog` triggers still refuse update and delete; the viewer never shows a key matching `FORBIDDEN_KEY` (none is stored).

### 7.4 Manual test (the developer, per part)

> Part B is replaced by B2.10; Part C gains steps 11 to 13 in C2.5.

The build plan has no test line for 27, so these are the manual tests.

**Part A**

1. As Admin, press Ctrl+K (Cmd+K on a Mac). The search dialog opens with the cursor in the box.
2. Type one letter: "Type at least 2 characters". Type a known lead's first name: the lead appears under Leads with its status badge. Enter opens the lead.
3. Search a phone number written as `050 123 4567`: the lead or contact with `+971501234567` appears.
4. Search a quotation number (`Q-2026`…): it appears under Quotations; open it.
5. Search a name that matches more than 5 leads: "See all in Leads" opens `/leads?search=…` with the list filtered.
6. Sign in as a Sales user. Search another salesperson's lead by exact name: nothing under Leads. Search your own: it appears.
7. On a phone width (390 px): the header shows a search icon, the dialog fills the screen, rows are easy to tap.
8. Archive a lead you just found, search again: it is gone.

**Part B**

1. As Admin on `/leads`, filter Status = New and Source = one source. Press Export: a `leads-<date>.csv` downloads. Open it in Excel: the same rows as the list total, Arabic names readable, phones start with `+`, no formula runs.
2. Repeat on Companies, Contacts, Deals (list view), Quotations, Proformas, Billing, Payments, Tax invoices, Clients, Services (list view) and Follow-ups: each file matches its list.
3. As a Manager, export Leads: only your team's leads. As Sales: no Export button anywhere (and `GET /leads/export` answers 403).
4. On Reports → Money, download "Top clients" and "Receivables": the files match the tables for the chosen period.
5. Set filters that give more than 10,000 rows (or lower the constant in dev): the toast says to narrow the filters.
6. (After Part D) the audit log shows "Leads exported, 37 rows" with the filter names and no values.

**Part C**

1. As Admin on `/leads`, press Import, download the template, fill 5 rows (one without a name, one with a bad email, one with the email of an existing lead, two good ones), choose a default source and check. You see Rows 5, Ready 2, Duplicates 1, Problems 2, with row and column for each problem and no values from the file.
2. Choose "Add them anyway", check again: Ready 3.
3. Import: progress runs, the result says Added 3. The Leads list shows them as New, assigned to you (or to the person chosen), with the source.
4. Import a Companies file with 300 rows. Close the dialog while it runs: the toast offers Open. Settings → Imports shows it running, then Done.
5. Import Contacts whose Company names match the companies just imported: they are linked. A contact with an unknown company fails with "Company not found…".
6. Save a CSV from Excel as plain "CSV" (not UTF-8) with Arabic text: the check refuses it with "Save the file as CSV UTF-8".
7. Start an import of 2,000 rows and stop the server mid-way, then start it again: the import continues and the final count has no duplicates.
8. Stop a running import: it shows Stopped, and rows already added stay.
9. Check a file and wait 24 hours (or move `expiresAt` back in dev): it shows Expired and cannot start.
10. As a Manager (no Import right): no Import button.

**Part D**

1. As Super Admin, open Settings → Audit log: the last 30 days of changes, newest first.
2. Edit a lead's phone, refresh: "Lead changed", you, Phone old → new. Open shows the lead.
3. Filter People = a colleague and What happened = Reassigned: only their reassignments.
4. Open an entry and press "Show everything about this record": the list narrows to that record, including file opens.
5. In Settings → Roles, the Audit log row offers only View with Whole company. Give View to the Manager role; sign in as Manager: Settings shows Audit log.
6. As Sales: no Audit log tab, and `GET /audit-log` answers 403.

---

## 8. Work split

Parts run one after another, each with its own build check, manual test, reviewer pass and commit (CLAUDE.md: one feature at a time; here, one part at a time).

| Part | `db-schema` | `backend-api` | `frontend-ui` | `test-writer` |
| --- | --- | --- | --- | --- |
| A | not needed | `search/` module; `searchCandidates` in leads, accounts, contacts, deals, quotations, proformas; constants; unit specs 7.1 A | `searchApi`, `GlobalSearchButton`, `GlobalSearchDialog`, `SearchResultRow`, `AppHeader` change, `command` install (after Q2) | not run (lean); combined pass later |
| B | `20261228090000_add_data_export_audit_entity` | `common/csv/csv-writer.ts`; `listWhere` extraction and `exportCsv` in the twelve modules; `/export` routes; `ReportsService.exportTable` and routes; `AuditService.recordExport`; audit types; unit specs 7.1 B | `exportX` endpoints, `AuditLog` tag, `useCsvExport`, `ExportButton` on twelve lists, `ReportTableDownload` | not run |
| C | enums, `ImportJob`, CHECKs, partial indexes (two migrations) | `imports/` module, `ImportRegistry`, three targets in their modules, `ContactsService.createWithin` owner param, `common/csv/csv-reader.ts`, runner, stored-content registration, audit types, unit specs 7.1 C | `importsApi`, `ImportDialog`, `ImportButton`, `/settings/imports`, `ImportJobTable`, `ImportJobSheet`, `ImportStatusBadge`, navigation entries | not run |
| D | `AUDIT_LOG` enum, permission rows and CHECK (two migrations), seed `built-in-roles.ts` | `AuditService.list` / `people`, `audit-kinds.ts`, `audit/` controller, DTO, roles service limit, unit specs 7.1 D | `auditApi`, `/settings/audit-log`, `AuditLogManagement`, `AuditLogTable`, `AuditEntrySheet`, `lib/audit-log.ts`, matrix limit and module meta | not run |

Parallelism:

- Within a part, `backend-api` and `frontend-ui` run in parallel once sections 3 to 6 of that part are settled (all open questions for that part answered).
- In B, C and D, `db-schema` runs first, and `backend-api` waits for its migration and `prisma generate`; `frontend-ui` can start at the same time as `db-schema`.
- Part A frontend waits for Q2 (the `command` install).
- After each part: `invariant-reviewer` on the diff, then `docs-keeper` (build-plan, progress-tracker, ui-registry; `code-standards.md` dependency list if Q2 adds `cmdk`; `architecture.md` CSV import flow (database-polled runner, not BullMQ) and storage table; `db-schema.md` `ImportJob` and `AUDIT_LOG`).

---

## 9. Open questions

Each has one recommended answer. The orchestrator should add the answers that differ from the docs to the `CLAUDE.md` Known-conflicts table.

1. **Import runs on a database timer, not BullMQ.** Architecture shows CSV imports on a BullMQ queue with Redis. Since feature 17, jobs run on database-polled timers without Redis. *Recommended:* the import runner is a database-polled timer like the reminder dispatcher (5.10); BullMQ stays unused.
2. **Search box component.** A search dialog with keyboard navigation is normally the shadcn `Command` component, which brings the `cmdk` package. `cmdk` is not on the approved list. The alternative is the installed Base UI `Combobox` inside a dialog, which works but is not made for a grouped "jump to" list. *Recommended:* approve `cmdk` through `npx shadcn@latest add command` and add it to the approved list in `code-standards.md`.
3. **Who may open the audit log.** The log holds old and new values from every module, including names, emails and phones, whatever the reader's scope elsewhere. Choices: a new permission module `AUDIT_LOG` (View only, whole company; Admin gets it by default; Super Admin always), Super Admin only, or reuse Settings View. This also answers the feature 01 open question about a permission module for the audit log. *Recommended:* the new `AUDIT_LOG` module, Admin on by default.
4. **Show the stored values in the viewer?** The viewer can show what changed and from what to what (for example the old and new phone), or only which fields changed. This touches the feature 08 open item about a client's erasure request. *Recommended:* show the values to Audit log viewers (that is what the log is for), never export the log, and decide erasure separately before real data goes in.
5. **Record each export in the audit log?** *Recommended:* yes, one row per export with the list, the row count and the names of the filters used, never their values or the search text.
6. **What goes in an export.** Only what the list row shows, or also the record's own fields from its detail page (for example a company's TRN and address, a lead's requirement). Both need the same View right in the same scope. *Recommended:* list fields plus the record's own detail fields for Leads, Companies and Contacts (4.B); other lists export their list row only. Linked records the reader cannot see are always blank.
7. **CSV of report tables in 27.** Plan 26 Q16 left report CSVs to feature 27. Report figures already open their lists, which now export. *Recommended:* include a download icon on each report table (Part B), with `REPORTS.export` and the same checks as the page.
8. **Which records can be imported.** *Recommended:* Leads, Companies and Contacts only (as in the architecture). Deals and anything with money are not imported.
9. **Export selected rows.** *(Replaced 2026-12-24: selected rows can be exported on the four lists with row selection; see B2.)* `ui-rules.md` lists export among bulk actions on selected rows. This plan exports the whole filtered list from the toolbar. *Recommended:* toolbar export of the filtered list only; no "Export selected" (filters already narrow the rows, and it would add an id filter to twelve lists).
10. **Status of imported leads.** *Recommended:* always New, as the create form does. A Status column is ignored, so no follow-up plan starts by itself and no Unqualified reasons are needed. Staff change statuses afterwards.
11. **What the Imports permission module means.** Starting an import needs the record module's Import and Create rights. `IMPORTS` is unused today. *Recommended:* `IMPORTS.view` lets someone see other people's imports in Settings → Imports, within its scope. Everyone always sees their own. Admin has it by default.
12. **Existing clients.** The firm already has clients. Imported companies are always Prospects. A company becomes a client only through onboarding and a recorded first payment (architecture invariant). *Recommended:* keep that. Bringing existing clients in as clients with their engagements is a separate feature to plan if needed.
13. **How long the uploaded file is kept.** *Recommended:* only until the import ends (or 24 hours after an unstarted check). The import record keeps counts and value-free problems for history.
14. **Contacts with a company that is not found.** *Recommended:* the row fails ("Company not found. Import companies first or leave Company empty") rather than importing the contact without a company.
15. **Duplicate leads on import.** Leads may have duplicates today (warning only). *Recommended:* skip duplicates by default, with an "Add them anyway" choice for leads only. Companies and contacts with a matching domain or email are always skipped.


### Answered 2026-12-24

The developer: "all as recommended" for questions 1 to 15 (including approving `cmdk` with the shadcn `command` component), plus one addition:

> "it should have option to export in xlsx as well because some data formating and validation can be only exported in xlsx not in csv. I had this issue in vistahr. so when exporting the export prompt should be robust like filters and multi selection and all before exporting."

Orchestrator decisions on that addition (to be written into Part B by the planner as "B2"):
- Library: `exceljs` on the server (MIT; streaming writer; number and date formats, column widths, frozen header, autofilter, cell data validation lists). The developer's vistahr app used SheetJS community edition, which cannot write styles or data validation, which is the likely cause of the issue they had. Added to `code-standards.md`.
- XLSX is offered beside CSV on every export, the report tables included.
- Export dialog before download: format (CSV / Excel), which rows (all rows matching the list's current filters, or only the selected rows when some are selected: this replaces the Q9 answer "no Export selected"), filters shown and editable in the dialog (pre-filled from the list), columns as a multi-select checklist (all, none, list defaults; order kept), a live row count from the server and the 10,000 cap message before downloading.
- Part C import also accepts `.xlsx` (first sheet) besides CSV, read with `exceljs`.

---

## B2. Export, revised (2026-12-24)

This section carries out the 2026-12-24 answers (Excel beside CSV, an export dialog, selected rows). Where it differs from the earlier text, B2 wins:

| Earlier text | What B2 changes |
| --- | --- |
| 2 Scope, Part B line and Out list | Exports are CSV **or Excel (.xlsx)**; "only the selected rows" is in scope (four lists); "Excel (.xlsx) files" and "Exporting selected rows only" leave the Out list. Exporting the audit log and scheduled or emailed exports stay out. |
| 4 Part B "List exports" | Each list gets **two** routes (`/export` and `/export/count`), an `Export<List>Dto` that extends the list DTO with `format`, `columns`, `ids`, and the file headers per format (B2.1). |
| 4 Part B "Columns" | Replaced by the column registry (B2.3). The heading lists there are now the registry labels; the Q6 detail-field rule and the "hidden link = empty cell" rule are unchanged. |
| 4 Part B "Cap" | Same count-first cap and the same snapshot read; the file is then built by the CSV or XLSX writer (B2.4, B2.5). |
| 4 Part B "Report table exports" | Also take `format` and `columns`, and get a `/export/count` route (B2.2). |
| 4 Part B "Audit row per export" | `after` gains `format`, `columns`, `selection` (B2.6). |
| 5.4 | `exportCsv` becomes `exportCount` + `exportFile`; mappers return typed values, not strings; one registry per list; two writers (B2.3 to B2.5, B2.7). The `listWhere` extraction and "the export cannot show what the list hides" stay. |
| 5.5 | `exportTable` takes `format` and `columns`; `countTable` is added (B2.2). |
| 5.17 | New constants (B2.7). |
| 6.2 | Replaced by B2.8 (count queries, download mutations, `useExportDownload`, `ExportDialog`, selection bar Export). |
| 7.1 Part B, 7.4 Part B, 8 Part B row | Replaced by B2.9, B2.10, B2.11. |
| 9 Q9 | Replaced: exporting selected rows is in (developer decision 2026-12-24). |

Prisma: no change beyond Part B's `DATA_EXPORT` migration.

### B2.1 List export routes

For each of the twelve lists in the 4.B table (same guard, same file name stem, same "declared before `:id`" rule):

| Route | Answers |
| --- | --- |
| `GET /<list>/export/count` | `{ success, data: ExportCount }` (envelope) |
| `GET /<list>/export` | the file |

Both take `Export<List>Dto` (`ExportLeadsDto`, `ExportAccountsDto`, `ExportContactsDto`, `ExportDealsDto`, `ExportQuotationsDto`, `ExportProformasDto`, `ExportBillingCyclesDto`, `ExportPaymentsDto`, `ExportTaxInvoicesDto`, `ExportClientsDto`, `ExportServiceCyclesDto`, `ExportFollowUpsDto`). Each `extends List<…>Dto`, so every list filter, `search`, `archived` and `sort` is validated exactly as on the list (`page` and `limit` are accepted and ignored). Each adds these fields, declared through shared decorator helpers in `server/src/common/export/export-options.ts` (`@nestjs/mapped-types` is not installed and is not needed):

- `format: 'csv' | 'xlsx' = 'csv'`: `@IsOptional() @IsIn(EXPORT_FORMATS)`. Ignored by `/count`.
- `columns?: string[]`: `@IsOptional() @Transform(toList) @IsArray() @ArrayMinSize(1, { message: 'Choose at least one column' }) @ArrayMaxSize(EXPORT_MAX_COLUMNS) @IsIn(<LIST>_EXPORT_KEYS, { each: true, message: 'This column does not exist' })`. `<LIST>_EXPORT_KEYS` comes from that list's registry (B2.3). Omitted → the registry defaults. The server removes repeats, writes the columns **in registry order** (not request order), and adds the currency column of every chosen money column (B2.3). Ignored by `/count`.
- `ids?: string[]`: `@IsOptional() @Transform(toList) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(EXPORT_MAX_IDS, { message: 'Export at most 100 selected rows at a time' }) @IsUUID('4', { each: true })`. Repeats removed. Declared only on the four lists that have row selection (Leads, Companies, Contacts, Deals). The other eight Export DTOs do not declare it, so `forbidNonWhitelisted` refuses it with 400.

**Selected ids.** `ids` only narrows. The service builds `listWhere(user, query)` (company + scope + archived rule + every filter + search, the single 5.4 code path) and ANDs `{ id: { in: ids } }` onto it. A selected id that is outside the reader's scope, in the other archived view, no longer matching the filters, or in another company simply does not appear. The count says how many remain. No 404, and no message names a missing id. `EXPORT_MAX_IDS` is 100 because selection is per page on screen (`useRowSelection`) and list pages hold at most 100 rows. 10,000 UUIDs would not fit in a GET query string.

**`GET /<list>/export/count`** runs the same where-clause (with `ids`) as one `count()`. It writes no audit row and logs only `[<module>:export-count] actor=<id> rows=<n>`. Response:

```ts
type ExportFormat = 'csv' | 'xlsx';
type ExportColumnType = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'enum' | 'phone' | 'email';
type ExportColumnInfo = {
  key: string;
  label: string;
  type: ExportColumnType;
  defaultOn: boolean;
  currencyKey: string | null; // money columns: the column that always comes with it
};
type ExportCount = {
  rows: number;
  max: number;                 // EXPORT_MAX_ROWS
  columns: ExportColumnInfo[]; // registry order
};
```

`rows > max` is a normal 200 answer (the dialog shows the cap message). Only `/export` refuses it.

**`GET /<list>/export`**: the 4.B cap (count first, 400 "This list has {n} rows. Narrow the filters to 10,000 or fewer to export."), then the paged read inside one `RepeatableRead` read transaction. The file is built outside the transaction from the mapped rows (B2.4, B2.5), then the audit row is written (B2.6), then the answer is sent. Headers:

| `format` | `Content-Type` | File name |
| --- | --- | --- |
| `csv` | `text/csv; charset=utf-8` | `<stem>-<company date YYYY-MM-DD>.csv` |
| `xlsx` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `<stem>-<company date YYYY-MM-DD>.xlsx` |

With `ids`, the stem gains `-selected` (`leads-selected-2026-12-24.xlsx`). `Content-Disposition` comes from the existing `contentDisposition(fileName, false)`. Also `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, with a `StreamableFile` over the built `Buffer`.

Errors (both routes): 400 (bad filter, unknown column, no columns, too many ids, `ids` on a list without selection, too many rows on `/export`), 401, 403 (no Export right, or a service check the list makes), 500 "The export could not be made. Try again." (`/export`) or "The rows could not be counted. Try again." (`/count`). Logged as `[<module>:export]` / `[<module>:export-count]` with the error class only.

### B2.2 Report table export routes

| Route | Guard | DTO |
| --- | --- | --- |
| `GET /reports/sales/export`, `GET /reports/sales/export/count` | `@RequirePermission(REPORTS, 'export')` | `SalesReportExportDto` |
| `GET /reports/money/export`, `GET /reports/money/export/count` | same | `MoneyReportExportDto` |
| `GET /reports/service-work/export`, `GET /reports/service-work/export/count` | same | `ServiceWorkReportExportDto` |

- Each DTO is the 4.B one (`extends <Tab>ReportDto` + required `table`) plus `format` and `columns` from B2.1. `columns` is checked against all of that tab's keys. The service then refuses a key that belongs to another table of the tab with 400 "This column does not exist". No `ids`.
- `ReportsService.countTable(user, tab, query, table): Promise<ExportCount>` and `exportTable(user, tab, query, table): Promise<ExportFile>`. Both call the same composed report method as the page, so the `{ alsoScope: REPORTS, ownerIds }` narrowing is identical. Both pick the one table and answer 403 when that table is `null` for the reader (as 4.B). Report tables are small (bounded by people, sources, stages and months), so the cap is not reached in practice, but it still applies.
- Registry `server/src/reports/report-export.columns.ts`: one registry per table, in the B2.3 shape. It has one column per column the page table shows, in the page's order. Keys are named after the row field, all columns are `defaultOn: true`, and types follow the B2.3 rule. Money is per currency, exactly as on the page: each money row carries its currency, and the registry gives every money column a `currencyKey` pointing at a Currency column. `won: null` stays an empty cell.
- File name `report-<tab>-<table>-<from>-<to>.<csv|xlsx>`. Sheet name = the table's page title, cut to 31 characters.

### B2.3 Column registry

Shared types in `server/src/common/export/export-columns.ts`:

```ts
type ExportValue =
  | string | number | boolean | null
  | Prisma.Decimal          // money; never a float
  | { day: string }         // a DATE column, 'YYYY-MM-DD'
  | Date;                   // an instant (datetime)

interface ExportColumn<Row> {
  key: string;
  label: string;                   // heading, plain words, as in the UI
  type: ExportColumnType;
  defaultOn: boolean;
  currencyKey?: string;            // required when type = 'money'
  enumLabels?: readonly string[];  // required when type = 'enum': every label, in UI order
  value: (row: Row, ctx: ExportContext) => ExportValue;
}
type ExportContext = { timeZone: string };
```

There is one registry per list, `server/src/<module>/<entity>-export.columns.ts`, exporting `<ENTITY>_EXPORT_COLUMNS` and `<ENTITY>_EXPORT_KEYS` (the DTO uses the keys). Rules for every registry:

- **Type follows the stored field.** A Prisma `@db.Date` field is `date`. A `Timestamptz` field is `datetime`. `Decimal` money is `money`. A fixed Prisma enum or a yes/no flag is `enum`, with labels from the module's one label map (yes/no is `['Yes', 'No']`). Names of other records, staff, sources, stages, tags and countries, and free text, are `text`. If the table below disagrees with the stored type, the stored type wins and the backend agent notes it.
- **Money brings its currency.** Every `money` column has a `currencyKey` pointing to a `text` Currency column of the same list. Choosing a money column always writes its currency column: the server adds it, and the dialog locks its box (B2.8). Values are never summed or converted.
- **Hidden links stay empty.** Values come only from the list row mapper, plus the Q6 detail fields for Leads, Companies and Contacts read in the same scope. A linked record the list hides is `null` (an empty cell), never a name.
- **Record id.** Every list has `id` (label "Record id", `text`, `defaultOn: false`).
- Detail-only fields (Q6) are marked "detail" below. "off" marks `defaultOn: false`; every other column is on.

| List | Columns (`key`: Label, type) |
| --- | --- |
| Leads | `name`: Name, text; `companyName`: Company name, text; `jobTitle`: Job title, text (detail); `email`: Email, email; `phone`: Phone, phone; `source`: Source, text; `status`: Status, enum (`LeadStatus` labels); `owner`: Assigned to, text; `tags`: Tags, text; `requirement`: Requirement, text (detail, off); `nextFollowUp`: Next follow-up, datetime; `createdAt`: Added on, datetime; `id` (off) |
| Companies | `name`: Name, text; `status`: Status, enum (`AccountStatus`); `website`: Website, text; `phone`: Phone, phone (detail); `industry`: Industry, enum; `size`: Size, enum; `trn`: TRN, text (detail); `tradeLicense`: Trade license, text (detail); `addressLine1`: Address line 1, text (detail, off); `addressLine2`: Address line 2, text (detail, off); `city`: City, text; `region`: Region, text (detail, off); `postalCode`: Postal code, text (detail, off); `country`: Country, text; `owner`: Assigned to, text; `tags`: Tags, text; `createdAt`: Added on, datetime; `id` (off) |
| Contacts | `firstName`: First name, text; `lastName`: Last name, text; `email`: Email, email; `phone`: Phone, phone; `jobTitle`: Job title, text; `company`: Company, text; `isPrimary`: Primary contact, enum Yes/No; `isBilling`: Billing contact, enum Yes/No; `isDocuments`: Documents contact, enum Yes/No; `owner`: Assigned to, text; `tags`: Tags, text; `createdAt`: Added on, datetime; `id` (off) |
| Deals | `title`: Title, text; `company`: Company, text; `contact`: Contact, text; `stage`: Stage, text; `netAmount`: Amount, money; `vatAmount`: VAT, money; `totalAmount`: Total, money; `currency`: Currency, text; `billing`: Billing, enum (`BillingInterval`); `expectedClose`: Expected close, date; `lostReason`: Lost reason, text (off); `owner`: Assigned to, text; `tags`: Tags, text; `createdAt`: Added on, datetime; `id` (off) |
| Quotations | `number`: Number, text; `version`: Version, number; `status`: Status, enum (`QuotationStatus`, "Replaced" for `SUPERSEDED`); `deal`: Deal, text; `company`: Company, text; `currency`: Currency, text; `billing`: Billing, enum; `total`: Total, money; `validUntil`: Valid until, date; `sentAt`: Sent on, datetime; `createdAt`: Added on, datetime; `id` (off) |
| Proformas | `number`: Number, text; `status`: Status, enum (`ProformaState`); `purpose`: Purpose, enum; `deal`: Deal, text; `company`: Company, text; `periodStart`: Period start, date; `periodEnd`: Period end, date; `currency`: Currency, text; `total`: Total, money; `dueOn`: Due on, date; `paidOn`: Paid on, date; `sentAt`: Sent on, datetime; `createdAt`: Added on, datetime; `id` (off) |
| Billing periods | `client`: Client, text; `deal`: Deal, text; `periodStart`: Period start, date; `periodEnd`: Period end, date; `dueDate`: Due on, date; `status`: Status, enum; `overdue`: Overdue, enum Yes/No; `currency`: Currency, text; `amount`: Amount, money; `paid`: Paid, money; `outstanding`: Outstanding, money; `proforma`: Proforma, text; `taxInvoice`: Tax invoice, text; `dealOwner`: Deal owner, text; `id` (off) |
| Payments | `paidOn`: Paid on, date; `client`: Client, text; `deal`: Deal, text; `currency`: Currency, text; `amount`: Amount, money; `method`: Method, enum; `source`: Source, enum; `proforma`: Proforma, text; `dealOwner`: Deal owner, text; `id` (off) |
| Tax invoices | `invoiceNumber`: Invoice number, text; `issueDate`: Issue date, date; `client`: Client, text; `deal`: Deal, text; `currency`: Currency, text; `subtotal`: Subtotal, money; `vat`: VAT, money; `total`: Total, money; `dealOwner`: Deal owner, text; `id` (off) |
| Clients | `name`: Name, text; `status`: Status, enum (client statuses, including "Waiting for first payment"); `billing`: Billing, enum; `amount`: Amount, money; `currency`: Currency, text; `startDate`: Start date, date; `owner`: Assigned to, text; `createdAt`: Added on, datetime; `id` (off) |
| Service work | `client`: Client, text; `service`: Service, text; `periodStart`: Period start, date; `periodEnd`: Period end, date; `dueDate`: Due on, date; `overdue`: Overdue, enum Yes/No; `status`: Status, enum (`ServiceCycleStatus`); `referenceNumber`: Reference number, text; `assignee`: Assigned to, text; `serviceStatus`: Service status, enum (`ClientServiceStatus`); `id` (off) |
| Follow-ups | `type`: Type, enum; `title`: Title, text; `due`: Due, datetime (an all-day follow-up is written as a `date` cell); `allDay`: All day, enum Yes/No; `status`: Status, enum; `outcome`: Outcome, text; `recordType`: Record type, enum; `record`: Record, text; `assignee`: Assigned to, text; `createdBy`: Added by, text (off); `closedAt`: Closed on, datetime (off); `closedBy`: Closed by, text (off); `id` (off) |

Tags are joined with `; ` in both formats.

### B2.4 CSV rules

Unchanged from 4.B and 5.4. `common/csv/csv-writer.ts` keeps the BOM, CRLF, RFC 4180 quoting and formula guard. Money is `Decimal.toFixed(2)` with the Currency column; DATE is `YYYY-MM-DD`; datetime is company time `YYYY-MM-DD HH:mm`; enums use their labels; yes/no is Yes/No. These rules now apply to the chosen columns only. A pure `toCsvCell(column, value, ctx)` turns each `ExportValue` into text. A CSV has no "About" part.

### B2.5 XLSX rules

Writer `server/src/common/export/xlsx-writer.ts`: `toXlsx(input: { sheetName: string; columns: ExportColumn<unknown>[]; rows: ExportValue[][]; about: AboutLine[]; timeZone: string }): Promise<Buffer>`. It is built with `ExcelJS.stream.xlsx.WorkbookWriter` (`useStyles: true`, `useSharedStrings: false`), writing into a `PassThrough` whose chunks are collected into one `Buffer`. The file is complete before any header is sent, so the cap 400, the audit row and a 500 can all still answer as JSON. Each data row is `commit()`ed as it is written. A 10,000-row file stays a few MB.

Sheets, in order:

1. **Data sheet**, named after the list: Leads, Companies, Contacts, Deals, Quotations, Proformas, Billing periods, Payments, Tax invoices, Clients, Service work, Follow-ups (reports: the table title). Names are cut to 31 characters and stripped of `[ ] : * ? / \`.
2. **About** (visible).
3. **Lists** (`state: 'veryHidden'`), present only when some chosen column is an enum.

Data sheet:

- `views: [{ state: 'frozen', ySplit: 1 }]`, so the header row stays frozen.
- Header row: the labels, `font.bold = true`, a light grey fill (`FFF2F2F2`), a thin bottom border. It is committed first.
- `autoFilter` over `A1:<last column><last row>`.
- Column widths (characters): text and email = the longest value or label among the rows + 2, at least 10, at most 50; phone 18; date 12; datetime 17; money 14; number 10; enum = the longest label + 4. They are computed from the mapped rows, which are all in memory before writing.
- Cell values by type:
  - `text`, `email`, `phone` (and the `id` column): string cells, with `numFmt: '@'` on the column, so phones keep `+971…` and ids never turn into numbers. Email is plain text, not a hyperlink.
  - `number`: numeric cell, `numFmt: '0'`.
  - `money`: numeric cell from `Number(decimal.toFixed(2))`, `numFmt: '#,##0.00'`. The decimal is rounded to 2 places first. Excel stores numbers as doubles, which hold 2-place amounts of this size exactly enough. The Currency column is always in the same file (B2.3). The writer never puts two currencies in one column without the currency beside it, and never writes a total row.
  - `date` (`{ day }`): a real Excel date, `new Date(Date.UTC(y, m - 1, d))` (exceljs turns a `Date` into a serial by its UTC fields), `numFmt: 'yyyy-mm-dd'`.
  - `datetime` (`Date`): the instant is first moved to company wall-clock time through a new `companyWallClock(instant, timeZone): Date` in `common/company-time.ts`. It returns a `Date` whose UTC fields equal the company's local date and time, built from the existing `wallClockMs`. It is then written as a date cell with `numFmt: 'yyyy-mm-dd hh:mm'`. The About sheet states the time zone.
  - `enum`: the label as a string cell, plus a data-validation list on `<col>2:<col><last row>`: `{ type: 'list', allowBlank: true, formulae: ['Lists!$<C>$1:$<C>$<n>'], showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Choose from the list', error: 'Pick one of the values in the list.' }`. The labels live in one column of the hidden Lists sheet per enum column. A sheet range is used instead of an inline `"a,b,c"` list, because inline lists break on commas and stop at 255 characters.
  - `null`: an empty cell (no value at all, not `''`).
- **Formula guard:** a `text`, `email` or `phone` string that starts with `=`, `+`, `-`, `@`, tab or CR gets a leading `'`, unless the whole string matches `^[+-]?\d[\d\s().-]*$`. This is the same rule and the same `guardFormula` function as the CSV writer, shared from `common/export/formula-guard.ts`. exceljs never writes such a string as a formula, but the guard keeps the value safe if the sheet is later saved as CSV, and the import removes the `'` (5.7).
- Text longer than 32,767 characters (Excel's cell limit) is cut to 32,766 characters + `…`.

About sheet (two columns, labels bold, widths 20 and 80), one line each:

| Label | Value |
| --- | --- |
| List | "Leads" (reports: "Reports → Money → Top clients") |
| Rows | "37" |
| Which rows | "All rows matching the filters" or "Selected rows only (12 chosen, 12 exported)" |
| Filters | One line per filter that is set, in plain words, as the list's chips read: "Status: New, Contacted", "Assigned to: Sara Khan, Omar Ali", "Added: 1 Dec 2026 – 24 Dec 2026", "Records: Archived". "None" when nothing is set. Reports: "Period: …", "People: …". |
| Search | The search text, or "None" |
| Sorted by | The list's sort in words ("Newest first") |
| Exported at | Company date and time, "24 Dec 2026 14:05" |
| Time zone | The company time zone ("Asia/Dubai"); every time in the file uses it |
| Exported by | The exporter's name only (no email, no id) |

The filter words come from `describe<Entity>Filters(user, query): Promise<string[]>` beside each registry. Ids are turned into names only through the owning modules' exported lookups (staff names through `UsersService`; sources, tags, stages and services through their modules), all limited to the company. An id that resolves to nothing (deleted, or a record the reader cannot see) is written as "1 other". Enum values use the same label maps. This text goes only into the file, never into the audit row or a log.

### B2.6 Audit row

`AuditService.recordExport(user, input)` as in 4.B, with `after`:

```ts
{
  list: ExportListName;
  format: 'CSV' | 'XLSX';
  rows: number;
  columns: string[];          // registry keys written, e.g. ['name','email','status']; never values
  filters: string[];          // names of the query keys that were set; never their values or the search text
  selection: number | null;   // how many ids were sent (null = all matching rows); never the ids
  table?: string;
}
```

`AUDIT_FIELD_ALLOW_LIST['dataexport.downloaded']` = `['list','format','rows','columns','filters','selection','table']`. `ids`, `format` and `columns` are not counted in `filters`. `/count` writes no audit row. If the audit write fails, no file is sent (500).

### B2.7 Module layout and constants

- `server/src/common/export/`:
  - `export-columns.ts`: the types, and `resolveColumns(registry, keys?)`, which applies defaults, removes repeats, keeps registry order and adds currency columns.
  - `export-options.ts`: the DTO decorator helpers and `EXPORT_FORMATS`.
  - `formula-guard.ts`.
  - `xlsx-writer.ts`.
  - `export-file.ts`: `buildExportFile({ format, stem, selected, sheetName, columns, rows, about, timeZone, companyDate }): Promise<ExportFile>`, with `ExportFile = { fileName: string; contentType: string; content: Buffer; rows: number }`.
  - `export-response.ts`: sets the B2.1 headers and returns the `StreamableFile`.

  `common/csv/csv-writer.ts` stays and uses `formula-guard.ts`.
- Each owning module adds `exportCount(user, query): Promise<ExportCount>` and `exportFile(user, query): Promise<ExportFile>`, which replace 5.4's `exportCsv`. Both use `listWhere`.
- Install `exceljs` in `server/` (approved in `code-standards.md`). Nothing new on the client.
- Constants (`common/constants.ts`, mirrored in `client/src/lib/constants.ts`): `EXPORT_FORMATS = ['csv', 'xlsx']`, `EXPORT_MAX_IDS = 100`, `EXPORT_MAX_COLUMNS = 60`, `EXPORT_XLSX_TEXT_MAX = 32_767`. Client only: `EXPORT_COUNT_DEBOUNCE_MS = 300`.

### B2.8 Frontend

All paths are under `client/src/`. This replaces 6.2.

**RTK.** Each list's slice gains two endpoints: `exportLeadsCount` / `exportLeads` (leadsApi), `exportAccountsCount` / `exportAccounts`, `exportContactsCount` / `exportContacts`, `exportDealsCount` / `exportDeals`, `exportQuotationsCount` / `exportQuotations`, `exportProformasCount` / `exportProformas`, `exportBillingCyclesCount` / `exportBillingCycles`, `exportPaymentsCount` / `exportPayments`, `exportTaxInvoicesCount` / `exportTaxInvoices` (billingApi), `exportClientsCount` / `exportClients` (clientsApi), `exportServiceWorkCount` / `exportServiceWork` (clientServicesApi), `exportFollowUpsCount` / `exportFollowUps` (followUpsApi), and `exportReportTableCount` / `exportReportTable` (reportsApi, args `{ tab, table, ...period, format, columns }`).

```ts
type ExportParams<P> = P & {
  format: ExportFormat;
  columns?: string; // comma-joined keys
  ids?: string;     // comma-joined; four lists only
};
```

- `…Count: builder.query<ExportCount, P & { ids?: string }>`: `GET /<list>/export/count`. `providesTags` = the list's own tag type (`'Lead'`, `'Account'`, …; `'Dashboard'` for reports), so an edit refetches an open dialog. `keepUnusedDataFor: 0`. `format` and `columns` are left out of the count args, so ticking columns does not recount.
- `export…: builder.mutation<string, ExportParams<P>>`: `method: 'GET'`, `responseHandler: fileResponseHandler`, `cache: 'no-store'`, `invalidatesTags: ['AuditLog']` (a new `TAG_TYPES` entry, as 6.2).

**Download flow.** `hooks/useExportDownload.ts` replaces `useCsvExport`. It allows one download at a time. `dispatch(endpoint.initiate(params, { track: false })).unwrap()` gives an object URL, then `downloadObjectUrl(url, "<stem>[-selected]-<company today>.<csv|xlsx>")` saves it under the same name the server uses (`lib/download.ts` revokes the URL). On success the dialog closes with no toast. An error stays inside the dialog (below). The hook returns `{ downloading, run }`.

**Per-list config.** `components/<module>/<entity>-export.ts(x)`, typed `ExportListConfig<P, F>`:

```ts
type ExportListConfig<P, F> = {
  title: string;                 // "Export leads"
  stem: string;                  // "leads"
  module: PermissionModule;
  readFilters: (params: URLSearchParams) => F;                     // the list's existing readXFilters
  toApiParams: (filters: F, search: string, sort: string) => P;    // the list's existing XFilterApiParams + search + sort
  FilterFields: ComponentType<{ values: F; setParams: SetParams }>;
  countEndpoint: /* the …Count query endpoint */;
  downloadEndpoint: /* the export… mutation endpoint */;
  selectable: boolean;           // Leads, Companies, Contacts, Deals
};
```

Each list's `<X>FilterPanel` is split so that its fields become `<X>FilterFields` (same props, no `FilterPanel` wrapper). The panel then renders `<FilterPanel><X>FilterFields … /></FilterPanel>`, with no change in behaviour. The dialog renders the same `<X>FilterFields` against a **local** copy: `const [local, setLocal] = useState(() => new URLSearchParams(pageParams))`, with `setParams = (patch) => setLocal((prev) => apply(prev, patch))`. Editing filters in the dialog therefore never changes the list behind it.

**`components/common/ExportDialog.tsx`** (shared, generic over the config):

- Props: `config`, `open`, `onOpenChange`, `pageParams: URLSearchParams` (the list's current URL query, including search and sort), `selectedIds?: string[]`, `initialRows?: 'all' | 'selected'`. For reports there is also `summary?: ReactNode` (read-only period and people lines). In report mode there are no filter fields and no rows choice.
- shadcn `Dialog` with the existing `ScrollDialogContent`, `sm:max-w-2xl`, title "Export {noun}". On phones it is full screen (`max-md:h-svh max-md:max-w-none max-md:rounded-none`), with the footer pinned at the bottom.
- **Format**: `ChoiceButtons` (the existing segmented buttons) "Excel (.xlsx)" / "CSV". Excel comes first and is chosen by default. A muted hint sits under it: Excel "Dates, amounts and lists keep their format." / CSV "Plain text for other systems."
- **Rows** (the four selectable lists, only when `selectedIds.length > 0`): `ChoiceButtons` "All matching rows" / "Selected rows ({n})", defaulting to `initialRows`. With Selected, the Filters section collapses to one muted line, "Only selected rows that still match the list's filters are exported." The dialog then sends `ids` with the list's current filters, not the edited ones.
- **Filters**: `<config.FilterFields>` in a grid (`md:grid-cols-2`), plus a **Search** `Input` pre-filled with the list search. An outline `sm` "Use the list's filters" button resets the local copy. The sort is not editable; it is taken from the list.
- **Columns** (`components/common/ExportColumnChecklist.tsx`): a search `Input` ("Find a column"), ghost `sm` buttons **All**, **None** and **Defaults**, then `Checkbox` + label rows in registry order (`md:grid-cols-2`, one column on phones, rows `max-md:min-h-11`). The first ticks are the `defaultOn` columns. A currency column whose money column is ticked is ticked and disabled, with the muted hint "Needed for amounts". A muted counter reads "{n} of {m} columns". The columns come from the count answer (`ExportCount.columns`), so the client keeps no copy of the registry.
- **Count line** (`role="status"`, `aria-live="polite"`), driven by the count query, with filter changes debounced by `EXPORT_COUNT_DEBOUNCE_MS`:
  - loading: "Counting rows…" with a small spinner (the previous count stays, dimmed, while refetching);
  - `0`: "No rows match these filters.";
  - `1..max`: "{n} rows will be exported." (selected: "{n} of {chosen} selected rows will be exported.");
  - `> max`: destructive text "This list has {n} rows. Narrow the filters to 10,000 or fewer to export.";
  - error: "The rows could not be counted." with a Retry link button.
- **Footer**: outline "Cancel" and a solid blue (default variant) **Download** button with `Download04Icon`. Download is disabled while counting, when the count is 0 or over the cap, or when no column is ticked. While downloading it shows a spinner and "Preparing file…". A server error (including a 400 from a race over the cap) shows as a destructive `Alert` above the footer, not a toast. Buttons are `max-md:h-11`.

**Entry points.**

- `ExportButton` keeps its 6.2 placement and its `PermissionGate module=<module> action="export"`, with label "Export" and `aria-label="Export"`. It now opens `ExportDialog` instead of downloading. It is disabled while the list total is 0.
- `SelectionBar` gains an optional `onExport` (outline `sm` "Export", `Download04Icon`). It is shown on Leads, Companies, Contacts and Deals (list view), inside the same `PermissionGate`, and opens the dialog with `initialRows="selected"` and the ticked ids.
- Row ticking on those four lists: today only rows with `actions.reassign` can be ticked. With the Export right, every row on the page can be ticked (`selectable = canExport ? items : items.filter((r) => r.actions.reassign)`). **Change owner** then acts only on the ticked rows that allow reassigning. It reads "Change owner ({k})" when only `k` of the ticked rows can be reassigned, and is hidden when none can. The reassign rules themselves do not change.
- `ReportTableDownload` (6.2) opens `ExportDialog` in report mode: format, columns and the count, with the period and people narrowing shown read-only through `summary` ("Change them on the report page."). `aria-label="Export <table title>"`.

**States.** While the dialog opens, the columns area shows three `Skeleton` lines until the first count answer. There is no toast on success; the browser download is the feedback.

**shadcn:** all needed primitives are installed (`dialog`, `checkbox`, `input`, `alert`, `skeleton`, `button`). No new primitive.

**Registry** (`ui-registry.md`): `ExportDialog`, `ExportColumnChecklist`, `useExportDownload` (replaces `useCsvExport`), `ExportButton` (opens the dialog), `SelectionBar` (`onExport`), `ReportTableDownload` (opens the dialog), the `<X>FilterFields` split pattern and `ExportListConfig`.

### B2.9 Unit specs (replace 7.1 Part B)

- `common/csv/csv-writer.spec.ts` as in 7.1 B, plus: only the chosen columns are written, in registry order.
- `common/export/formula-guard.spec.ts`: guards `=SUM(1)`, `@x`, `-cmd`, `+cmd` and a leading tab; leaves `+971501234567`, `-100.00` and `050 123 4567` alone.
- `common/export/export-columns.spec.ts` (`resolveColumns`): omitted → defaults; repeats removed; request order ignored; a money column adds its currency column. Run over all twelve registries and the report tables: keys are unique, every money column has a `currencyKey` that exists, every enum has labels.
- `common/export/xlsx-writer.spec.ts` (writes, then reads the buffer back with exceljs): the header is bold and frozen (`views[0].ySplit === 1`); `autoFilter` is set; a phone `+971…` is a string cell with `@` format; an id is a string; a money decimal `1299.5` is the number `1299.5` with `#,##0.00`; a DATE `2026-12-24` reads back as that day; an instant `2026-12-24T20:30:00Z` with `Asia/Dubai` reads back as `2026-12-25 00:30`; an enum column has a list validation pointing at the hidden Lists sheet; the Lists sheet is `veryHidden`; the About sheet lines are present, with the exporter's name and no email; `=cmd` text gets `'`; a 40,000-character text is cut; a sheet name over 31 characters or with `/` is cleaned.
- `common/company-time.spec.ts` addition: `companyWallClock` across a clock change in a zone that has one (`Europe/London`) and in `Asia/Dubai`.
- `common/export/export-options.spec.ts`: `format` other than csv/xlsx refused; empty `columns=` refused; an unknown key refused; 101 ids refused; a non-UUID id refused; `ids` on `ExportQuotationsDto` refused (not whitelisted); list filters still validated through the subclass.
- One `<entity>-export.columns.spec.ts` per list: a hidden company, contact or proforma gives `null`; money returns a `Decimal`; DATE fields return `{ day }`; enum labels match the UI label map; `describe<Entity>Filters` gives plain words and never an id.
- A controller metadata spec per module: `/export` and `/export/count` both carry `@RequirePermission(<module>, 'export')` and are declared before `:id`.
- Service: `exportFile` refuses `total > 10,000` with the 400 message; `ids` are ANDed with `listWhere` (a mocked where shows both); `exportCount` writes no audit row.
- `report-export.spec.ts`: a null table answers 403 on both routes; `won: null` is an empty cell; a column key of another table is refused.
- `audit.spec.ts` additions: `dataexport.downloaded` keeps only the seven allowed keys; filter values, search text and ids are never stored; `selection` is a number.

Guard tests (7.2, combined pass) add: `/export/count` answers 403 exactly where `/export` does; `ids` of records outside the reader's scope give a count of 0 and an empty file, never a 404 or a name. Invariant tests (7.3) add: the XLSX row count equals the CSV row count and the list `total` for the same query.

### B2.10 Manual test (replaces 7.4 Part B)

1. As Admin on `/leads`, filter Status = New and Source = one source, then press **Export**. The dialog opens with Excel chosen, the same filters filled in, the default columns ticked, and "{n} rows will be exported." matching the list total.
2. In the dialog, add Status = Contacted: the count changes, and the list behind it does not. Press "Use the list's filters": the count is back to the list's.
3. Untick everything with **None**: Download is disabled. Press **Defaults**, untick Tags, tick Record id, and download: `leads-<date>.xlsx` arrives.
4. Open it in Excel. The header is bold and frozen with filter arrows. Phones start with `+`. Added on shows date and time in Dubai time and sorts as dates. Status has a drop-down list of statuses, and typing another value is refused. Record id is text. Arabic names are readable. The About sheet shows the list, the row count, the filters in words, the time zone and your name.
5. Choose CSV with the same settings: the CSV has the same rows and columns, as before.
6. On Deals (list view), tick Amount and try to untick Currency: Currency stays ticked and locked ("Needed for amounts"). In the file, amounts are numbers with two decimals and Currency is beside them.
7. Tick 3 leads and press **Export** in the selection bar: "Selected rows (3)" is chosen, the count says 3, and the file `leads-selected-<date>.xlsx` has those 3. Archive one of them in another tab and reopen the dialog: "2 of 3 selected rows will be exported."
8. Repeat a plain export on Companies, Contacts, Quotations, Proformas, Billing, Payments, Tax invoices, Clients, Services (list view) and Follow-ups, once as Excel and once as CSV: each file matches its list.
9. As a Manager, export Leads: only your team's leads, and the dialog's count matches. As Sales: no Export button and no Export in the selection bar; `GET /leads/export` and `GET /leads/export/count` answer 403; on Leads, Sales can still tick only the rows they can reassign.
10. On Reports → Money, press the export icon on "Top clients". The dialog shows the period read-only, the columns and the count. Download Excel and CSV: amounts sit beside their currency.
11. Set filters that give more than 10,000 rows (or lower the constant in dev): the dialog shows the narrow-the-filters message and Download stays disabled.
12. At phone width (390 px): the dialog fills the screen, the columns are one per line and easy to tap, and Download stays visible at the bottom.
13. (After Part D) the audit log shows "Leads exported" with Excel, 37 rows, the column keys, the filter names and "3 selected" where used, and no values.

### B2.11 Work split for Part B (replaces the Part B row of section 8)

| `db-schema` | `backend-api` | `frontend-ui` | `test-writer` |
| --- | --- | --- | --- |
| `20261228090000_add_data_export_audit_entity` (unchanged) | Install `exceljs`; `common/export/*` and `companyWallClock`; the `listWhere` extraction; twelve registries with `describe…Filters`, `exportCount` / `exportFile`, the `/export` and `/export/count` routes and the `Export<List>Dto` classes; report registries, `countTable` / `exportTable` and their routes; the `AuditService.recordExport` payload; unit specs B2.9 | Count and download endpoints, the `AuditLog` tag, `useExportDownload`, the `<X>FilterFields` split on twelve lists, twelve `ExportListConfig`s, `ExportDialog`, `ExportColumnChecklist`, `ExportButton`, `SelectionBar` `onExport` and the wider row ticking on four lists, `ReportTableDownload` | Not run |

`backend-api` and `frontend-ui` run in parallel once `db-schema` is done (B2.1 to B2.8 are the contract). After the build, `docs-keeper` adds an exceljs note to `library-docs.md` (streaming writer, data validation through a hidden sheet range, UTC serials).

---

## C2. Excel (.xlsx) import, amended (2026-12-24)

Part C also accepts an Excel `.xlsx` file. Everything in Part C stays, except what is listed here.

### C2.1 Prisma (amends 3 Part C)

- New enum `ImportFileFormat { CSV XLSX }`, added in `20261228090100_add_import_enums`.
- `ImportJob.format ImportFileFormat` (required, no default).
- `ImportJob.delimiter` becomes `String? @db.VarChar(1)` (null for `.xlsx`).
- `ImportJob.storageKey` doc: `imports/{companyId}/{id}.csv` or `.xlsx`.
- CHECK `ImportJob_delimiter` becomes: `("format" = 'CSV' AND delimiter IN (',', ';', E'\t')) OR ("format" = 'XLSX' AND delimiter IS NULL)`.

### C2.2 API (amends 4 Part C)

- `POST /imports/leads|accounts|contacts`: the `file` part may be a CSV or an `.xlsx`. The format is decided by content, not by name. A file starting with the zip signature `PK\x03\x04` with extension `.xlsx` is XLSX. Anything else is read as CSV. New 400 answers:
  - missing file: "Choose a CSV or Excel (.xlsx) file" (replaces "Choose a CSV file");
  - `.xls`, `.xlsm`, `.ods`, or a zip without the `.xlsx` extension: "Save the file as Excel (.xlsx) or CSV UTF-8 and try again";
  - an `.xlsx` that exceljs cannot open (damaged, password-protected): "This Excel file could not be read. Save it again as .xlsx and try again";
  - an `.xlsx` whose first sheet is empty: "The file has no header row" / "The file has no rows" (as CSV);
  - more than `IMPORT_MAX_COLUMNS` (100) header cells: "The file has more than 100 columns".
  The 5 MB and 5,000-row limits, required-column checks and every other answer are the same for both formats.
- `ImportJobView` gains `format: 'CSV' | 'XLSX'`.
- `GET /imports/<entity>/template` gains `format?: 'csv' | 'xlsx' = 'csv'` (DTO `ImportTemplateDto`, `@IsOptional() @IsIn(EXPORT_FORMATS)`). The `.xlsx` template is built by the B2.5 writer with zero data rows: one sheet named after the entity, a bold frozen header row, and text format on Phone and Email. For Companies it adds data-validation lists on Industry and Size (labels on the hidden Lists sheet), applied to rows 2 to 5,001. There is no About sheet. File name `<entity>-import-template.xlsx`.

### C2.3 Reading an `.xlsx` (amends 5.11)

New `common/csv/xlsx-reader.ts`, used beside `csv-reader.ts`. Both return the same shape `{ headers: string[]; rows: string[][]; format; delimiter }`, so heading matching (5.7), row checks (5.9), duplicates (5.8) and the runner (5.10) do not change.

- `ExcelJS.stream.xlsx.WorkbookReader` over a `Readable` from the uploaded buffer, with `{ worksheets: 'emit', sharedStrings: 'cache', styles: 'cache', hyperlinks: 'ignore', entries: 'emit' }`. Only the **first** worksheet in workbook order is read; later sheets (an exported file's About and Lists) are ignored. Reading stops at 5,001 data rows (the same 400 as CSV), so a huge sheet is never read in full.
- **Header row** = the first row that has any value. Header cells are turned into text as below and trimmed. A blank header cell between named ones is an ignored column.
- **Rows:** fully empty rows are skipped, as `skip_empty_lines` does for CSV. Row numbers in problems count data rows after the header (1-based), as for CSV. Cells to the right of the last heading that hold a value give the row error "This row has more cells than the header".
- **Cell → string** (pure `cellToText(cell, timeZone)` with its own spec):
  - string → as is;
  - number → `String(n)` for integers; otherwise the shortest decimal without exponent (`1.5`, not `1.50E+0`). A phone saved as a number (for example `971501234567`) reads as its digits, and the target's phone rule then decides;
  - date (a numeric cell with a date number format, or a `Date` value) → `YYYY-MM-DD`, or `YYYY-MM-DD HH:mm` when it has a time part, read from the UTC fields (Excel dates have no time zone);
  - boolean → `Yes` / `No`;
  - rich text → its runs joined;
  - hyperlink → its text;
  - formula → its cached result, turned into text by these same rules; no cached result → empty;
  - an error value (`#N/A`, `#REF!`, …) → the row error "This cell has an Excel error" on that column, with no value in the message;
  - a merged area → only its top-left cell has a value; the others are empty.
- Leading and trailing spaces are trimmed, and each cell is capped by the target DTO's `MaxLength`, as for CSV. The leading `'` rule in 5.7 applies to both formats.
- The runner (5.10, step 4) reads the stored file with the reader that matches `ImportJob.format`.
- Constant `IMPORT_MAX_COLUMNS = 100` (`common/constants.ts`).

### C2.4 Frontend (amends 6.3)

- The file input is `accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"`. The drop area reads "Drop a CSV or Excel (.xlsx) file, or choose one". The client checks the extension (`.csv` or `.xlsx`) and the 5 MB size before sending. The Import button's `aria-label` becomes "Import from a file".
- "Download template" becomes a small `DropdownMenu` with "Excel template (.xlsx)" and "CSV template". `downloadImportTemplate` takes `{ entity, format }`.
- The check step shows the file type next to the file name ("Excel" / "CSV").
- `ImportJobTable` adds no column; `ImportJobSheet` shows the type next to the file name.

### C2.5 Tests (amend 7.1 Part C and 7.4 Part C)

- Unit: `common/csv/xlsx-reader.spec.ts` (files built with exceljs inside the spec): only the first sheet is read; header row found; empty rows skipped; 5,001 rows refused; a number, a date, a date with a time, a boolean, rich text, a hyperlink, a formula with and without a cached value and an `#N/A` cell each become the expected text or row error; a merged area; more than 100 columns refused; a damaged zip and an `.xls` refused with their messages. A round-trip spec: a Leads `.xlsx` made by the B2.5 writer reads back to the same values (the `'` guard removed). DTO spec for `ImportTemplateDto`.
- Manual test, added to 7.4 Part C:
  11. Download the Excel template for Companies: Industry and Size have drop-down lists. Fill 5 rows in Excel and import: the same check and result as a CSV.
  12. Export Leads as Excel (B2), delete the About sheet or leave it, and import the file as Leads: the extra sheets are ignored, Status / Next follow-up / Added on / Record id are listed as "Not used", and existing leads show as duplicates.
  13. Upload an `.xls` saved from old Excel: "Save the file as Excel (.xlsx) or CSV UTF-8 and try again".

### C2.6 Work split (amends section 8, Part C row)

`db-schema` adds `ImportFileFormat`, `format` and the nullable `delimiter` with the new CHECK in the same two Part C migrations (they are not yet applied). `backend-api` adds `xlsx-reader.ts`, the format detection, the template `format` option and the C2.5 specs (`exceljs` is already installed by Part B). `frontend-ui` makes the C2.4 changes.
