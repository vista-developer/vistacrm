# 19 Quotations

Written 2026-12-19 against the committed tree (`95f1405`), with features 17 (reminder engine) and 18 (catalog, VAT on deals) as built. Where the docs lag, the code is right. Amended the same day with the developer's answers to the four open questions (section 9, "Developer decisions (2026-12-19)"): the numbering, the PDF layout **plus a company logo** (new 5.12), the deal move on accept, and one billing period per quotation.

## 1. Goal

A salesperson opens a deal and finds a new **Quotations** tab. **Create quotation** opens a draft prefilled from the deal: its service or package as the first line, the deal's price, VAT option, currency and billing period, a valid-until date 30 days out and the firm's standard terms. They add lines from the catalog (a service, or a package picked from Starter / Essential / Premium cards that show what each includes), or a custom line, change quantities, prices and line discounts, and watch net, VAT and total update per line and for the whole quotation, all worked out by the server. **Download PDF** gives an A4 PDF marked DRAFT. **Send** emails the PDF to contacts of the company, and the quotation becomes **Sent** with the number `QT-2026-0001 v1`. When the client asks for changes, **Revise** creates v2 as a new draft; sending v2 marks v1 as **Replaced**. The client's answer is recorded as **Accepted** (the deal moves to Awaiting Payment) or **Rejected**. A sent quotation that passes its valid-until date becomes **Expired** by itself. The deal owner is reminded two days before a quotation expires and three days after sending when no answer has been recorded, in the bell and by email; both reminders are editable under Settings > Reminders. **/quotations** lists every quotation in the reader's scope with status filters. Settings gain **Quotations** (number prefix, default validity, default terms, default email text) and **Company** (the firm's details and logo printed at the top of the PDF, and the VAT rate).

## 2. Scope

**Already there and reused**

- `common/vat.ts` `splitVat`, `common/money.ts` (`AMOUNT_PATTERN`, `normalizeAmount`, `assertAmountFits`), `SettingsService.vatRate` and `currencies`, the `VAT` setting key and `parseVatSetting`.
- `CatalogService.options` (`GET /catalog/options`), `lockPickable`, `CatalogUsageRegistry`; the `CatalogOption`/`CatalogPrice` types; client `CatalogPrices`, `VatModeField`, `VatSplitLine`, `useVatPreview`, `MoneyValue`, `formatMoney`, `lib/catalog.ts`.
- The reminder engine (registry, planner, dispatcher, `InAppChannel`, `EmailChannel`, `UsersService.recipientFor`), the bell, `/settings/reminders` with `SettingRow` per subject.
- `MailService` (`SMTP_*` env), `StorageProvider` (`LocalDiskStorage`) with `FileCleanupService`, `lib/download.ts`.
- `ActivitiesService.addWithin`, `DealsService` locks and scope, `PipelinesService` stage lookup by `systemKey`, `AuditService`, `lockCompany`, `DEFAULT_TX_OPTIONS`.
- `QUOTATIONS` permission module and seeded rows: Admin `V C E D Ex As Se Cf` (Company), Manager `V C E Se` (Team), Sales `V C E Se` (Own), Service staff none. `Quotation` tag type in `TAG_TYPES`.
- `pdfkit` and `@types/pdfkit` are on the approved list and installed (`^0.21.0`).

**In**

- `Quotation`, `QuotationItem`, `NumberSequence` tables, `QuotationStatus` enum (with `SUPERSEDED`, see 5.4), CHECKs, partial unique indexes and an immutability trigger.
- `server/src/quotations/`: create from a deal, edit a draft (whole line list), delete a draft, revise, send by email, mark as sent, accept, reject, list, detail, per-deal list, PDF download, totals preview, send options, an hourly expiry job, two reminder resolvers, a catalog usage counter.
- `server/src/pdf/` with `PdfService.renderSalesDocument` (pdfkit), the shared renderer proforma (20) reuses.
- `MailMessage` gains attachments, `replyTo` and `bcc`; `mail/templates/quotation.template.ts`.
- Reminder subjects `QUOTATION_EXPIRY` and `QUOTATION_NO_RESPONSE`, recipient role `OWNER`, `ReminderEvent.quotationId`, two default rules.
- Settings keys `QUOTATIONS` (prefix, validity days, terms, email subject and message) and `COMPANY_PROFILE` (legal name, address, TRN, phone, email, website), a write path for the existing `VAT` key, and `COMPANY_BRANDING` (the logo, 5.12); `/settings/quotations` and `/settings/company`.
- Company logo: upload (PNG or JPEG, real bytes checked), replace, remove and preview on Settings > Company, stored through `StorageProvider` with `FileCleanupService` as attachments are, and drawn in the PDF header (5.12).
- Deals: Quotations tab, `lockForQuotation`, `moveToAwaitingPayment`, quotations counted in `undoFacts`.
- Contacts: `emailOptions(user, accountId)` for the send dialog.
- Client: `quotationsApi.ts`, `/quotations`, `/quotations/[id]`, the deal tab, the editor, package comparison, send and decide dialogs, two settings pages, the two reminder subjects in Settings > Reminders.

**Out**

- Proforma invoices (20). Onboarding, engagements and the `quotation.accepted` listener chain (21). Billing and payment reminders (22, 23).
- Undoing an acceptance or a rejection. A wrong answer is fixed by revising (rejected) or, for a wrong acceptance, by the developer's later decision; nothing in 19 reopens an accepted version.
- Several alternative quotations (series) on one deal, and option quotes where the client picks one package. One series per deal, versions 1..n.
- A quotation-level discount; discounts are per line (5.3).
- A "no VAT" or zero-rated line option (plan 18 note). Per-line VAT rates other than the quotation's rate.
- Mixed billing periods on one quotation (decision 4).
- Colours and other branding on the PDF, a logo in emails, SVG or WebP logos, Arabic text in the PDF, client e-signature or online acceptance, tracking whether the email was opened (decision 2 and project-overview Out).
- Changing the deal's value from the accepted quotation; forecasts (26).
- Quotations on the company or contact pages; CSV export (27); an audit row per PDF download.
- Settings > Templates (`/settings/templates`) as a template editor; 19 has plain default texts in the `QUOTATIONS` setting only.

## 3. Prisma changes

```prisma
// AuditEntity: add QUOTATION
// ReminderSubject: add QUOTATION_EXPIRY, QUOTATION_NO_RESPONSE
// NotificationKind: add QUOTATION_EXPIRY, QUOTATION_NO_RESPONSE
// ReminderRecipientRole: add OWNER   (the deal owner for quotation subjects)

enum QuotationStatus {
  DRAFT
  SENT
  ACCEPTED
  REJECTED
  EXPIRED
  SUPERSEDED // a SENT version replaced by a newer sent version (5.4)
}

enum DocumentType {
  QUOTATION
  // PROFORMA comes with feature 20
}

// One running counter per company, document type and period ("2026"). Never derived from row counts.
model NumberSequence {
  id        String       @id @default(uuid()) @db.Uuid
  companyId String       @db.Uuid
  type      DocumentType
  // The year in company time ("2026"); "" for a counter that never resets.
  period    String
  // The number the next document gets.
  nextValue Int          @default(1)
  updatedAt DateTime     @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)

  @@unique([companyId, type, period])
}

// One version of the one quotation series of a deal. Content is frozen once status leaves DRAFT (trigger).
model Quotation {
  id             String          @id @default(uuid()) @db.Uuid
  companyId      String          @db.Uuid
  dealId         String          @db.Uuid
  // "QT-2026-0001": shared by every version of the series; allocated with version 1.
  number         String
  version        Int
  status         QuotationStatus @default(DRAFT)
  currency       String          @db.Char(3)
  billingInterval BillingInterval
  validUntil     DateTime        @db.Date
  // "Attention: <name>", prefilled from the deal's primary contact; a copy, no FK.
  attentionName  String?
  terms          String?
  // The VAT rate used by every line (percent). Refreshed on every draft save, frozen when sent.
  vatRate        Decimal         @db.Decimal(5, 2)
  // Server totals: sums of the lines. total = subtotal + vatAmount (CHECK).
  subtotal       Decimal         @db.Decimal(14, 2) // sum of line net
  discountTotal  Decimal         @db.Decimal(14, 2) // sum of line discounts, as typed; shown only
  vatAmount      Decimal         @db.Decimal(14, 2)
  total          Decimal         @db.Decimal(14, 2)
  // The version this one was revised from; null on version 1.
  revisedFromId  String?         @unique @db.Uuid
  createdById    String          @db.Uuid
  // Send lease (5.5): set while the PDF is rendered and the email goes out.
  sendStartedAt  DateTime?       @db.Timestamptz(3)
  sentAt         DateTime?       @db.Timestamptz(3)
  sentById       String?         @db.Uuid
  // false: marked as sent by hand (no email from the app).
  sentByEmail    Boolean?
  // The stored PDF of the sent version. Null while DRAFT.
  pdfStorageKey  String?         @unique
  decidedAt      DateTime?       @db.Timestamptz(3) // ACCEPTED or REJECTED
  decidedById    String?         @db.Uuid
  decisionNote   String?
  expiredAt      DateTime?       @db.Timestamptz(3)
  supersededAt   DateTime?       @db.Timestamptz(3)
  createdAt      DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime        @updatedAt @db.Timestamptz(3)

  company      Company          @relation(fields: [companyId], references: [id], onDelete: Restrict)
  deal         Deal             @relation(fields: [dealId], references: [id], onDelete: Restrict)
  revisedFrom  Quotation?       @relation("QuotationRevision", fields: [revisedFromId], references: [id], onDelete: Restrict)
  revisedTo    Quotation?       @relation("QuotationRevision")
  createdBy    User             @relation("QuotationCreator", fields: [createdById], references: [id], onDelete: Restrict)
  sentBy       User?            @relation("QuotationSender", fields: [sentById], references: [id], onDelete: Restrict)
  decidedBy    User?            @relation("QuotationDecider", fields: [decidedById], references: [id], onDelete: Restrict)
  items        QuotationItem[]
  reminderEvents ReminderEvent[]

  @@unique([dealId, version])
  @@unique([companyId, number, version])
  @@index([companyId, status, validUntil])
  @@index([companyId, createdAt])
  @@index([updatedAt])       // reminder change feed
  @@index([createdById])
  @@index([sentById])
  @@index([decidedById])
}

model QuotationItem {
  id          String          @id @default(uuid()) @db.Uuid
  companyId   String          @db.Uuid
  quotationId String          @db.Uuid
  position    Int
  // At most one (CHECK). Restrict: a quoted item cannot be deleted from the catalog.
  serviceId   String?         @db.Uuid
  packageId   String?         @db.Uuid
  // Copied from the catalog when the line is added and never changed for a linked line; typed for a custom line.
  name        String
  description String?
  // Packages only: copy of the package's lines when added, [{ name, included, note }], for the PDF.
  includes    Json?
  quantity    Decimal         @db.Decimal(10, 2)
  // As typed: net when vatMode = ADDED, the total when INCLUDED.
  unitPrice   Decimal         @db.Decimal(14, 2)
  vatMode     VatMode
  // Amount off the line, on the same basis as unitPrice.
  discount    Decimal         @db.Decimal(14, 2) @default(0)
  // Equals Quotation.vatRate (service rule); kept per line for later per-line rates.
  vatRate     Decimal         @db.Decimal(5, 2)
  netAmount   Decimal         @db.Decimal(14, 2)
  vatAmount   Decimal         @db.Decimal(14, 2)
  totalAmount Decimal         @db.Decimal(14, 2)
  createdAt   DateTime        @default(now()) @db.Timestamptz(3)

  company   Company         @relation(fields: [companyId], references: [id], onDelete: Restrict)
  quotation Quotation       @relation(fields: [quotationId], references: [id], onDelete: Cascade)
  service   Service?        @relation(fields: [serviceId], references: [id], onDelete: Restrict)
  package   ServicePackage? @relation(fields: [packageId], references: [id], onDelete: Restrict)

  @@unique([quotationId, position])
  @@index([serviceId])
  @@index([packageId])
  @@index([companyId])
}

// ReminderEvent gains:
//   quotationId String? @db.Uuid   + relation Quotation? onDelete: Cascade (only drafts are ever deleted)
//   @@index([quotationId, status])
// Company, Deal, User, Service, ServicePackage: the back-relations.
```

`DELETE` of a quotation row happens only for a `DRAFT` (5.4); items cascade with it. Every other new foreign key is `Restrict`. `Deal` gains `quotations Quotation[]`.

**Migrations.** Three hand-written migrations applied with `migrate deploy` (an enum value added with `ALTER TYPE … ADD VALUE` cannot be used in the same transaction). Never `migrate reset` or `db push`.

1. `20261219090000_add_quotations`: `CREATE TYPE "QuotationStatus"`, `"DocumentType"`; `ALTER TYPE "AuditEntity" ADD VALUE 'QUOTATION'`; the three tables, FKs, indexes; the raw SQL below.
2. `20261219090100_add_quotation_reminder_enums`: `ALTER TYPE "ReminderSubject" ADD VALUE 'QUOTATION_EXPIRY'`, `'QUOTATION_NO_RESPONSE'`; the same two on `"NotificationKind"`; `ALTER TYPE "ReminderRecipientRole" ADD VALUE 'OWNER'`. Nothing else.
3. `20261219090200_add_quotation_reminders`: `ReminderEvent.quotationId`, its FK and index; drop and re-add `ReminderEvent_one_subject` as `CHECK (num_nonnulls("followUpId", "quotationId") = 1)`; insert the two default rules for every existing company (as plan 17's migration did).

Raw SQL (migration 1):

```sql
ALTER TABLE "NumberSequence"
  ADD CONSTRAINT "NumberSequence_next" CHECK ("nextValue" >= 1),
  ADD CONSTRAINT "NumberSequence_period" CHECK ("period" = '' OR "period" ~ '^[0-9]{4}$');

ALTER TABLE "Quotation"
  ADD CONSTRAINT "Quotation_version" CHECK ("version" >= 1),
  ADD CONSTRAINT "Quotation_number" CHECK ("number" ~ '^[A-Z0-9][A-Z0-9-]{0,29}$'),
  ADD CONSTRAINT "Quotation_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Quotation_vat_rate" CHECK ("vatRate" >= 0 AND "vatRate" <= 100),
  ADD CONSTRAINT "Quotation_totals" CHECK (
    "subtotal" >= 0 AND "discountTotal" >= 0 AND "vatAmount" >= 0
    AND "total" = "subtotal" + "vatAmount"),
  ADD CONSTRAINT "Quotation_texts" CHECK (
    ("terms" IS NULL OR char_length("terms") <= 5000)
    AND ("attentionName" IS NULL OR (btrim("attentionName") <> '' AND char_length("attentionName") <= 120))
    AND ("decisionNote" IS NULL OR char_length("decisionNote") <= 1000)),
  -- What each status must and must not carry.
  ADD CONSTRAINT "Quotation_status_fields" CHECK (
    (("status" = 'DRAFT') = ("sentAt" IS NULL))
    AND (("status" = 'DRAFT') = ("pdfStorageKey" IS NULL))
    AND (("sentAt" IS NULL) = ("sentById" IS NULL) AND ("sentAt" IS NULL) = ("sentByEmail" IS NULL))
    AND (("status" IN ('ACCEPTED', 'REJECTED')) = ("decidedAt" IS NOT NULL))
    AND (("decidedAt" IS NULL) = ("decidedById" IS NULL))
    AND (("status" = 'EXPIRED') = ("expiredAt" IS NOT NULL))
    AND (("status" = 'SUPERSEDED') = ("supersededAt" IS NOT NULL))
    AND ("status" = 'DRAFT' OR "sendStartedAt" IS NULL)),
  ADD CONSTRAINT "Quotation_revision" CHECK (("version" = 1) = ("revisedFromId" IS NULL));

CREATE UNIQUE INDEX "Quotation_one_accepted_per_deal" ON "Quotation"("dealId") WHERE "status" = 'ACCEPTED';
CREATE UNIQUE INDEX "Quotation_one_draft_per_deal"    ON "Quotation"("dealId") WHERE "status" = 'DRAFT';

ALTER TABLE "QuotationItem"
  ADD CONSTRAINT "QuotationItem_one_catalog_item" CHECK (num_nonnulls("serviceId", "packageId") <= 1),
  ADD CONSTRAINT "QuotationItem_includes" CHECK (("includes" IS NULL) OR ("packageId" IS NOT NULL)),
  ADD CONSTRAINT "QuotationItem_name" CHECK (btrim("name") <> '' AND char_length("name") <= 200),
  ADD CONSTRAINT "QuotationItem_description" CHECK ("description" IS NULL OR char_length("description") <= 1000),
  ADD CONSTRAINT "QuotationItem_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "QuotationItem_amounts" CHECK (
    "quantity" > 0 AND "unitPrice" >= 0 AND "discount" >= 0
    AND "vatRate" >= 0 AND "vatRate" <= 100
    AND "netAmount" >= 0 AND "vatAmount" >= 0
    AND "totalAmount" = "netAmount" + "vatAmount");

-- Sent, accepted, rejected, expired and superseded versions never change content (invariant).
-- Allowed on a non-draft row: status moves listed in 5.4 and their own columns; nothing else.
CREATE FUNCTION "quotation_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" <> 'DRAFT' AND (
       NEW."dealId" IS DISTINCT FROM OLD."dealId" OR NEW."number" IS DISTINCT FROM OLD."number"
    OR NEW."version" IS DISTINCT FROM OLD."version" OR NEW."currency" IS DISTINCT FROM OLD."currency"
    OR NEW."billingInterval" IS DISTINCT FROM OLD."billingInterval"
    OR NEW."validUntil" IS DISTINCT FROM OLD."validUntil" OR NEW."attentionName" IS DISTINCT FROM OLD."attentionName"
    OR NEW."terms" IS DISTINCT FROM OLD."terms" OR NEW."vatRate" IS DISTINCT FROM OLD."vatRate"
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."discountTotal" IS DISTINCT FROM OLD."discountTotal"
    OR NEW."vatAmount" IS DISTINCT FROM OLD."vatAmount" OR NEW."total" IS DISTINCT FROM OLD."total"
    OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt" OR NEW."sentById" IS DISTINCT FROM OLD."sentById"
    OR NEW."sentByEmail" IS DISTINCT FROM OLD."sentByEmail"
    OR NEW."pdfStorageKey" IS DISTINCT FROM OLD."pdfStorageKey"
    OR NEW."status" = 'DRAFT'
    OR (OLD."status" <> 'SENT' AND NEW."status" IS DISTINCT FROM OLD."status")
  ) THEN
    RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' AND OLD."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "Quotation_frozen" BEFORE UPDATE OR DELETE ON "Quotation"
  FOR EACH ROW EXECUTE FUNCTION "quotation_frozen"();

CREATE FUNCTION "quotation_item_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "QuotationStatus";
BEGIN
  SELECT "status" INTO s FROM "Quotation" WHERE "id" = COALESCE(NEW."quotationId", OLD."quotationId");
  -- s IS NULL: the parent draft is being deleted (cascade).
  IF s IS NOT NULL AND s <> 'DRAFT' THEN
    RAISE EXCEPTION 'quotation lines are frozen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER "QuotationItem_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "QuotationItem"
  FOR EACH ROW EXECUTE FUNCTION "quotation_item_frozen"();
```

`db-schema` writes the trigger guard so the moves allowed in 5.4 pass (`SENT` → `ACCEPTED | REJECTED | EXPIRED | SUPERSEDED` with their own columns; nothing leaves the other end states) and checks it with a rolled-back run: editing a sent line, changing `total` on a sent row, moving `ACCEPTED` back to `SENT` and deleting a sent row are each refused. `sendStartedAt` may change only while `DRAFT` (covered by the `Quotation_status_fields` CHECK). The CHECKs guard shape; the money maths is the service's job (`quotation-totals.ts`, unit tested), as in plan 18.

**Settings (no migration).** The `Setting` key union gains:

- `QUOTATIONS`: `{ prefix: string; validityDays: number; terms: string | null; emailSubject: string; emailMessage: string }`. Parsed by `parseQuotationSettings` in `settings/quotation-settings.ts`; defaults `DEFAULT_QUOTATION_SETTINGS` = `{ prefix: "QT", validityDays: 30, terms: null, emailSubject: "Quotation {number} from {company}", emailMessage: "Dear {name},\n\nPlease find attached our quotation {number}, valid until {validUntil}.\n\nKind regards,\n{sender}" }`. Prefix `^[A-Z0-9]{1,10}$`, validity 1 to 365.
- `COMPANY_PROFILE`: `{ legalName: string; addressLines: string[]; trn: string | null; phone: string | null; email: string | null; website: string | null }`. `legalName` falls back to `Company.name` when the row is missing; `addressLines` at most 4 of 120 chars; `trn` 15 digits (`normalize/trn.ts`); `phone` E.164 via the phone normaliser.
- `COMPANY_BRANDING` (the key `db-schema.md` already lists): `{ logo: { storageKey: string; contentType: "image/png" | "image/jpeg"; byteSize: number; width: number; height: number; uploadedAt: string } | null }`. Parsed by `parseBrandingSetting` in `settings/branding.ts`; a missing row means no logo. The storage key is never returned by the API. No table and no column: the logo is one file per company, so a `Setting` key is enough (extensibility rule 7), and its content is settled through `FileCleanup` like attachments (5.12).
- `VAT`: existing key, gains a write path (4.6).

No seed rows for these keys: code defaults apply until the first save.

**Seed.** `seed-reminder-rules.ts`: `DEFAULT_QUOTATION_REMINDER_RULES` (5.7), and `seedReminderRules` inserts each subject's defaults for a newly created company only when that subject has no rule yet (today it stops at the first rule of any subject). **Dev seed** `seed/seed-dev-quotations.ts` (dev only, idempotent by deal title): on three dev deals, a draft v1; a sent v1 expiring in two days; a rejected v1 with a sent v2 (v1 then `REJECTED`, not superseded); one accepted. It allocates numbers through the same `NumberSequence` upsert and writes totals with `quotation-totals.ts`, so the CHECKs and trigger accept the rows (rows are inserted as `DRAFT`, then moved). No PDFs are stored by the seed; `pdfStorageKey` for seeded sent rows points at a PDF rendered by `PdfService` and saved through `StorageProvider` (the seed script constructs neither: it calls a small exported `renderAndStoreForSeed` helper in `quotations/` with the Nest app context, or leaves sent rows out if that is too heavy; `db-schema` and `backend-api` agree which).

No role changes. `QUOTATIONS` rows already cover every action used: `view`, `create`, `edit`, `delete`, `send`, `configure`.

## 4. API contract

Module `quotations/`. Ids are v4 UUIDs, lower-cased. Fixed paths come before `:id`. Lists return `{ items, total, page, limit }`. Money is a decimal string with the currency's decimals, never a number.

### 4.1 Routes

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /quotations` | `QUOTATIONS`, view | `ListQuotationsDto` | `Paginated<QuotationListItem>` |
| `POST /quotations/preview-totals` (200) | `QUOTATIONS`, view | `PreviewQuotationTotalsDto` | `QuotationTotals` |
| `GET /quotations/:id` | `QUOTATIONS`, view | none | `QuotationDetail` |
| `GET /quotations/:id/pdf` | `QUOTATIONS`, view | none | `application/pdf` stream (not enveloped), `Content-Disposition: attachment; filename="QT-2026-0001-v1.pdf"` |
| `GET /quotations/:id/send-options` | `QUOTATIONS`, send | none | `QuotationSendOptions` |
| `PATCH /quotations/:id` | `QUOTATIONS`, edit | `UpdateQuotationDto`, `If-Match` required | `QuotationDetail` |
| `DELETE /quotations/:id` (200) | `QUOTATIONS`, delete | `EmptyBodyDto` | `{ id: string }` |
| `POST /quotations/:id/revise` (201) | `QUOTATIONS`, create | `EmptyBodyDto` | `QuotationDetail` (the new draft) |
| `POST /quotations/:id/send` (200) | `QUOTATIONS`, send | `SendQuotationDto`, `If-Match` required | `QuotationDetail` |
| `POST /quotations/:id/mark-sent` (200) | `QUOTATIONS`, send | `EmptyBodyDto`, `If-Match` required | `QuotationDetail` |
| `PATCH /quotations/:id/status` | `QUOTATIONS`, edit | `DecideQuotationDto` | `QuotationDetail` |
| `GET /deals/:dealId/quotations` | `QUOTATIONS`, view | none | `DealQuotations` |
| `POST /deals/:dealId/quotations` (201) | `QUOTATIONS`, create | `EmptyBodyDto` | `QuotationDetail` (draft v1) |
| `GET /settings/quotations` | `QUOTATIONS`, configure | none | `QuotationSettings` |
| `PUT /settings/quotations` | `QUOTATIONS`, configure | `QuotationSettingsDto` | `QuotationSettings` |
| `GET /settings/company` | `SETTINGS`, configure | none | `CompanySettings` |
| `PUT /settings/company` | `SETTINGS`, configure | `CompanySettingsDto` | `CompanySettings` |
| `PUT /settings/company/logo` (200) | `SETTINGS`, configure | `multipart/form-data`, one part `file` (5.12) | `CompanySettings` |
| `DELETE /settings/company/logo` (200) | `SETTINGS`, configure | `EmptyBodyDto` | `CompanySettings` |
| `GET /settings/company/logo` | `SETTINGS`, configure | none | the image stream (not enveloped), stored `Content-Type`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`; 404 "No logo" when none |

The two `/deals/:dealId/quotations` routes live in `QuotationsController` (full paths, as the activities controller does for timelines), so `DealsModule` never imports `QuotationsModule`. `/settings/quotations` lives in `QuotationsController` too (it is the quotations module's own configuration); `/settings/company` and its three logo routes in `SettingsModule` (a new `CompanySettingsController`). `GET /catalog/options` (existing, `CATALOG.view`) is extended, not duplicated (4.4).

`If-Match` carries the quotation's quoted `updatedAt`, as on deals. Missing on a route that requires it: 428 "Reload and try again". Different: 412 "This quotation was just changed. Reload and try again".

### 4.2 DTOs

| DTO | Field | Rules |
| --- | --- | --- |
| `ListQuotationsDto` | `page`, `limit` | as other lists; `limit` max 100, default 25 |
| | `search` | optional, `trimString`, `MaxLength(100)`: number, deal title, company name (case-insensitive contains) |
| | `statuses` | optional, `toList`, `IsIn(QuotationStatus, { each })`, `ArrayMaxSize(6)` |
| | `ownerIds` | optional, `toLowerList`, `IsUUID('4', { each })`, `ArrayMaxSize(MAX_LIST_FILTER_ITEMS)` (the deal owner) |
| | `versions` | optional, `IsIn(['LATEST', 'ALL'])`, default `LATEST` (one row per deal: its highest version) |
| | `expiringWithinDays` | optional, `Type(Number)`, `IsInt`, `Min(0)`, `Max(90)`: SENT with `validUntil` between today and today + n |
| | `sort` | optional, `IsIn` `number`, `-number`, `createdAt`, `-createdAt`, `validUntil`, `-validUntil`, `sentAt`, `-sentAt`; default `-createdAt`. No sort by total (it would mix currencies, as on deals) |
| `QuotationLineDto` | `id` | optional, `Transform(lowerCaseId)`, `IsUUID('4')`: an existing line of this draft, kept with its catalog copy |
| | `serviceId` / `packageId` | optional, `Transform(lowerCaseId)`, `IsUUID('4')`; at most one; only on a new line (no `id`) |
| | `name` | `Transform(collapseSpaces)`, `IsString`, `Length(1, QUOTATION_ITEM_NAME_MAX = 200)`. Required on a custom line; refused (400 "The name comes from the catalog") on a line with `serviceId`, `packageId` or an `id` of a linked line |
| | `description` | optional, `Transform(collapseToNull)` (keeps line breaks), `MaxLength(QUOTATION_ITEM_DESCRIPTION_MAX = 1000)`; null clears. Left out on a new catalog line: the service's description |
| | `quantity` | `IsString`, `Matches(QUANTITY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/)`, > 0, message "Enter a quantity like 1 or 2.5" |
| | `unitPrice` | `IsString`, `Matches(AMOUNT_PATTERN)` |
| | `vatMode` | `IsEnum(VatMode)` |
| | `discount` | optional, `Matches(AMOUNT_PATTERN)`, default `"0"` |
| `UpdateQuotationDto` | `currency` | optional, `IsIn(SUPPORTED_CODES)` |
| | `billingInterval` | optional, `IsEnum(BillingInterval)` |
| | `validUntil` | optional, `IsDateString({ strict: true })` `YYYY-MM-DD` |
| | `attentionName` | optional, `Transform(collapseToNull)`, `MaxLength(120)`; null clears |
| | `terms` | optional, `Transform(trimToNull)`, `MaxLength(QUOTATION_TERMS_MAX = 5000)`; null clears |
| | `items` | optional, `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(QUOTATION_ITEMS_MAX = 50)`, `ValidateNested`, `Type(() => QuotationLineDto)`. When sent, replaces every line; array order is the line order |
| `PreviewQuotationTotalsDto` | `currency` | `IsIn(SUPPORTED_CODES)` |
| | `lines` | `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(50)`, each `{ quantity, unitPrice, vatMode, discount? }` with the rules above |
| `SendQuotationDto` | `contactIds` | `Transform(lowerCaseIds)`, `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(QUOTATION_SEND_TO_MAX = 5)`, `ArrayUnique`, `IsUUID('4', { each })` |
| | `subject` | `Transform(collapseSpaces)`, `Length(1, 200)` |
| | `message` | `IsString`, `Length(1, 5000)` (plain text; escaped into HTML by the template) |
| | `copyMe` | optional, `IsBoolean`, default false (bcc to the sender's login email) |
| `DecideQuotationDto` | `status` | `IsIn(['ACCEPTED', 'REJECTED'])` |
| | `note` | optional, `Transform(trimToNull)`, `MaxLength(1000)` |
| `QuotationSettingsDto` | `prefix` | `Transform(upper)`, `Matches(/^[A-Z0-9]{1,10}$/)`, message "Use up to 10 letters or digits" |
| | `validityDays` | `IsInt`, `Min(1)`, `Max(365)` |
| | `terms` | `Transform(trimToNull)`, `MaxLength(5000)` |
| | `emailSubject` | `Length(1, 200)` |
| | `emailMessage` | `Length(1, 5000)` |
| | `updatedAt` | `IsString` or null (the value read; 409 when another save came first, as the follow-up plan setting does) |
| `CompanySettingsDto` | `legalName` | `Transform(collapseSpaces)`, `Length(2, 200)` |
| | `addressLines` | `IsArray`, `ArrayMaxSize(4)`, each `Length(1, 120)` after `collapseSpaces` |
| | `trn` | optional, `Transform(emptyToNull)`, TRN rule from `normalize/trn.ts` (15 digits) |
| | `phone` | optional, `Transform(emptyToNull)`, E.164 check with `google-libphonenumber` |
| | `email` | optional, `Transform(emptyToNull)`, `IsEmail`, `MaxLength(254)` |
| | `website` | optional, `Transform(emptyToNull)`, `MaxLength(200)` |
| | `vatRate` | `Matches(/^\d{1,3}(\.\d{1,2})?$/)`, 0 to 100 (`parseVatSetting`) |
| | `updatedAt` | as above |
| Logo upload | `file` | No class DTO (multipart): `FileInterceptor('file', LOGO_UPLOAD_OPTIONS)`, the attachments `UPLOAD_OPTIONS` shape with `fileSize: COMPANY_LOGO_MAX_BYTES + 1`, `files: 1`, `fields: 0`, `parts: 2`. Every check is in the service (5.12) |

Field checks in the service (`fieldError` 400 unless noted), on the merged result:

- Two catalog ids on one line: 400 on `items`, "Choose a service or a package, not both".
- A line `id` that is not a line of this draft: 400 on `items`, "This line no longer exists. Reload and try again".
- `discount` greater than `quantity × unitPrice` (rounded): 400 on `items`, "The discount is larger than the line".
- An amount with decimals in a zero-decimal currency, or a quantity × price that overflows 12 integer digits: 400 on `items` ("This currency has no decimals" / "This line is too large").
- `currency` not active and not the stored one: 400 on `currency`, "Choose one of the active currencies".
- `validUntil` before company today: 400 on `validUntil`, "Choose today or a later date".
- Catalog line added without `CATALOG.view`: 403 "You can't pick from the catalog" (the deal rule of plan 18). Custom lines and edits of existing lines need no catalog access.
- Catalog id missing, another company's or newly archived: 400 on `items` with `lockPickable`'s message ("This service no longer exists", "Archived services can't be picked").
- A PATCH with nothing but `If-Match`: 400 "Change at least one field".
- `contactIds` not all among the send options (4.3 `QuotationSendOptions.contacts`): 400 on `contactIds`, "One of these contacts can't receive this quotation".

### 4.3 Types (mirrored in `client/src/types/index.ts`)

```ts
type QuotationStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "SUPERSEDED";

type QuotationLineTotals = { net: string; vat: string; total: string; gross: string /* quantity × unitPrice */ };
type QuotationTotals = {
  vatRate: string;               // the rate used ("5.00")
  lines: QuotationLineTotals[];  // in request order
  subtotal: string;              // sum of net
  discountTotal: string;
  vatAmount: string;
  total: string;
};

type QuotationLine = {
  id: string;
  kind: "SERVICE" | "PACKAGE" | "CUSTOM";
  catalogId: string | null;
  catalogArchived: boolean;      // the linked item is archived now (display only)
  name: string;
  description: string | null;
  includes: { name: string; included: boolean; note: string | null }[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount: string;
  totals: QuotationLineTotals;
};

type QuotationDealRef = {
  id: string;
  title: string;
  ownerId: string;
  ownerName: string;
  accountId: string;
  accountName: string;
  archived: boolean;
  canOpen: boolean;              // the reader may open the deal (DEALS view and scope)
};

type QuotationListItem = {
  id: string;
  number: string;
  version: number;
  status: QuotationStatus;
  deal: QuotationDealRef;
  currency: string;
  billingInterval: BillingInterval;
  total: string;
  validUntil: string;            // YYYY-MM-DD
  sentAt: string | null;
  createdAt: string;
  isLatest: boolean;
};

type QuotationDetail = QuotationListItem & {
  attentionName: string | null;
  terms: string | null;
  vatRate: string;
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  items: QuotationLine[];
  revisedFromId: string | null;
  createdBy: { id: string; name: string };
  sentBy: { id: string; name: string } | null;
  sentByEmail: boolean | null;
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  decisionNote: string | null;
  expiredAt: string | null;
  supersededAt: string | null;
  sending: boolean;              // a send lease is active
  updatedAt: string;             // for If-Match
  actions: {
    edit: boolean; delete: boolean; send: boolean; markSent: boolean;
    accept: boolean; reject: boolean; revise: boolean; download: boolean;
  };
};

type DealQuotations = {
  items: QuotationListItem[];    // every version, newest first
  canCreate: boolean;            // QUOTATIONS.create, deal open and not archived, no version yet
};

type QuotationSendOptions = {
  mailConfigured: boolean;
  contacts: { id: string; name: string; email: string; isPrimary: boolean; isBillingContact: boolean }[];
  defaultContactIds: string[];   // the deal's primary contact when listed
  subject: string;               // placeholders filled
  message: string;
  senderEmail: string;           // for "Send me a copy"
};

type QuotationSettings = {
  prefix: string; validityDays: number; terms: string | null;
  emailSubject: string; emailMessage: string;
  nextNumber: string;            // "QT-2026-0004", preview only
  updatedAt: string | null;
};

type CompanySettings = {
  legalName: string; addressLines: string[]; trn: string | null;
  phone: string | null; email: string | null; website: string | null;
  vatRate: string;
  /** Null when no logo is set. The image itself comes from GET /settings/company/logo. */
  logo: { contentType: "image/png" | "image/jpeg"; byteSize: number; width: number; height: number; uploadedAt: string } | null;
  updatedAt: string | null;
};

// CatalogOption (plan 18) gains:
//   description: string | null;                                 // services
//   lines: { name: string; included: boolean; note: string | null }[] | null;  // packages
```

`actions` (server, for the UI only; every route checks again):

| Action | True when |
| --- | --- |
| `edit`, `delete` | `DRAFT`, not sending, deal not archived, and `QUOTATIONS.edit` / `QUOTATIONS.delete` |
| `send`, `markSent` | `DRAFT` and not sending, `QUOTATIONS.send`, deal open and not archived, no `ACCEPTED` version on the deal, `validUntil ≥ today`, at least one line; `send` also when `SENT` (send again). `send` stays true without SMTP; the dialog says why it can't send |
| `accept`, `reject` | `SENT`, `QUOTATIONS.edit`, deal not archived; `accept` also needs `validUntil ≥ today`, no `ACCEPTED` version on the deal and the deal not Won or Lost |
| `revise` | latest version, status `SENT`, `REJECTED` or `EXPIRED`, no `DRAFT` and no `ACCEPTED` version on the deal, deal open and not archived, `QUOTATIONS.create` |
| `download` | always (view is required to read it) |

"Deal open" means its stage type is `OPEN` (Awaiting Payment counts as open).

### 4.4 Catalog (change)

`GET /catalog/options` gains `description` on services and `lines` (package contents in package order, archived services included) on packages. Deals ignore them. `CatalogService` gains `snapshot(tx, companyId, links)`: inside the quotation transaction, after `lockPickable`, returns name, description and package lines for each link (one query per kind). Quotations never read catalog tables.

The catalog delete check names quotations: `CatalogService.assertUnused` reports "This service is on 2 quotations. Archive it instead" (and "… package …") from the `quotations` counter, after the deal message; `ServiceItem.usage` and `ServicePackageItem.usage` gain `quotations: number`, and the In use column shows it.

### 4.5 Errors

| Case | Answer |
| --- | --- |
| No permission on the route | 403, the standard message |
| Quotation missing, another tenant's, or outside the reader's scope | 404 "Quotation not found" |
| Deal missing, another tenant's, or outside the reader's `DEALS` or `QUOTATIONS` scope (create) | 404 "Deal not found" |
| Create when the deal already has a version | 409 "This deal already has a quotation. Revise it instead" |
| Create, revise, send or accept on a Won or Lost deal | 409 "This deal is closed" |
| Any write when the deal is archived | 409 "Unarchive the deal first" |
| Edit or delete a non-draft | 409 "Sent quotations can't be changed. Revise it instead" |
| Edit, delete, send or mark-sent while a send lease is active | 409 "This quotation is being sent. Try again in a minute" |
| Revise when the deal already has a draft | 409 "This deal already has a draft (v3)" |
| Revise an older version, an accepted or a superseded one | 409 "Only the latest version can be revised" / "An accepted quotation can't be revised" |
| Send or accept when another version is accepted (also P2002 on `Quotation_one_accepted_per_deal`) | 409 "Another version of this quotation is accepted" |
| Accept, send or mark-sent past `validUntil` | 409 "This quotation has expired. Revise it to send a new version" |
| Decide a status other than SENT | 409 "Only a sent quotation can be accepted or rejected" |
| Send without SMTP configured | 503 "Email is not set up. Download the PDF, send it yourself, then use Mark as sent" |
| SMTP refused or timed out | 502 "The email could not be sent. Nothing was changed. Try again" |
| PDF of a sent version missing from storage | 500 "The PDF could not be found" (logged with the id) |
| Version 409 on settings | 409 "These settings were just changed. Reload and try again" |
| Logo: no file, or an empty one | 400 on `file`, "Choose an image" |
| Logo over `COMPANY_LOGO_MAX_BYTES` (1 MB) | 413 "The logo must be 1 MB or smaller" (also from the interceptor limit, in the JSON envelope as for attachments) |
| Logo not PNG or JPEG by its bytes, or the extension does not match | 400 on `file`, "Use a PNG or JPEG image" |
| Logo PNG/JPEG that pdfkit cannot draw, or wider or taller than `COMPANY_LOGO_MAX_PIXELS` (4000) | 400 on `file`, "This image can't be used. Save it as a standard PNG or JPEG, at most 4000 pixels wide" |
| Logo storage write failed | 500 "The logo could not be saved. Try again" |
| `GET /settings/company/logo` with no logo, or its content missing | 404 "No logo" (missing content is also logged with the company id) |
| Second deadlock | 409 "This is being changed right now. Try again" |

## 5. Service rules

### 5.1 Pieces and where they live

| Piece | Module | Job |
| --- | --- | --- |
| `QuotationsController`, `QuotationsService`, DTOs | `quotations/` | All routes in 4.1 except `/settings/company`; every read and write of `Quotation`, `QuotationItem`, `NumberSequence` |
| `quotation-totals.ts` | `quotations/` | Pure: line and quotation maths with `Prisma.Decimal` through `splitVat` (5.3) |
| `quotation-status.ts` | `quotations/` | Pure: the transition table, `actions`, the checks of 4.5 on loaded facts |
| `quotation-number.ts` | `quotations/` | Pure `formatNumber(prefix, period, value)` (`QT-2026-0001`, 4-digit padding, wider after 9999) and the `NumberSequence` upsert SQL |
| `quotation-document.ts` | `quotations/` | Builds the `SalesDocument` for the PDF from a loaded quotation, `COMPANY_PROFILE` and the logo bytes (5.12) |
| `QuotationExpiryService` | `quotations/` | Hourly timer (5.6) |
| `QuotationExpiryResolver`, `QuotationNoResponseResolver` | `quotations/` | Reminder resolvers (5.7), registered in `onModuleInit` |
| Catalog usage counter `quotations` | `quotations/` | Registered in `onModuleInit`: grouped count of `QuotationItem` by `serviceId` / `packageId`, all statuses |
| `PdfModule`, `PdfService` | `pdf/` (new) | `renderSalesDocument(doc: SalesDocument): Promise<Buffer>`: pdfkit, A4, the layout of decision 2 with the optional logo (`doc.logo: Buffer | null`); `checkLogo(buffer)` for uploads (5.12); no business rules, no database, no storage. Proforma (20) reuses it with its own label |
| `MailService` changes, `quotation.template.ts` | `mail/` | `MailMessage` gains `attachments?: { filename; content: Buffer; contentType }[]`, `replyTo?`, `bcc?`; the template renders the staff message as text and escaped HTML |
| `QuotationDocumentStore` usage of `StorageProvider` and `FileCleanupService` | `quotations/` via `StorageModule` | Save and open PDFs under `documents/{companyId}/quotation/{quotationId}/{uuid}.pdf` |
| `FileCleanupService` change | `storage/` | Its "content still used" safety check asks a `StoredContentRegistry` (new, same shape as `CatalogUsageRegistry`); attachments, quotations (PDFs) and settings (the logo, 5.12) register an `isUsed(storageKey)` check, so storage never reads `Quotation` or `Setting` |
| `DealsService.lockForQuotation`, `moveToAwaitingPayment`, `undoFacts` change | `deals/` | 5.8 |
| `ContactsService.emailOptions(user, accountId)` | `contacts/` | Contacts of the account in the reader's `CONTACTS` scope, not archived, with an email; ordered primary, billing, then name; max 50 |
| `SettingsService.quotationSettings`, `saveQuotationSettings`, `companySettings`, `saveCompanySettings`, `companyProfile(companyId)` | `settings/` | The three keys; `CompanySettingsController` for `/settings/company` |
| `SettingsService.uploadLogo`, `removeLogo`, `openLogo(user)`, `logoBytes(companyId)`; `settings/branding.ts` | `settings/` | The logo (5.12). `SettingsModule` imports `StorageModule` and `PdfModule` (neither imports settings) |
| `common/file-type.ts` (moved) | `common/` | `detectFileType` and its signature table move from `attachments/file-type.ts` (which re-exports them, behaviour unchanged) so settings can use them without importing the attachments module; `common/image-size.ts` (new, pure) reads width and height from a PNG `IHDR` or a JPEG `SOFn` header |
| Reminders changes | `reminders/` | `subjectLink`, `subjectWhere`, `subjectIdOf`, `notificationKindFor` gain the two subjects (exhaustive switches); `ROLE_ORDER` gains `OWNER`; `ReminderResolver` gains optional `minOffsetDays` and `assertRuleFields` refuses a smaller `offsetDays` ("Choose 1 day or more after sending") |

`QuotationsModule` imports `DealsModule`, `ContactsModule`, `CatalogModule`, `SettingsModule`, `AuditModule`, `ActivitiesModule`, `StorageModule`, `MailModule`, `PdfModule`, `RemindersModule`, `UsersModule`. None of those imports `QuotationsModule`. Quotations read `Deal`, `Account` and `User` only through relation selects and filters on their own rows (deal title, owner, account name, as the follow-up resolver does); every write to a deal goes through `DealsService`.

### 5.2 Scope and permissions

- A quotation has no owner of its own. **It belongs to its deal's owner**: every read and write filters `companyId = user.companyId` and `deal.ownerId IN scopeUserIds(user, QUOTATIONS)` (through `ownerScope(user, PermissionModule.QUOTATIONS, …)` on the `deal` relation; the helper is not re-implemented). Reassigning a deal moves its quotations with it, so "A record has exactly one owner" holds without a second owner column. A row outside scope is a 404.
- Creating a quotation also needs the deal visible under `DEALS` scope (`DealsService.lockForQuotation` checks `DEALS.view` and scope). A role with `QUOTATIONS` and no `DEALS` can read quotations in its scope but cannot create one.
- `QuotationDealRef.canOpen` tells the client whether to link the deal; deal title and company name are part of the document and are shown to anyone who may read the quotation.
- The send dialog lists only contacts the sender may see (`CONTACTS` scope). No free-typed address. With none, the dialog says so (6.6).
- Catalog lines need `CATALOG.view` to be added (4.2), as on deals.
- The routes' single permission is checked by the guard; status rules and `actions` repeat in the service.
- What that means for the seeded roles:

| Role | Quotations |
| --- | --- |
| Super Admin | Everything (bypass) |
| Admin | All quotations; create, edit, delete drafts, send, decide, revise; Settings > Quotations. Settings > Company needs `SETTINGS.configure`, which Admin does not have (Super Admin only), see 9 "Picked here" |
| Manager | Quotations of deals owned in their team; create, edit, send, decide, revise; cannot delete a draft (no `delete`) |
| Sales | Quotations of their own deals; create, edit, send, decide, revise; cannot delete a draft |
| Service staff | None (no tab, no page, 403) |

### 5.3 Money

All server-side with `Prisma.Decimal` (`quotation-totals.ts`); the client never computes and never sends a total. For each line, with `places` = the currency's decimals and `rate` = the quotation's `vatRate`:

1. `gross = round(quantity × unitPrice, places)` (half-up).
2. `discount ≤ gross`, else 400. `figure = gross − discount`.
3. `splitVat(figure, vatMode, rate, currency)` gives `net`, `vat`, `total` (plan 18 rules: `ADDED` net = figure; `INCLUDED` net rounded first, VAT the remainder).
4. Stored per line: `netAmount = net`, `vatAmount = vat`, `totalAmount = total`, `vatRate = rate`.

Quotation: `subtotal = Σ net`, `vatAmount = Σ vat`, `total = Σ total` (so `total = subtotal + vatAmount` exactly), `discountTotal = Σ discount` (display only; mixed VAT options mean it mixes net and gross figures, so the PDF shows discounts per line and the total discount only when every line has the same VAT option). VAT is rounded per line and summed, so the PDF's line VAT figures add up to the VAT total.

- **The rate**: `SettingsService.vatRate(companyId)` read inside every draft write, and stored on the quotation and its lines. Sending freezes it: a later change of the VAT setting never changes a sent version. A revision takes the current rate.
- **Currency**: one per quotation, prefilled from the deal; changing it on a draft keeps the figures typed (it does not convert) and re-runs `assertAmountFits`. Catalog prices in another currency are not filled (6.4).
- **Billing interval**: one per quotation (decision 4), prefilled from the deal; all line prices are per that period. The PDF writes "per month" etc. beside the totals; `ONE_TIME` writes nothing.
- **Preview** (`POST /quotations/preview-totals`) runs the same functions at the current rate and writes nothing.
- **Catalog fill** (client, form only): a new catalog line takes the item's price for the quotation's billing period in the quotation's currency (amount and VAT option), else leaves the price empty for staff to type. The server never requires the catalog price.

### 5.4 Lifecycle

| From | Action | To | Rules |
| --- | --- | --- | --- |
| none | Create (from deal) | `DRAFT` v1 | Deal locked, in scope, open, not archived, no version yet. Number allocated (5.5). Prefill: one line from the deal's catalog link (name, description, includes from `snapshot`; quantity 1; `unitPrice = deal.amount`, `vatMode = deal.vatMode`; no line and an empty items list is not allowed, so a deal with no link and no amount gets one custom line named after the deal title with price 0), currency and billing interval from the deal, `validUntil = today + validityDays`, `terms` from settings, `attentionName` from the deal's primary contact (name only, when the creator may see that contact; else null) |
| `DRAFT` | Edit | `DRAFT` | `If-Match`; not sending; lines replaced as a whole; totals and rate recomputed |
| `DRAFT` | Delete | gone | `QUOTATIONS.delete`; not sending. Version 1 deleted: the number is not reused (gaps allowed, decision 1). A revision deleted: the previous version keeps its status |
| `DRAFT` | Send / Mark as sent | `SENT` | 5.5. Older `SENT` versions of the deal become `SUPERSEDED` (`supersededAt`) in the same transaction |
| `SENT` | Send again | `SENT` | Same stored PDF, new email; `sentAt` unchanged; audited |
| `SENT` | Accept | `ACCEPTED` | Not past `validUntil`; deal open; no other `ACCEPTED` (partial unique index backs it). Deal moves to Awaiting Payment (5.8, decision 3). Open `DRAFT` of the deal stays and can be deleted, not sent |
| `SENT` | Reject | `REJECTED` | Optional note |
| `SENT` | Expiry job | `EXPIRED` | 5.6 |
| `SENT` | Newer version sent | `SUPERSEDED` | System, in the send transaction |
| `REJECTED`, `EXPIRED` (latest), `SENT` (latest) | Revise | new `DRAFT` v(n+1) | No `DRAFT`, no `ACCEPTED` on the deal; deal open. Copies every line (catalog copies kept as they were, not refreshed), currency, interval, attention, terms; current VAT rate; `validUntil = max(old, today + validityDays)` if old is past, else the old date; `revisedFromId` set |
| `ACCEPTED`, `SUPERSEDED` | anything | none | End states in 19 |

Only one version per deal can be `ACCEPTED` and only one can be `DRAFT` (partial unique indexes). Sent and later versions never change content (trigger).

### 5.5 Transactions, numbering and sending

One transaction per write with `DEFAULT_TX_OPTIONS`, one retry on deadlock, audit inside it. Lock order: deal (`FOR NO KEY UPDATE`, through `DealsService.lockForQuotation`), then the quotation rows of that deal (`FOR UPDATE`, ordered by version), then catalog rows (`FOR SHARE`, through `lockPickable`, services then packages in id order), then `NumberSequence`. Every quotation write locks the deal first, so two writes on one deal serialise.

**Numbering.** On create only. `period` = the company-time year of now. `INSERT INTO "NumberSequence" (…, "nextValue") VALUES (…, 2) ON CONFLICT ("companyId","type","period") DO UPDATE SET "nextValue" = "NumberSequence"."nextValue" + 1 RETURNING "nextValue" - 1`. The number is `formatNumber(settings.prefix, period, value)`. A prefix change applies to the next number. A P2002 on `(companyId, number, version)` (a prefix changed back to one already used this year with the same value) is retried once with the next value, then 409.

**Send** (`POST /quotations/:id/send`), in three steps so no email is sent from inside a transaction:

1. Transaction A: lock the deal and the quotation; check `If-Match`, status (`DRAFT`, or `SENT` for send again), lease free (`sendStartedAt` null or older than `QUOTATION_SEND_LEASE_MS` = 5 min), the 4.5 rules, the recipients against `emailOptions`. For a `DRAFT`: recompute totals at the current rate and write them with `sendStartedAt = now`. For send again (`SENT`): nothing is written (content is frozen and the `Quotation_status_fields` CHECK keeps `sendStartedAt` null), so two resends at the same moment may both go out. Commit.
2. Outside a transaction: build the `SalesDocument` (with `COMPANY_PROFILE`, the logo bytes from `SettingsService.logoBytes`, which returns null on any problem (5.12), the account's name and the attention name), render the PDF, `FileCleanupService.expect(key)`, `storage.save(key)`, then `MailService.send` with the PDF attached, `replyTo` the sender's login email, `bcc` the sender when `copyMe`. Send again skips the render and save and attaches the stored PDF.
3. Success: transaction B: lock again; still the same lease; `settleWithin(key)`; set `SENT`, `sentAt`, `sentById`, `sentByEmail = true`, `pdfStorageKey`, `sendStartedAt = null`; supersede older `SENT` versions; audit; log an `EMAIL` activity on the deal through `ActivitiesService.addWithin` when the sender has `ACTIVITIES.create` and may edit the deal (subject "Quotation QT-2026-0001 v1 sent", body names the contacts; skipped otherwise, the quotation keeps the record). Failure at step 2: transaction B': clear the lease, leave `DRAFT`; `claim` and `remove` the PDF content; 503 or 502 as in 4.5.

A crash between the email and transaction B leaves a `DRAFT` with an expired lease: the client may have the email while the app does not show it sent. Sending again may then send a second email. This is accepted, as for reminder emails (at least once), and listed in 9.

**Mark as sent**: steps 1 and 3 without the email (`sentByEmail = false`), the PDF still rendered and stored so the version keeps exactly what was issued. No activity.

**PDF download**: `DRAFT` renders on the fly with a "DRAFT" watermark and no storage; any other status streams the stored file (`StorageProvider.open`) after the scope check. `Content-Type: application/pdf`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. The download is logged with ids only, not audited (9 "Picked here").

### 5.6 Expiry job

`QuotationExpiryService`: an `unref`'d timer (first run 30 s after start, then every `QUOTATION_EXPIRY_INTERVAL_MS` = 1 hour), one run at a time, not started in tests, stopped on shutdown, like `FileCleanupService`. Each run, per company: take up to 200 `SENT` rows with `validUntil < company today` `FOR UPDATE SKIP LOCKED`, set `EXPIRED` and `expiredAt`, one audit row each (`quotation.expired`, actor null), in one short transaction per batch. Idempotent. Accept, send and mark-sent check `validUntil` themselves, so a late run never lets an expired quotation be accepted. Logs carry counts and ids only.

### 5.7 Reminders

Two subjects, one resolver each in `quotations/`, registered with `ReminderRegistry`; the engine never reads `Quotation`.

| | `QUOTATION_EXPIRY` | `QUOTATION_NO_RESPONSE` |
| --- | --- | --- |
| Anchor (`PlanFacts.dueAt`) | `validUntil` (start of that day, company time) | `sentAt` |
| `hasOwnTime` | false (day rules only) | false |
| `minOffsetDays` | none (−30 to 30) | 1 |
| Open ids | `SENT`, deal not archived and not Won or Lost | same |
| Recipient roles | `OWNER` (deal owner), `REPORTING_MANAGER` (the owner's manager) | same |
| Change feed | `Quotation.updatedAt ≥ since`, plus quotations whose deal's `updatedAt ≥ since` (a reassignment changes the owner) | same |
| Send-time check | status still `SENT` (else `SUBJECT_CLOSED`); deal archived (`RECORD_ARCHIVED`); the recipient still the owner or that owner's manager (`STALE`); recipient may see the quotation (`QUOTATIONS.view` and scope on the deal owner, as that user through `Recipient.access`; else `NO_ACCESS`) | same |
| Message (in-app and email) | Title "Quotation expires in 2 days" / "today"; line "QT-2026-0001 v1 · <deal title> · AED 5,250.00"; link `/quotations/<id>` | Title "No answer on a quotation"; line "QT-2026-0001 v1 · <deal title> · sent 3 days ago"; same link |

A recipient who may not see the quotation gets nothing (skipped as `NO_ACCESS`), so messages never name a quotation the recipient cannot open. No contact names, emails or amounts other than the total go into messages; logs carry ids and counts.

**Default rules** (migration 3 for existing companies, `seedReminderRules` for new ones), editable under Settings > Reminders:

| Subject | When | Channels | To | Grouped | On |
| --- | --- | --- | --- | --- | --- |
| `QUOTATION_EXPIRY` | 2 days before, 08:30 | In app, email | Owner | yes | yes |
| `QUOTATION_NO_RESPONSE` | 3 days after sending, 08:30 | In app, email | Owner | yes | yes |

Days off come from `FOLLOW_UP_PLAN` as for follow-ups (a day after the anchor that is a day off moves to the next working day). Client-facing reminders are not part of 19.

### 5.8 Deals and contacts (changes)

- `DealsService.lockForQuotation(tx, user, dealId)`: `FOR NO KEY UPDATE` on the deal within the company and the reader's `DEALS` scope when called for create; returns `{ id, title, ownerId, accountId, accountName, stageType, archived, currency, billingInterval, amount, vatMode, serviceId, packageId, primaryContactId }`; 404 otherwise. A second form `lockForQuotationWrite(tx, companyId, dealId)` locks without the `DEALS` scope check, for writes on an existing quotation (whose scope is checked on `QUOTATIONS`).
- `DealsService.moveToAwaitingPayment(tx, companyId, actorId, dealId)`: when the deal's stage is `OPEN` and not already `AWAITING_PAYMENT`, moves it to its pipeline's `AWAITING_PAYMENT` stage (by `systemKey`), writes `DealStageHistory` and a `deal.updated` audit row, bumps `updatedAt`. No-op when already there. Won or Lost never reaches it (accept refuses first). It runs inside the accept transaction, so an accepted quotation never leaves its deal behind (decision 3). It does not require `DEALS.edit` from the accepter: the move is a consequence of the acceptance, which needs `QUOTATIONS.edit` and scope.
- `DealsService.undoFacts`: `_count.quotations` joins `otherRecords` (the comment in the code already reserves this), so undoing a conversion is refused while the deal has a quotation. "Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`."
- `ContactsService.emailOptions(user, accountId)` as in 5.1. Contacts with no `CONTACTS.view` give an empty list.

### 5.9 Invariants that apply (architecture.md)

- "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals." No DTO has a total, net or VAT field; previews come from the server.
- "Only one quotation version per deal can be `ACCEPTED`; sent/accepted versions are immutable (revise = new version)." Partial unique index, trigger, and the service rules of 5.4.
- "Money uses `Decimal`, never floats."
- "Every service method that touches owned records takes the current user and applies company + permission scope …" Scope is `QUOTATIONS` on the deal owner (5.2).
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`." Quotations have no owner column; they follow the deal.
- "Document numbering uses a `NumberSequence` per type (quotation, proforma) with company-configurable prefix; never derived from row counts."
- "Document types are data + renderer. Quotation and proforma share a line-item shape and PDF renderer." `SalesDocument` and `PdfService` are shared.
- "Reminder subjects are plug-ins. A new reminder type = one subject enum value + one resolver class registered with the reminders module."
- "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send. The dispatcher has no current user, so each recipient is loaded and checked as that user …"
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it." Applied to quotation PDFs.
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion …" Only drafts may be deleted.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Deal writes through `DealsService`; catalog through `CatalogService`; storage checks through `StoredContentRegistry`.
- "Controllers contain no Prisma calls and no business logic." / "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." / "Every RTK Query mutation defines correct `invalidatesTags`." / "No hardcoded hex values or raw Tailwind colors."
- "Settings via `Setting` JSON keys for company-level options (VAT rate, currency, numbering formats, bank details, email sender)."

**Events.** None emitted or consumed in 19 (decision 3). Feature 21 decides whether `quotation.accepted` is emitted for onboarding.

### 5.10 Audit

`AuditEntity.QUOTATION`. Actions (all match `^[a-z]+\.[a-z_]+$`), added to `AUDIT_FIELD_ALLOW_LIST`:

| Action | Payload |
| --- | --- |
| `quotation.created` | `after`: number, version, currency, billingInterval, validUntil, total, lines (`{ kind, catalogId, name, quantity, unitPrice, vatMode, discount }[]`), revisedFromId |
| `quotation.updated` | changed ones of: currency, billingInterval, validUntil, attentionName, terms, lines, total |
| `quotation.deleted` | `before`: number, version, total |
| `quotation.sent` | `after`: byEmail, contactIds (ids, never addresses), resend, total, vatRate |
| `quotation.accepted`, `quotation.rejected` | `after`: note |
| `quotation.expired`, `quotation.superseded` | none (actor null for expired; the sender for superseded) |
| `setting.updated` (existing) | allow list gains the `QUOTATIONS` fields, the `COMPANY_PROFILE` fields, `vatRate` and `logo` (`{ contentType, byteSize, width, height } \| null`; never the storage key or the original file name) |
| `deal.updated` (existing) | the stage move on accept, as `moveStage` writes it |

Server logs carry ids, counts and statuses only: never a contact name, email address, deal title or message text.

### 5.11 Constants (`common/constants.ts`)

`QUOTATION_ITEMS_MAX = 50`, `QUOTATION_ITEM_NAME_MAX = 200`, `QUOTATION_ITEM_DESCRIPTION_MAX = 1000`, `QUOTATION_TERMS_MAX = 5000`, `QUOTATION_SEND_TO_MAX = 5`, `QUOTATION_EMAIL_SUBJECT_MAX = 200`, `QUOTATION_EMAIL_MESSAGE_MAX = 5000`, `QUOTATION_SEND_LEASE_MS = 300_000`, `QUOTATION_EXPIRY_INTERVAL_MS = 3_600_000`, `QUOTATION_EXPIRY_FIRST_RUN_MS = 30_000`, `QUOTATION_EXPIRY_BATCH = 200`, `QUOTATION_LIST_MAX_LIMIT = 100`, `QUANTITY_PATTERN`, `COMPANY_LOGO_MAX_BYTES = 1 * 1024 * 1024`, `COMPANY_LOGO_MAX_PIXELS = 4000`, `PDF_LOGO_BOX = { width: 160, height: 60 }` (points). Defaults for the settings live in `settings/quotation-settings.ts`. The client mirrors the length limits in `lib/constants.ts`.

### 5.12 Company logo (developer decision 2, 2026-12-19)

- **Permission.** `SETTINGS.configure` on all three logo routes, the same as the rest of Settings > Company (Super Admin by default). Nobody else can read the stored image through the API; it reaches others only inside quotation PDFs.
- **Allowed files.** PNG and JPEG only, because pdfkit cannot embed SVG or WebP. At most `COMPANY_LOGO_MAX_BYTES` (1 MB) and `COMPANY_LOGO_MAX_PIXELS` (4000) on each side. Checked in this order, before anything is stored:
  1. Size: the interceptor limit (one byte above the maximum, as attachments do) and the service check give 413.
  2. Real bytes: `detectFileType(originalName, buffer)` from `common/file-type.ts` (the attachments table: the extension must be `png`, `jpg` or `jpeg` **and** the magic bytes must match it); any other detected type, including WebP or PDF, is refused with "Use a PNG or JPEG image". The browser's content type is never trusted.
  3. Dimensions from the header (`common/image-size.ts`): over 4000 on either side, or no readable header, is refused.
  4. `PdfService.checkLogo(buffer)`: draws the image into a throwaway pdfkit document inside try/catch (`openImage` is not in `@types/pdfkit`, so `image()` is used). If pdfkit throws (a PNG variant or JPEG it cannot read), the upload is refused, so a logo that is stored is one the renderer could draw at upload time.
- **Upload and replace** (`SettingsService.uploadLogo`), the attachments upload flow step by step:
  1. All checks above.
  2. `storageKey = branding/{companyId}/logo/{uuid}.{png|jpg}`; `FileCleanupService.expect(storageKey)`.
  3. `storage.save(storageKey, buffer, contentType)` with no transaction open; a failure is logged with the company id only and gives 500.
  4. One transaction: `lockCompany`; read the current `COMPANY_BRANDING` row; write the new logo value; `settleWithin(tx, storageKey)` (false: 500, as attachments); when a previous logo existed, `dueNowWithin(tx, oldKey)` so the old content is removed by the job; audit `setting.updated` with `logo` before and after.
  5. Any failure after step 2: `claim` then `remove` the new key, as `settleFailedUpload` does (if the transaction committed and only the answer was lost, the saved logo is returned instead).
  The shared steps are reused, not copied: `attachments.service.ts`'s `settleFailedUpload` logic moves into a small helper `storage/settle-upload.ts` (`settleFailedUpload(cleanup, storageKey, findSaved)`) that both services call; `backend-api` keeps attachment behaviour unchanged and its specs passing.
- **Remove** (`DELETE /settings/company/logo`): one transaction: `lockCompany`, set `logo: null`, `dueNowWithin(tx, oldKey)`, audit. No logo: 200, unchanged (idempotent).
- **Two people with `SETTINGS.configure` at once.** `lockCompany` serialises the writes; the last one wins and every replaced key is handed to the clean-up job, so no content is left behind.
- **Clean-up safety.** Settings registers a check with `StoredContentRegistry` (5.1): a key equal to the stored logo's key is in use, so the clean-up job keeps it.
- **Preview** (`GET /settings/company/logo`): `SettingsService.openLogo` streams the stored file with the stored content type, after the guard; 404 when there is none or the content is missing.
- **In the PDF.** `SettingsService.logoBytes(companyId)` reads the branding row, opens the key through `StorageProvider.open` and reads at most `COMPANY_LOGO_MAX_BYTES`. It never throws: a missing row, a parse error, `StorageFileMissingError` or any read error returns null and logs `[settings:logoBytes] logo skipped company=<id> reason=<code>` (no key, no file name). `PdfService` draws the logo top left, fitted into `PDF_LOGO_BOX` (160 x 60 pt, aspect kept), with the company details to its right; the draw is inside try/catch and on failure the header is rendered without the logo (text only, as with no logo) and the renderer logs `[pdf:render] logo skipped`. **A missing or unreadable logo never fails a send, a mark-as-sent or a download.**
- **Sent PDFs keep their logo.** A sent version's PDF is stored, so replacing or removing the logo later changes only drafts and versions sent afterwards.

## 6. Frontend contract

Paths are `client/src/...`. Primitives needed are installed: `table`, `dialog`, `sheet`, `alert-dialog`, `dropdown-menu`, `combobox`, `card`, `checkbox`, `input`, `input-group`, `textarea`, `select`, `switch`, `badge`, `tabs`, `skeleton`, `alert`, `separator`, `tooltip`, `sonner`. Nothing new to install. No status tokens exist, so statuses use Badge variants plus an icon and text (ui-tokens "Business status tokens"). No `dark:` classes, no raw colours, `components/ui` untouched.

### 6.1 RTK Query: `store/api/quotationsApi.ts`

| Endpoint | Tags |
| --- | --- |
| `listQuotations(params)` | provides `Quotation` `LIST` and each id |
| `listDealQuotations(dealId)` | provides `{ Quotation, id: "DEAL-<dealId>" }` and each id |
| `getQuotation(id)` | provides `Quotation` id |
| `previewQuotationTotals(body)` | POST `query`, no tags, `keepUnusedDataFor: 30` |
| `quotationSendOptions(id)` | provides `{ Quotation, id: "SEND-<id>" }`; `refetchOnMountOrArgChange: true` |
| `createQuotation(dealId)` | invalidates `Quotation` `LIST`, `DEAL-<dealId>`, `Service` `LIST`, `ServicePackage` `LIST` (usage counts) |
| `updateQuotation({ id, version, body })` | invalidates the id, `LIST`, `DEAL-<dealId>`, `Service` `LIST`, `ServicePackage` `LIST` |
| `deleteQuotation({ id, dealId })` | same as update |
| `reviseQuotation({ id, dealId })` | the id, `LIST`, `DEAL-<dealId>`, `Service` `LIST`, `ServicePackage` `LIST` |
| `sendQuotation`, `markQuotationSent` | the id, `LIST`, `DEAL-<dealId>`, `{ Activity, id: "DEAL-<dealId>" }` (the timeline tag `activitiesApi` uses; `docs-keeper` confirms the id format), `Notification` |
| `decideQuotation({ id, dealId, status, note })` | the id, `LIST`, `DEAL-<dealId>`, `{ Deal, id: dealId }`, `{ Deal, id: "LIST" }`, `DealStageHistory`, `Dashboard` |
| `getQuotationSettings()` / `saveQuotationSettings` | provides / invalidates `{ Setting, id: "QUOTATIONS" }` |

`settingsApi.ts` gains `getCompanySettings` / `saveCompanySettings` (provides / invalidates `{ Setting, id: "COMPANY" }` and `{ Setting, id: "VAT" }`; the VAT tag refreshes `catalogOptions`, which already provides it), and for the logo: `uploadCompanyLogo(file)` (a `FormData` mutation through `uploadAwareFetch` with progress, the same pattern as `attachmentsApi.uploadFile`), `removeCompanyLogo()`, both invalidating `{ Setting, id: "COMPANY" }` and `{ Setting, id: "LOGO" }`; and `companyLogo(uploadedAt)` (a query that returns an object URL through a blob response handler, the `fileResponseHandler` pattern of `attachmentsApi.openFile`; provides `{ Setting, id: "LOGO" }`; the component revokes the URL when it changes or unmounts). `catalogApi.ts`: no new endpoint; `CatalogOption` type gains `description` and `lines`. `remindersApi.ts`: unchanged (subjects come from the server list).

### 6.2 Navigation and pages

- `NAV_ITEMS` gains **Quotations** (`/quotations`, after Deals, an icon from `@hugeicons/core-free-icons` such as `Invoice03Icon`, a `tone` from the existing set), `requires: { module: "QUOTATIONS", action: "view" }`. On phones it is in the Menu drawer. `PAGE_META` "Quotations".
- `SETTINGS_ITEMS` gains **Quotations** (`/settings/quotations`, `QUOTATIONS configure`) after Packages, and **Company** (`/settings/company`, `SETTINGS configure`) before Currencies.
- `app/(protected)/quotations/page.tsx`: `PermissionGate module="QUOTATIONS" action="view"` with `AccessDenied`, then `QuotationsManagement`.
- `app/(protected)/quotations/[id]/page.tsx`: `QuotationDetailView`.
- `app/(protected)/settings/quotations/page.tsx` and `settings/company/page.tsx`: gate, one `ContentSurface`, the form.
- Deal detail: `DealDetailView` gains a **Quotations** tab between Overview and Activity, shown with `QUOTATIONS view` (ui-rules "Deal and client detail pages use Tabs: Overview, Quotations, …").
- Roles matrix text for `QUOTATIONS`: "Quotations on deals. Scope follows the deal's owner. Send emails them; Configure sets numbering, validity and default texts."
- `lib/quotations.ts`: `STATUS_LABEL` (Draft, Sent, Accepted, Rejected, Expired, Replaced), `STATUS_BADGE` (variant and Hugeicon per status: Draft `outline`; Sent `secondary`; Accepted `default`; Rejected `destructive`; Expired `outline` with a clock icon; Replaced `outline` muted), `versionLabel(number, version)` ("QT-2026-0001 v2").

### 6.3 `/quotations` list (`components/quotations/`)

`QuotationsManagement` follows `ListPageLayout` (Companies list pattern): toolbar left search ("Search number, deal or company"), refresh, Filters, Columns; no primary action (quotations start from a deal). Filters (`MultiFilterSelect`): Status, Assigned to (`OwnerFilterSelect`, default the current user for Own scope, "All in scope" otherwise), Expiring (single choice: any, within 7 days, within 30 days), and the view switch **Versions: Latest / All**. URL holds the state.

`QuotationTable` columns: Number (`versionLabel`, link to `/quotations/<id>`, `font-medium tabular-nums`), Status (`DocumentStatusBadge`), Deal (title, linked when `canOpen`; company name muted under it), Total (`MoneyValue` with period suffix, right-aligned), Valid until (date; "in 2 days" muted when SENT and within 7 days, with a clock icon and text when expired), Sent (date or "Not sent"), Assigned to. Sortable: Number, Valid until, Sent, Created.

States: skeleton rows `h-10` (`aria-label="Loading quotations"`); empty "No quotations yet. Create one from a deal's Quotations tab."; empty with filters "No quotations match these filters" with Clear filters; error alert with Retry; the could-not-be-refreshed alert above stale rows.

### 6.4 Quotation page and editor

`QuotationDetailView`: `BackButton` ("Quotations", or "Deal" when opened from a deal; `useListReturnUrl`), then a header `ContentSurface`: `versionLabel` as the `h2`, `DocumentStatusBadge`, deal title (link when `canOpen`) and company, totals summary (`MoneyValue` total with period), and actions by `actions`: **Send** (solid primary), **Download PDF** (outline), and a menu with Mark as sent, Accept, Reject, Revise, Delete draft. A non-latest version shows an info `Alert` "This is version 1. Version 3 is the latest" with a link. A version with `sending` shows "Sending…" and disables actions; it polls `getQuotation` every 5 s while sending.

Below, one `ContentSurface`:

- **DRAFT with `edit`**: `QuotationEditor`.
- **Otherwise**: `QuotationReadOnly` (the same layout as the editor without inputs) plus a small **Status** list: Created by, Sent (by, date, "by email" or "marked as sent"), Accepted / Rejected (by, date, note), Expired, Replaced.

**`QuotationEditor`** (one form, `react-hook-form` + `zod`, edit sends only changed fields; `items` whole when any line changed; `If-Match` from `updatedAt`):

1. **Details** row (`grid gap-4 sm:grid-cols-2 lg:grid-cols-4`): Currency (`Select`, active currencies plus the stored one with "(turned off)"), Billing period (`ChoiceButtons` One time / Monthly / Quarterly / Yearly), Valid until (`DatePicker`, min today), Attention (`Input`, placeholder "Contact name").
2. **Lines**: `LineItemsTable`. Columns: drag handle (`aria-label="Reorder <name>"`, keyboard via dnd-kit `KeyboardSensor`, plus Move up / Move down in the row menu), Item (name; linked lines show the name as text with a muted "Service" or "Package" label and "(archived)" when archived; custom lines an `Input`; a "Description" `Textarea` 2 rows under it, collapsible "Add description"; packages show their `includes` as a muted list with check and x icons), Qty (`Input inputMode="decimal"`, `w-20`), Unit price (`InputGroup` with the currency code, `tabular-nums`), VAT (`VatModeField` compact), Discount (`InputGroup`, placeholder "0"), Total (server figure from the preview, right-aligned `tabular-nums`; muted line under it "Net AED 476.19 · VAT AED 23.81"), row menu (Move up, Move down, Remove). Below `md`, each line is a stacked block with labels. Max 50 lines: "Add" disabled with the hint "Up to 50 lines".
   - Buttons under the table: **Add service** (`Combobox` over `catalogOptions().services`, search by name and code, price for the current period muted in each option), **Add package** (opens `PackagePickerDialog`), **Add custom line**. The two catalog buttons are shown only inside `PermissionGate module="CATALOG" action="view"`.
   - **Fill rule** (form only): a picked item takes its price for the quotation's billing period in the quotation's currency (amount and VAT option), quantity 1, its description; without such a price the price stays empty with the hint "No catalog price for this period. Enter the price". Changing the billing period later never refills existing lines.
3. **Totals**: `QuotationTotals` on the right (`lg` up), under the lines on phones: Subtotal (net), Discounts (only when every line has the same VAT option), VAT 5%, **Total** (`text-2xl font-semibold tabular-nums`), with the period ("per month") muted. Figures from `previewQuotationTotals` via `useQuotationTotals` (300 ms debounce, skips invalid lines, keeps the last figures at reduced opacity while working, `aria-live="polite"`, "Totals could not be worked out" on error; Save stays allowed). The saved quotation's own totals show when nothing changed.
4. **Terms**: `Textarea` 6 rows, prefilled from settings.
5. Sticky footer on phones / bottom right on desktop: **Discard changes** (outline, only when dirty) and the solid **Save draft**. Leaving with unsaved changes uses `UnsavedChangesDialog`. A 412 shows "This quotation was just changed" with **Reload** above the footer; field errors go to their field or line (`role="alert"`).

**`PackagePickerDialog`** (`Dialog`, `ScrollDialogContent`, wide): **`PackageComparison`**, a row of **`PackageCard`**s (one per active package, in catalog order; `grid gap-4 md:grid-cols-2 xl:grid-cols-3`): name, tagline muted, price for the current period (`CatalogPrices` style, "Price on request" when none), then the service list with a check icon (included) or an x icon and muted text (not included), each with its note. Each card has an outline **Add to quotation** button. Cards are `Card` with generated spacing, no nested cards. Empty: "No packages yet" (link to Settings > Packages only with `CATALOG create`).

### 6.5 Deal: Quotations tab

`DealQuotationsTab` in one `ContentSurface`: when the deal has none and `canCreate`, an empty state "No quotation yet." with the solid **Create quotation** (creates, then navigates to the editor); without `canCreate`, the reason as muted text ("The deal is closed", "Unarchive the deal first", or nothing for no permission). Otherwise a dense list of versions (newest first): `versionLabel`, `DocumentStatusBadge`, total with period, valid until, sent date, row link to `/quotations/<id>`; the latest row's actions (Send, Revise, Download) as outline buttons on desktop and a menu on phones. Loading skeleton (3 rows), error alert with Retry.

### 6.6 Dialogs

| Component | Content |
| --- | --- |
| `SendQuotationDialog` | `Dialog`. Loads `quotationSendOptions`. **To**: checkboxes of contacts (name, email muted, "Primary" / "Billing" badges), default the primary contact; up to 5. **Subject** `Input` and **Message** `Textarea` 8 rows, prefilled. **Send me a copy** `Checkbox` with the sender's email. The PDF shows as a non-removable row "QT-2026-0001-v1.pdf". Footer: Cancel, solid **Send**. `mailConfigured = false`: an info `Alert` "Email is not set up. Download the PDF and send it yourself, then use Mark as sent", with Download PDF and Mark as sent buttons instead of Send. No contacts: "No contact with an email that you can see on <company>. Add one on the company page or ask its owner." 503/502 errors show in an alert inside the dialog, which stays open. Success: toast "Quotation sent" |
| `MarkSentDialog` | `AlertDialog`: "Mark QT-2026-0001 v1 as sent?" / "Use this when you sent the PDF yourself. The quotation can't be changed afterwards; revise it to make changes." Cancel, **Mark as sent** |
| `DecideQuotationDialog` | `Dialog`, mode Accept or Reject. Accept: "Mark QT-2026-0001 v1 as accepted?" / "The deal moves to Awaiting Payment. Other versions can no longer be accepted. This can't be undone." Reject: "Mark as rejected?" with **Note** `Textarea` (optional, "What did the client say?"). Confirm buttons **Accept** (solid) / **Reject** (destructive) |
| `DeleteQuotationDialog` | `AlertDialog`: "Delete this draft?" / "This can't be undone. The number is not reused." Destructive **Delete** |
| Revise | No dialog: **Revise** creates v(n+1) and opens it; toast "Version 3 created" |

All dialogs use `useExitableDialog`, reset on close, disable their confirm while saving, and show 409 / 412 messages inside the dialog with Reload where it applies.

### 6.7 Settings pages

- **Settings > Quotations** (`QuotationSettingsForm`, `SettingRow`s): Number prefix (`Input`, upper case, with a muted preview "Next number: QT-2026-0004"), Valid for (`Input` number + "days"), Default terms (`Textarea`), Email subject and Email message (with a muted line listing the placeholders `{number}`, `{company}`, `{name}`, `{validUntil}`, `{sender}`). Save / Discard; 409 with Reload. Read-only for anyone without configure is not needed (the page needs configure).
- **Settings > Company** (`CompanySettingsForm`): Legal name, Address (up to 4 lines), TRN, Phone (`PhoneInput`), Email, Website, and **VAT rate** (`InputGroup` with "%", hint "Used for new quotations and deal values. Sent quotations keep the rate they were sent with."). A muted note: "Printed on quotations."
- **`CompanyLogoField`** at the top of the Company form, its own `SettingRow` "Logo" (saved on its own, not with the form's Save): a preview box (`rounded-md border bg-muted/40`, fixed `h-16 w-40`, the image `object-contain`, `alt="Company logo"`) or "No logo" muted; hint "PNG or JPEG, up to 1 MB. Shown at the top of quotations, up to 160 x 60.". Buttons: **Upload logo** / **Replace** (outline, a visually hidden `input type="file" accept="image/png,image/jpeg"` behind it) and **Remove** (ghost, destructive text) with an `AlertDialog` "Remove the logo?" / "New quotations will show your company name only. Sent quotations keep theirs.". The client checks type and size first for a quick message ("Use a PNG or JPEG image", "The logo must be 1 MB or smaller"), but the server decides. While uploading: a `Progress` bar and disabled buttons. Errors show under the field with `role="alert"`; success is a toast "Logo saved" / "Logo removed". Loading: `Skeleton h-16 w-40`; preview failed: "The logo could not be shown" with Retry.
- **Settings > Reminders**: `lib/reminders.ts` gains the two subjects (labels "Quotations about to expire", "Quotations with no answer"; hints "Counted from the valid-until date" / "Counted from the day it was sent") and the role label for `OWNER` ("The person the deal is assigned to"). `ReminderRuleDialog` hides "minutes before" for subjects without their own time (already driven by the server's subject facts; `frontend-ui` confirms) and limits "after" for no-response to 1 day or more.
- **Settings > Services / Packages**: the In use column adds "2 quotations".

### 6.8 States and access summary

- Every list and page: loading `Skeleton`, empty, error with Retry, could-not-be-refreshed alert.
- `PermissionGate` on: Quotations nav item, page and deal tab (`QUOTATIONS view`); Add service / Add package (`CATALOG view`); settings pages. Buttons follow `actions` from the server, never client-side permission maths. The logo field lives on a page that already requires `SETTINGS configure`.
- `DocumentStatusBadge` always pairs colour with text, and Expired with an icon (ui-rules).
- Money only through `MoneyValue` / `formatMoney`; no client arithmetic on amounts.

### 6.9 Types

`client/src/types/index.ts` mirrors 4.3.

## 7. Tests

Lean testing (developer decision): pure unit specs, the orchestrator's rolled-back run on the dev DB, then the developer's manual test. The build plan names no test for 19, so the manual test below is this plan's own.

**Unit specs**

- `quotations/quotation-totals.spec.ts`: one `ADDED` line 1 × 500 at 5% → 500.00 / 25.00 / 525.00; `INCLUDED` 1 × 500 → 476.19 / 23.81 / 500.00; quantity 2.5 × 199.99 rounds half-up before the discount; discount equal to gross gives 0 / 0 / 0; discount above gross refused; mixed modes sum nets and VATs and `total = subtotal + vatAmount` always; JPY lines have no decimals; 50 lines of `9999999.99` keep every digit (no float drift); rate 0.
- `quotations/quotation-status.spec.ts`: every row of the 5.4 table, allowed and refused; `actions` per status for Admin, Manager, Sales and a custom role without `delete`; accept refused past `validUntil` (company today in Asia/Dubai around midnight) and when another version is accepted; revise only on the latest.
- `quotations/quotation-number.spec.ts`: `QT-2026-0001`, `QT-2026-9999`, `QT-2026-10000`; prefix change; year from company time on 31 December 23:30 Dubai.
- `quotations/quotation-reminders.resolver.spec.ts`: plan facts for both subjects (anchors, recipients `OWNER` and `REPORTING_MANAGER`); check skips `SUBJECT_CLOSED` (accepted, rejected, expired, superseded), `RECORD_ARCHIVED`, `STALE` (deal reassigned), `NO_ACCESS` (recipient's scope); message has no contact data.
- `reminders/reminder-plan.spec.ts` (extended): subject link and where for the new subjects; `assertRuleFields` refuses `offsetDays` 0 for no-response.
- `pdf/pdf.service.spec.ts`: a buffer starting with `%PDF-`; draft watermark present only for drafts; a 50-line document breaks pages and repeats the table header; text is extracted with pdfkit's own output only (no new package).
- `mail/templates/quotation.template.spec.ts`: placeholders filled; HTML escapes `<script>` and `&`; line breaks kept.
- `settings/quotation-settings.spec.ts`, `settings/company-profile.spec.ts`: parsers and defaults; invalid prefix, TRN, validity.
- `audit.spec.ts`: the seven quotation actions and their allow lists; setting fields.
- `storage/stored-content.registry.spec.ts`: a key used by a quotation, or by the company logo, is kept by the clean-up job.
- `common/file-type.spec.ts` (moved with the code, plus logo cases): `logo.png` with PNG bytes accepted; `logo.png` with JPEG bytes, `logo.jpg` with PNG bytes, a WebP or SVG renamed `.png`, a PDF renamed `.jpg`: refused.
- `common/image-size.spec.ts`: width and height from a PNG `IHDR` and from baseline and progressive JPEG `SOF` markers; a truncated header gives null.
- `pdf/pdf.service.spec.ts` (logo cases): `checkLogo` accepts a small PNG with transparency and a JPEG, refuses corrupt bytes; `renderSalesDocument` with a logo, with `logo: null`, and with corrupt logo bytes all return a valid PDF (the corrupt case logs "logo skipped" and does not throw).
- `settings/branding.spec.ts`: `parseBrandingSetting` (missing row, null logo, bad values); `logoBytes` returns null without throwing for a missing row, `StorageFileMissingError` and a read error.
- `storage/settle-upload.spec.ts`: the moved helper keeps the attachment cases (claimed: content removed; not claimed and row saved: saved result returned).
- DTO spec: name refused on catalog lines; quantity and amount patterns.

**Rolled back on the dev DB (orchestrator)**: the three migrations, every CHECK, both partial unique indexes and both triggers (edit a sent line, change a sent total, move ACCEPTED back, delete a sent row: all refused); numbering under two concurrent creates on different deals (no duplicate); create, edit with a stale `If-Match` (412), send with a fake mailer (status, PDF stored and readable, older SENT superseded, activity written), mail failure (stays DRAFT, lease cleared, content claimed), mark as sent, accept (deal in Awaiting Payment with one history row), second accept on another version (409), expiry job twice (one audit row each), reminder planning for both subjects and a reassigned deal re-planned to the new owner, undo conversion refused for a deal with a quotation, catalog delete refused with "on 1 quotation", another tenant's ids give 404; logo upload, replace (the old key gets a due `FileCleanup` row and the job removes its content), remove, a failed storage write (no setting change, content claimed), and a send with the logo content deleted from disk (the PDF renders without it, the send succeeds); row counts unchanged afterwards.

**Guard and scope (deferred to the combined test pass, listed here as the contract):** every route per built-in role: Super Admin and Admin all; Manager only quotations of team-owned deals, `DELETE` 403; Sales only own deals' quotations, `DELETE` 403, `/settings/quotations` 403; Service staff 403 everywhere; a custom role with `QUOTATIONS` Company and `DEALS` Own can read but not create on another owner's deal (404 "Deal not found"); a role without `CATALOG.view` adding a catalog line gets 403 and can add a custom line; `/settings/company` and the three logo routes 403 for Admin, Manager, Sales and Service staff (no `SETTINGS.configure`), allowed for Super Admin. Reminder recipients without access are skipped.

**Manual (developer)**

1. As Super Admin, open Settings > Company: enter the legal name, address, TRN and phone; set the VAT rate to 5. Settings > Quotations shows "Next number: QT-2026-0001".
1a. On Settings > Company, upload a PNG logo (with a transparent background): the preview shows it. Try a 2 MB image ("The logo must be 1 MB or smaller"), a WebP, an SVG, and a text file renamed `logo.png` (each "Use a PNG or JPEG image"). Replace it with a JPEG: the preview changes. Reload: the JPEG is kept.
2. As Sales, open your deal linked to Starter at AED 2,000/m + VAT. Quotations tab → **Create quotation**: the draft has a Starter line at 2,000 with its included services listed, Monthly, valid 30 days from today, the default terms. Totals: Subtotal 2,000.00, VAT 100.00, Total 2,100.00 per month.
3. Add VAT return filing from Add service (price filled for Monthly if it has one; otherwise type 500 "VAT included"). Add a custom line "Backlog bookkeeping 2025", quantity 3, price 750, discount 250. Totals update as you type; the figures match a hand calculation. Save, reload: everything kept.
4. Add package: the Starter / Essential / Premium cards show included and not-included services; add Essential, then remove it.
5. Download PDF: A4, DRAFT watermark, your logo top left with your company details beside it, the client's company and attention name, lines with discounts, VAT 5%, totals, valid-until date and terms. Page 2 appears with many lines and repeats the table header.
6. **Send** to the primary contact with "Send me a copy": the email arrives with the PDF, replies go to your address. Status Sent, number `QT-2026-0001 v1`; the deal's Activity tab shows "Quotation QT-2026-0001 v1 sent". Editing is no longer possible.
7. **Revise**: v2 opens as a draft with the same lines. Change a price, send it: v1 shows "Replaced", v2 "Sent". Try to revise v1: not offered.
8. On v2, **Accept**: status Accepted; the deal's stage is Awaiting Payment with a history row. Revise and Accept are no longer offered on any version.
9. On another deal, send a quotation and **Reject** it with a note; revise it and delete the new draft as Admin. As Sales the Delete option is absent.
10. With SMTP unset in dev: Send shows "Email is not set up"; **Mark as sent** works and the PDF is kept.
10a. Remove the logo: a new draft's PDF shows the text header only; the PDF of the quotation sent in step 6 still has the logo. Upload a logo again, then delete its file from the storage folder by hand (dev only): Download PDF on a draft still works, without the logo.
11. In the database set a sent quotation's `validUntil` to yesterday (dev only) and wait for the hourly job, or restart the server and wait 30 s: it becomes Expired; Accept is refused.
12. Settings > Reminders shows "Quotations about to expire" (2 days before, 08:30) and "Quotations with no answer" (3 days after sending, 08:30). Change the expiry rule to 0 days and check the bell on the valid-until day for a sent quotation.
13. `/quotations`: filter by Sent, search by number, switch Versions to All, sort by Valid until. As Manager you see your team's quotations; as Sales only your own; as Service staff no Quotations item and `/quotations` shows Access denied.
14. Settings > Services: try to delete a service used on a quotation: refused, "on 1 quotation".
15. Undo the conversion of the lead behind a deal with a quotation: refused.
16. Change the VAT rate to 10 in Settings > Company: a new draft uses 10%, the sent quotations still show 5%. Set it back.
17. On a phone (390 px): the list, the editor with stacked lines, the package cards, the send dialog, the deal tab.

## 8. Work split

1. `db-schema`: enums, three models, back-relations, `ReminderEvent.quotationId`, the three migrations with raw SQL and triggers, the default reminder rules (migration 3 and `seed-reminder-rules.ts` per subject), `seed-dev-quotations.ts` (agreeing with `backend-api` on the PDF part, 3), generate the client. Checks `migrate diff` shows only the known raw objects.
2. Then in parallel, against sections 3 to 6:
   - `backend-api`, in this order: constants; `quotation-totals.ts`, `quotation-number.ts`, `quotation-status.ts` with specs; settings parsers, keys and `CompanySettingsController`; `common/file-type.ts` and `common/image-size.ts`, `storage/settle-upload.ts` (attachments moved onto it first, their specs still passing); the logo routes and `SettingsService` logo methods (5.12); `pdf/` module, `SalesDocument`, `checkLogo` and the logo header with its fallback; `MailMessage` extensions and `quotation.template.ts`; `StoredContentRegistry` in storage (attachments register first, behaviour unchanged); catalog changes (`options` fields, `snapshot`, quotation delete message, `usage.quotations`); `DealsService.lockForQuotation`, `lockForQuotationWrite`, `moveToAwaitingPayment`, `undoFacts`; `ContactsService.emailOptions`; `QuotationsService` (create, edit, delete, revise, preview, list, detail, deal list, PDF, send options, send, mark sent, decide); controller; usage counter; `QuotationExpiryService`; reminders changes (switches, `OWNER`, `minOffsetDays`) and both resolvers; audit types and allow lists; specs.
   - `frontend-ui`: types and constants; `quotationsApi.ts`, `settingsApi.ts` and `catalogApi.ts` type changes; `lib/quotations.ts`, `lib/reminders.ts`; `DocumentStatusBadge`; `QuotationsManagement`, `QuotationTable`; `QuotationDetailView`, `QuotationEditor`, `LineItemsTable`, `QuotationTotals`, `useQuotationTotals`, `QuotationReadOnly`; `PackagePickerDialog`, `PackageComparison`, `PackageCard`; the four dialogs; `DealQuotationsTab` and the `DealDetailView` tab; settings forms and pages, `CompanyLogoField` with its upload, preview and remove; navigation, `PAGE_META`, roles matrix text; catalog In use text.
3. `test-writer`: not run (lean testing); the guard and scope list in 7 goes to the combined test pass.
4. Typecheck, lint, build and unit tests on both sides; the orchestrator's rolled-back DB run; the developer's manual test; one `invariant-reviewer` pass (focus: 5.3 money and no client maths, 5.2 scope on every query including the resolvers, 5.4 immutability and the triggers, 5.5 send ordering and the lease, FileCleanup use for PDFs and the logo, the logo byte checks and the PDF fallback, numbering under concurrency, the `CATALOG.view` check on lines, no PII in logs).
5. `docs-keeper`: build plan, tracker, registry (`QuotationTable`, `DocumentStatusBadge`, `QuotationEditor`, `LineItemsTable`, `QuotationTotals`, `useQuotationTotals`, `PackageComparison`, `PackageCard`, `PackagePickerDialog`, `SendQuotationDialog`, `DecideQuotationDialog`, `MarkSentDialog`, `DeleteQuotationDialog`, `DealQuotationsTab`, `QuotationSettingsForm`, `CompanySettingsForm`, `CompanyLogoField`; "Record detail page layout" updated for the deal's Quotations tab; planned `PackageCard` / `PackageComparison` / `QuotationEditor` / `LineItemsTable` / `DocumentStatusBadge` moved to registered). The orchestrator updates `db-schema.md`, `architecture.md`, `project-overview.md` and `library-docs.md` (pdfkit and nodemailer attachment notes) for the conflicts below (including the `COMPANY_BRANDING` shape and the logo upload notes in `library-docs.md`).

**What later features build on**

| Feature | Uses |
| --- | --- |
| 20 Proforma | `PdfService.renderSalesDocument` with a "PROFORMA - NOT A TAX INVOICE" label, `NumberSequence` with `DocumentType.PROFORMA`, the item shape, `MailMessage` attachments, the send lease pattern, `COMPANY_PROFILE` (plus bank details, which 20 adds to the profile) and the logo through `SettingsService.logoBytes` |
| 21 Onboarding | An `ACCEPTED` quotation per deal (partial unique index); the deal already in Awaiting Payment; lines with `serviceId` and the quotation's billing interval and total as the onboarding defaults |
| 26 Dashboard | "My quotes awaiting response" = `SENT` latest versions in scope; expiring soon from `validUntil` |

## 9. Open questions

None open. The four questions of the first version were answered by the developer on 2026-12-19; the answers are under "Picked here" below, marked as developer decisions, and the plan above follows them.

### Picked here

**Developer decisions (2026-12-19)**

1. **Numbering (developer decision, 2026-12-19): `QT-2026-0001`**, as recommended. The prefix is editable in Settings > Quotations (default `QT`), followed by the year and a 4-digit counter that restarts at 0001 each January (in company time). The number is given when the quotation is created; all versions share it and show as `QT-2026-0001 v2`. A deleted draft's number is not reused, so gaps are allowed. Planned in 3 (`NumberSequence` with `period`), 5.4 and 5.5.
2. **PDF layout plus a logo (developer decision, 2026-12-19).** One A4 portrait layout in English: the logo top left (when set) with the legal name, address, TRN, phone and email beside it; "QUOTATION", number, version, date and valid-until; the client's company name and "Attention" name; the lines table (item and description, package contents as a short included / not included list, quantity, unit price with "incl. VAT" where it applies, discount, net, VAT, total); subtotal, VAT and total with the billing period; terms; page numbers. Noto Sans (OFL font file in the server folder, not a package); no Arabic in 19. **The logo was added by the developer:** uploaded on the new Settings > Company page, PNG or JPEG only (pdfkit cannot embed SVG or WebP), at most 1 MB and 4000 pixels a side, real bytes checked, with replace and remove, `SETTINGS.configure`, stored through `StorageProvider` with `FileCleanup` as attachments are; a missing or unreadable logo is left out and never fails a send. Planned in 3 (`COMPANY_BRANDING`), 4.1, 4.2, 4.3, 4.5, 5.12, 6.1, 6.7 and 7.
3. **Accept moves the deal (developer decision, 2026-12-19): yes.** The deal moves to Awaiting Payment in the same transaction as the acceptance, through `DealsService.moveToAwaitingPayment`. No domain event in 19. The onboarding wizard stays in feature 21. Planned in 5.4 and 5.8.
4. **Billing period (developer decision, 2026-12-19): one per quotation**, as recommended. All lines are priced per that period. A one-time setup fee next to a monthly fee needs its own quotation on its own deal. Planned in 5.3.

**Picked by the plan, not blocking (tell us if you want otherwise)**


- **Replaced** (`SUPERSEDED`) is a sixth status: when a newer version is sent, the older sent one becomes Replaced, gets no reminders and can no longer be accepted. Rejected and expired versions keep their status.
- Only one series per deal; several alternative offers mean several deals.
- Deleting a draft needs the Delete permission, which only Admin has by default; Managers and Sales cannot delete drafts (the Super Admin can grant it under Roles).
- Custom lines (not from the catalog) are allowed for anyone who can edit the quotation.
- Discounts are per line, no discount on the whole quotation.
- The VAT rate on Settings > Company needs `SETTINGS.configure`, which only the Super Admin has by default (as Currencies). Admins change numbering, validity and texts under Settings > Quotations (`QUOTATIONS.configure`).
- Reminder defaults: expiry 2 days before at 08:30, no answer 3 days after sending at 08:30, both to the deal owner in the app and by email.
- The quotation is emailed only to contacts of the deal's company that the sender can see; no typed addresses. Replies go to the sender.
- The PDF of a sent version is stored, so you can always download exactly what the client received. Drafts are rendered on the fly with a DRAFT mark.
- A rare crash right after the email leaves can make the quotation look unsent although the client has it; sending again then sends a second email.
- PDF downloads are logged, not written to the audit log.
- Accepting cannot be undone in 19.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| db-schema `Quotation` statuses `DRAFT, SENT, ACCEPTED, REJECTED, EXPIRED` | Adds `SUPERSEDED` (Replaced) for older sent versions |
| db-schema `Quotation`: `discount` on the quotation | No quotation-level discount; `discountTotal` is the sum of line discounts (display only) |
| db-schema `Quotation`: `acceptedAt` | `decidedAt` / `decidedById` for accepted and rejected, plus `sentById`, `sentByEmail`, `expiredAt`, `supersededAt`, `sendStartedAt`, `revisedFromId`, `attentionName`, `currency`, `vatRate` |
| db-schema `QuotationItem` | Adds `name`, `includes`, `vatMode`, `netAmount`, `vatAmount`, `totalAmount`, `companyId`; "line total" is three stored figures |
| db-schema `NumberSequence`: `(companyId, type)` unique, prefix, padding | `(companyId, type, period)` unique for the yearly reset; prefix lives in the `QUOTATIONS` setting, padding is fixed in code (decision 1) |
| code-standards: "Every owned model has indexed `companyId` and `ownerId`" | `Quotation` has no `ownerId`; scope is the deal owner's (5.2) |
| architecture data flow: `PATCH /quotations/:id/status { ACCEPTED }` "emits quotation.accepted → deals listener moves the deal" | The deal move is a `DealsService` call in the same transaction; no event in 19 (decision 3) |
| build-plan 21: "Quotation accepted → deal to Awaiting Payment" | Done in 19 (decision 3); 21 keeps onboarding |
| architecture repo tree has no `pdf/` module | New `server/src/pdf/` (`PdfService`, as code-standards requires "PDF code sits behind … `PdfService`") |
| architecture: storage clean-up "reads `Attachment` directly, an accepted exception" | A `StoredContentRegistry` that attachments and quotations register with; storage reads neither table |
| db-schema settings keys: `COMPANY_PROFILE` (… bank details), `DOCUMENT_NUMBERING`, `MAIL` | `COMPANY_PROFILE` without bank details in 19 (20 adds them); numbering in a `QUOTATIONS` key with validity and texts; `MAIL` unchanged (SMTP stays in env) |
| db-schema lists a `COMPANY_BRANDING` key with no shape; architecture file storage table has no logo path | `COMPANY_BRANDING` = `{ logo: {…} \| null }` (5.12); logo content at `private-uploads/branding/{companyId}/logo/{uuid}.{ext}`, streamed only to `SETTINGS.configure` and drawn into PDFs |
| architecture: `detectFileType` lives in the attachments module | Moved to `common/file-type.ts` (attachments re-exports it) so settings can check logo bytes |
| project-overview pages: `/settings/templates` for quotation templates; `/settings/company` holds VAT, currency, bank, branding | `/settings/quotations` holds the default texts; `/settings/company` holds the profile and VAT rate; currency stays on `/settings/currencies` |
| db-schema reminders: recipient roles "Later: `OWNER` …" | `OWNER` added in 19 and means the deal owner for quotation subjects |
| code-standards module list omits `quotations`, `pdf` | `CLAUDE.md`: the architecture tree is complete; `quotations/` is in it, `pdf/` is added |

Proposed rows for the `CLAUDE.md` "Known conflicts" table, for the orchestrator to add (this agent does not edit `CLAUDE.md`). Checked against the table as it stands on 2026-12-19: none repeats the three plan 18 rows (Deal VAT fields and catalog link; the `VAT` setting moving to 18 with the screen in 19; the catalog shape). The VAT rate screen planned here (Settings > Company) is the "19 adds the screen" of that second row, so it needs no new row.

| Docs say | Use |
| --- | --- |
| Quotation statuses are five; quotations have an owner like other owned records | Plan 19: sixth status `SUPERSEDED`; quotations follow their deal's owner, no `ownerId` (2026-12-19) |
| Accepting a quotation moves the deal through a `quotation.accepted` event listener (feature 21) | Plan 19 (developer decision, 2026-12-19): `DealsService.moveToAwaitingPayment` inside the accept transaction |
| db-schema `COMPANY_BRANDING` has no shape; architecture storage table has no logo | Plan 19 5.12: `COMPANY_BRANDING.logo`, PNG or JPEG up to 1 MB, stored under `branding/{companyId}/logo/`, `SETTINGS.configure` (developer decision, 2026-12-19) |
