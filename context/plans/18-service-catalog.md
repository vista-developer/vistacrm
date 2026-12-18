# 18 Service Catalog & Packages

Written 2026-12-18 against the committed tree (`5457dbc`), with feature 17 as built. Where the docs lag, the code is right. Amended the same day with the developer's answers (section 9, "Developer answers (2026-12-18)"): VAT added or included on every catalog price and on deals, package default prices that staff can change on a deal, and an optional catalog link on deals.

## 1. Goal

An admin opens **Settings > Services** and sees the firm's services as a dense list: Accounting and bookkeeping, VAT return filing, Corporate tax return, Audit support and so on. Each row shows how often the work is done and its prices, for example `AED 1,500/m + VAT · AED 4,200/q incl. VAT`. Each price says whether the 5% VAT is **added** to it (500 + VAT = 525) or **included** in it (500 incl. VAT = 476.19 net + 23.81 VAT), and the form shows the net, VAT and total split as the price is typed, worked out by the server. The admin adds, edits, drags to reorder, archives and deletes services. **Settings > Packages** lists bundles such as Starter, Essential and Premium. Each package has its own default price per period, a list of services marked as included or not included (with a short note such as "Up to 50 invoices a month"), and a hint showing what the included services would cost if bought separately. Managers and Sales see both pages read-only, and Service staff see neither.

On a deal, staff can pick **one service or package** from the catalog. Picking fills the value, currency, billing period and VAT option from its default price, and staff can then change the price on the deal (never the catalog default). The deal shows the catalog item's current name, which staff cannot change. Every deal now has the VAT option and shows net, VAT and total. Nothing is quoted yet. Feature 19 picks from the same list.

## 2. Scope

**Already there and kept**

- `BillingInterval` (`ONE_TIME`, `MONTHLY`, `QUARTERLY`, `YEARLY`), the shared enum that deals already use.
- The `CATALOG` permission module and its seeded rows: Admin `V C E D Cf`, Manager `V`, Sales `V`, Service staff none.
- The `CURRENCY` setting (AED default, USD active), `SettingsService.currencies`, and the amount rules in `deals/deal-money.ts`.
- `Service` and `ServicePackage` tag types in `TAG_TYPES`. `SettingRow`, `usePendingOrder`, the sortable list pattern (`LeadSourceTable`, `StageTable`), `MoneyValue`, `formatMoney`, `DealValueFields`, `ChoiceButtons`.
- Deal edits keep their existing `If-Match` version check and `DEALS` scope rules.

**In**

- `Service`, `ServicePrice`, `ServicePackage`, `ServicePackagePrice` and `PackageService` tables, plus a starter list of services (no prices).
- The `VatMode` enum (`ADDED`, `INCLUDED`) on every catalog price and on `Deal`, with the deal's VAT split (`vatRate`, `netAmount`, `vatAmount`) stored by the server.
- A minimal `VAT` setting (`{ rate: "5.00" }`), read by `SettingsService.vatRate`, written by the seed when absent. No screen to change it in 18.
- `common/vat.ts`: the one VAT split function (Decimal, half-up), used by catalog, deals and later quotations.
- `server/src/catalog/`: list, create, edit, reorder, archive, unarchive and delete for services and packages, prices per period with their VAT option, package contents, the "bought separately" total, the picker options route and the VAT split preview.
- Deals: optional link to one service or package (`serviceId` / `packageId`), the VAT option and split on create, edit and lead conversion, the catalog item name on the deal, and deals counted as "in use" by the catalog delete check.
- `/settings/services` and `/settings/packages`, with `catalogApi.ts`; the "Service or package" picker and VAT fields in the deal sheet and the convert dialog.
- `deal-money.ts` amount helpers moved to `common/money.ts` so deals and catalog share them.
- Audit rows for every catalog change; deal audit gains the VAT option and the catalog link.

**Out**

- Using the catalog in quotations, the package comparison cards and VAT on quotation lines (19). Engagements and client services (21, 24). Reminder rules per service or package (25, question 6).
- The settings screen that changes the VAT rate (19, or the company settings page). In 18 the rate is always 5% unless the row is changed in the database.
- A "no VAT" option (zero-rated or out-of-scope supplies, for example some clients abroad). Two options only, as the developer asked; see section 9 notes.
- More than one catalog item on a deal. Line items are quotation lines (19).
- A service's legal deadline (for example "VAT return due 28 days after the quarter"). That belongs to service cycles in 24.
- Price tiers by client size, price lists in other currencies, units such as "per employee", categories, colours or icons on services, half-yearly periods.
- Forecasts and revenue reports (26). This plan only fixes which deal figure they use (5.3).
- Import and export of the catalog (27). A price history screen; the audit log keeps the history.

## 3. Prisma changes

```prisma
// AuditEntity: add SERVICE, SERVICE_PACKAGE

// Whether a price's VAT is added on top of it or already inside it (question 2).
enum VatMode {
  ADDED     // amount is net; VAT = amount x rate; total = amount + VAT
  INCLUDED  // amount is the total; net = amount / (1 + rate); VAT = amount - net
}

model Service {
  id               String          @id @default(uuid()) @db.Uuid
  companyId        String          @db.Uuid
  // Display name, trimmed, spaces collapsed. Unique per company ignoring case, archived ones included.
  name             String
  normalizedName   String          // lower(name)
  // Optional short code, upper case (for example "VAT-Q"); later matched to Tally items. Unique when set (raw SQL).
  code             String?
  // Plain text. Quotations (19) copy it as the line's default description.
  description      String?
  // How often the work is done. Client services (24) start from it; billing is separate.
  defaultFrequency BillingInterval
  // Order in lists and pickers. Ties sort by name, so no unique index.
  position         Int
  // Raised by every edit; a PATCH must send the version it read.
  version          Int             @default(1)
  archivedAt       DateTime?       @db.Timestamptz(3)
  createdById      String?         @db.Uuid // null: from the starter list
  createdAt        DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime        @updatedAt @db.Timestamptz(3)

  company   Company          @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User?            @relation("ServiceCreator", fields: [createdById], references: [id], onDelete: SetNull)
  prices    ServicePrice[]
  packages  PackageService[]
  deals     Deal[]

  @@unique([companyId, normalizedName])
  @@index([companyId, archivedAt, position])
}

// The default price of a service bought on its own, for one billing period. No row: not offered that way.
model ServicePrice {
  id        String          @id @default(uuid()) @db.Uuid
  companyId String          @db.Uuid
  serviceId String          @db.Uuid
  interval  BillingInterval
  // Each price has its own currency so price lists in other currencies need no change later.
  // In 18 all prices of one service share one currency (5.3).
  currency  String          @db.Char(3)
  // The figure as typed: net when vatMode = ADDED, the total when INCLUDED.
  amount    Decimal         @db.Decimal(14, 2)
  vatMode   VatMode         @default(ADDED)
  createdAt DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt DateTime        @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  service Service @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  @@unique([serviceId, interval, currency])
}

model ServicePackage {
  id          String    @id @default(uuid()) @db.Uuid
  companyId   String    @db.Uuid
  name        String    // "Starter"; unique per company ignoring case
  normalizedName String
  tagline     String?   // one line under the name: "For new companies"
  position    Int
  version     Int       @default(1)
  archivedAt  DateTime? @db.Timestamptz(3)
  createdById String?   @db.Uuid
  createdAt   DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime  @updatedAt @db.Timestamptz(3)

  company  Company               @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User?                @relation("ServicePackageCreator", fields: [createdById], references: [id], onDelete: SetNull)
  prices   ServicePackagePrice[]
  services PackageService[]
  deals    Deal[]

  @@unique([companyId, normalizedName])
  @@index([companyId, archivedAt, position])
}

// The package's own default price per period (question 3). Same shape and rules as ServicePrice.
model ServicePackagePrice {
  id        String          @id @default(uuid()) @db.Uuid
  companyId String          @db.Uuid
  packageId String          @db.Uuid
  interval  BillingInterval
  currency  String          @db.Char(3)
  amount    Decimal         @db.Decimal(14, 2)
  vatMode   VatMode         @default(ADDED)
  createdAt DateTime        @default(now()) @db.Timestamptz(3)
  updatedAt DateTime        @updatedAt @db.Timestamptz(3)

  company Company        @relation(fields: [companyId], references: [id], onDelete: Restrict)
  package ServicePackage @relation(fields: [packageId], references: [id], onDelete: Cascade)

  @@unique([packageId, interval, currency])
}

// One line of a package. included = false shows as "not included" when packages are compared (19).
model PackageService {
  id        String   @id @default(uuid()) @db.Uuid
  companyId String   @db.Uuid
  packageId String   @db.Uuid
  serviceId String   @db.Uuid
  included  Boolean  @default(true)
  note      String?  // "Up to 50 invoices a month"
  position  Int      // order inside the package
  createdAt DateTime @default(now()) @db.Timestamptz(3)

  company Company        @relation(fields: [companyId], references: [id], onDelete: Restrict)
  package ServicePackage @relation(fields: [packageId], references: [id], onDelete: Cascade)
  // Restrict: a service in a package cannot be deleted (5.4).
  service Service        @relation(fields: [serviceId], references: [id], onDelete: Restrict)

  @@unique([packageId, serviceId])
  @@index([serviceId])
}

// Deal: new fields (question 2 and 3 answers)
model Deal {
  // ... existing fields ...
  // Price of ONE billing period, as typed: net when vatMode = ADDED, the total when INCLUDED.
  amount            Decimal?        @db.Decimal(14, 2)   // unchanged column, new meaning documented
  vatMode           VatMode         @default(ADDED)
  // Set by the server whenever amount is set; null exactly when amount is null.
  // The rate used (percent, "5.00"), kept so a later rate change never alters a stored split.
  vatRate           Decimal?        @db.Decimal(5, 2)
  // Revenue figure. Forecasts and reports (26) sum this, never amount (5.3).
  netAmount         Decimal?        @db.Decimal(14, 2)
  vatAmount         Decimal?        @db.Decimal(14, 2)
  // At most one catalog item (raw CHECK). Restrict: a linked item cannot be deleted (5.4).
  serviceId         String?         @db.Uuid
  packageId         String?         @db.Uuid

  service Service?        @relation(fields: [serviceId], references: [id], onDelete: Restrict)
  package ServicePackage? @relation(fields: [packageId], references: [id], onDelete: Restrict)

  @@index([serviceId])
  @@index([packageId])
}

// Company: add services, servicePrices, servicePackages, servicePackagePrices, packageServices.
// User: add the two creator back-relations.
```

The total of a deal is not stored: it is `netAmount + vatAmount`, computed by the server on read. Prices cascade with their item, because a price means nothing without it. Every other new foreign key is `Restrict` or `SetNull` as shown. Later features add `QuotationItem.serviceId` / `packageId` (19), `ClientService.serviceId` (24) and `ReminderRule.serviceId` / `packageId` (25), all `Restrict`. No column in this plan has to change for them.

**Migrations.** Two hand-written migrations, applied with `migrate deploy`. Never `migrate reset` or `db push`.

1. `20261218120000_add_service_catalog`: `CREATE TYPE "VatMode"`, the five catalog tables, and `ALTER TYPE "AuditEntity" ADD VALUE 'SERVICE'` and `'SERVICE_PACKAGE'` (nothing in the file uses them).
2. `20261218120100_add_deal_vat_and_catalog_link`: the six `Deal` columns, the two foreign keys and indexes, the backfill, then the deal CHECKs.

Raw SQL after the catalog tables (migration 1):

```sql
ALTER TABLE "Service"
  ADD CONSTRAINT "Service_name" CHECK (btrim("name") <> '' AND char_length("name") <= 120),
  ADD CONSTRAINT "Service_normalized_name" CHECK ("normalizedName" = lower("normalizedName")),
  ADD CONSTRAINT "Service_code" CHECK ("code" IS NULL OR "code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
  ADD CONSTRAINT "Service_description" CHECK ("description" IS NULL OR char_length("description") <= 1000),
  ADD CONSTRAINT "Service_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "Service_version" CHECK ("version" >= 1);
CREATE UNIQUE INDEX "Service_company_code" ON "Service"("companyId", "code") WHERE "code" IS NOT NULL;

ALTER TABLE "ServicePackage"
  ADD CONSTRAINT "ServicePackage_name" CHECK (btrim("name") <> '' AND char_length("name") <= 60),
  ADD CONSTRAINT "ServicePackage_normalized_name" CHECK ("normalizedName" = lower("normalizedName")),
  ADD CONSTRAINT "ServicePackage_tagline" CHECK ("tagline" IS NULL OR char_length("tagline") <= 120),
  ADD CONSTRAINT "ServicePackage_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "ServicePackage_version" CHECK ("version" >= 1);

ALTER TABLE "ServicePrice"
  ADD CONSTRAINT "ServicePrice_amount" CHECK ("amount" >= 0),
  ADD CONSTRAINT "ServicePrice_currency" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "ServicePackagePrice"
  ADD CONSTRAINT "ServicePackagePrice_amount" CHECK ("amount" >= 0),
  ADD CONSTRAINT "ServicePackagePrice_currency" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "PackageService"
  ADD CONSTRAINT "PackageService_note" CHECK ("note" IS NULL OR (btrim("note") <> '' AND char_length("note") <= 120)),
  ADD CONSTRAINT "PackageService_position" CHECK ("position" >= 0);
```

Migration 2, after adding the columns (`vatMode` with `DEFAULT 'ADDED'`, the other five nullable). Existing deals keep today's meaning, where `amount` is the price without VAT, so they all become `ADDED` at 5% (question 2 answer). No company has a VAT setting row yet, so the backfill uses 5.00. Zero-decimal currencies get whole VAT (5.3):

```sql
UPDATE "Deal" SET
  "vatRate"   = 5.00,
  "netAmount" = "amount",
  "vatAmount" = round("amount" * 5.00 / 100,
                      CASE WHEN "currency" IN ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW',
                                               'PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF')
                           THEN 0 ELSE 2 END)
WHERE "amount" IS NOT NULL;

ALTER TABLE "Deal"
  ADD CONSTRAINT "Deal_vat_split" CHECK (
    ("amount" IS NULL AND "vatRate" IS NULL AND "netAmount" IS NULL AND "vatAmount" IS NULL)
    OR ("amount" IS NOT NULL AND "vatRate" IS NOT NULL AND "netAmount" IS NOT NULL AND "vatAmount" IS NOT NULL
        AND "vatRate" >= 0 AND "vatRate" <= 100 AND "netAmount" >= 0 AND "vatAmount" >= 0
        AND (("vatMode" = 'ADDED' AND "netAmount" = "amount")
          OR ("vatMode" = 'INCLUDED' AND "netAmount" + "vatAmount" = "amount")))),
  ADD CONSTRAINT "Deal_one_catalog_item" CHECK (num_nonnulls("serviceId", "packageId") <= 1);
```

The zero-decimal list is `SUPPORTED_CURRENCIES` entries with 0 decimals at the time of writing; `db-schema` checks it against `settings/currencies.ts`. The CHECK guards the shape of the split (which figure is the net and that the parts add up); the rounding itself is the service's job (`common/vat.ts`, unit tested), because the CHECK cannot know a currency's decimals.

The partial unique index on `code` and both CHECK sets cannot be expressed in Prisma. `db-schema` checks afterwards that `migrate diff` shows only the known raw constraints and the index. No CHECK ties a line's `companyId` to its package's company, or a deal's catalog item to the deal's company; the services enforce it (5.3, 5.9), as for other child rows.

**Setting.** New key `VAT` in the `Setting` key union, value `{ rate: string }` (percent, two decimals, `"5.00"`), parsed by a pure `parseVatSetting` in `settings/vat.ts` (0 to 100, at most two decimals). `db-schema.md` already lists a `VAT` key with the default rate, so this is not a new kind of setting. `seed-settings.ts` writes `{ rate: "5.00" }` when the company has no `VAT` row, inside the same transaction as `CURRENCY`; `SeedSummary` gains `vatSettingCreated`. `DEFAULT_VAT_RATE = "5.00"` in `settings/vat.ts` is used when the row is missing.

**Seed** (question 7). `seed/catalog.ts` `seedServices(tx, companyId)`, called by `runSeed`. It inserts the starter list only when the company has **no `Service` row at all** (archived included), so deleted or renamed ones never come back. `createdById` is null and there are no prices. In list order:

| # | Name | How often |
| --- | --- | --- |
| 1 | Accounting and bookkeeping | Monthly |
| 2 | VAT registration | One time |
| 3 | VAT return filing | Quarterly |
| 4 | Corporate tax registration | One time |
| 5 | Corporate tax return | Yearly |
| 6 | Financial statements | Yearly |
| 7 | Audit support | Yearly |
| 8 | Payroll and WPS | Monthly |
| 9 | AML registration (goAML) | One time |
| 10 | Transfer pricing documentation | Yearly |

`SeedSummary` gains `servicesCreated`. **Dev seed** `seed/seed-dev-catalog.ts` (dev only, idempotent by name) adds AED prices to these services (most `ADDED`, two `INCLUDED`) and three packages, Starter, Essential and Premium, with lines included and not included, for the manual test. **`seed-dev-deals.ts`** must now write `vatMode`, `vatRate`, `netAmount` and `vatAmount` with `splitVat` from `src/common/vat.ts` (it writes `Deal` rows directly, and the new CHECK refuses an amount without its split); one dev deal links to a service and one to a package.

No role changes. `CATALOG` already has the rows above. `configure` is not used by this feature: changing default prices is `CATALOG.edit`, which only Admin (and Super Admin) has (question 4 answer).

## 4. API contract

### 4.1 Catalog

Module `catalog/`, routes under `/catalog`. Ids are v4 UUIDs, lower-cased. Fixed paths come before `:id`. Scope does not apply. Every query filters on `companyId = user.companyId` (5.2).

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /catalog/services` | `CATALOG`, view | `ListCatalogDto` | `Paginated<ServiceItem>` |
| `POST /catalog/services` (201) | `CATALOG`, create | `CreateServiceDto` | `ServiceItem` |
| `PUT /catalog/services/order` (200) | `CATALOG`, edit | `OrderCatalogDto` | `Paginated<ServiceItem>` (active ones) |
| `PATCH /catalog/services/:id` | `CATALOG`, edit | `UpdateServiceDto` | `ServiceItem` |
| `POST /catalog/services/:id/archive` (200) | `CATALOG`, edit | `EmptyBodyDto` | `ServiceItem` |
| `POST /catalog/services/:id/unarchive` (200) | `CATALOG`, edit | `EmptyBodyDto` | `ServiceItem` |
| `DELETE /catalog/services/:id` (200) | `CATALOG`, delete | `EmptyBodyDto` | `{ id: string }` |
| `GET /catalog/packages` | `CATALOG`, view | `ListCatalogDto` | `Paginated<ServicePackageItem>` |
| `POST /catalog/packages` (201) | `CATALOG`, create | `CreatePackageDto` | `ServicePackageItem` |
| `PUT /catalog/packages/order` (200) | `CATALOG`, edit | `OrderCatalogDto` | `Paginated<ServicePackageItem>` (active ones) |
| `PATCH /catalog/packages/:id` | `CATALOG`, edit | `UpdatePackageDto` | `ServicePackageItem` |
| `POST /catalog/packages/:id/archive` (200) | `CATALOG`, edit | `EmptyBodyDto` | `ServicePackageItem` |
| `POST /catalog/packages/:id/unarchive` (200) | `CATALOG`, edit | `EmptyBodyDto` | `ServicePackageItem` |
| `DELETE /catalog/packages/:id` (200) | `CATALOG`, delete | `EmptyBodyDto` | `{ id: string }` |
| `GET /catalog/currencies` | `CATALOG`, view | none | `CurrencyOptions` (`{ default, active }`) |
| `GET /catalog/options` | `CATALOG`, view | none | `CatalogOptions` (the deal picker; 19 reuses it) |
| `POST /catalog/vat-split` (200) | `CATALOG`, view | `CatalogVatSplitDto` | `VatSplitResult` |

`GET /catalog/currencies` exists because `GET /settings/currencies/options` needs `DEALS.view`, and a route carries exactly one permission. It returns `SettingsService.currencies(user.companyId)`.

`POST /catalog/vat-split` is a pure calculation for the price form preview (6.5). It reads no catalog row and writes nothing; it uses the company's current VAT rate. It is a POST because it takes a list.

Lists come back whole, the way lead sources do: `page` 1, `limit` = the maximum, `total` = number of items. A list is at most 200 services or 30 packages, and the whole order is sent on a reorder. `GET /catalog/options` is not paginated: active services and packages only, in list order.

**DTOs**

| DTO | Field | Rules |
| --- | --- | --- |
| `ListCatalogDto` | `archived` | optional, `Transform(toBool)`, `IsBoolean`, default false. true: archived only, by name |
| `PriceDto` | `interval` | `IsEnum(BillingInterval)` |
| | `amount` | `IsString`, `Matches(AMOUNT_PATTERN)` (`/^\d{1,12}(\.\d{1,2})?$/`), message "Enter an amount like 1500 or 1500.50" |
| | `vatMode` | optional, `IsEnum(VatMode)`, default `ADDED`. Null rejected |
| `CreateServiceDto` | `name` | `Transform(collapseSpaces)`, `IsString`, `Length(2, SERVICE_NAME_MAX_LENGTH = 120)` |
| | `code` | optional, `Transform(emptyToNull)` then upper-case, `ValidateIf(not null)`, `Matches(/^[A-Z0-9][A-Z0-9-]{0,19}$/)`, message "Use up to 20 letters, digits or dashes" |
| | `description` | optional, `Transform(collapseToNull)`, `ValidateIf(not null)`, `IsString`, `MaxLength(SERVICE_DESCRIPTION_MAX_LENGTH = 1000)` |
| | `defaultFrequency` | `IsEnum(BillingInterval)` |
| | `currency` | optional, `IsIn(SUPPORTED_CODES)`. Left out: the default currency |
| | `prices` | optional, default `[]`, `IsArray`, `ArrayMaxSize(4)`, `ValidateNested({ each: true })`, `Type(() => PriceDto)` |
| `UpdateServiceDto` | `name`, `code`, `description`, `defaultFrequency`, `currency`, `prices` | as above, all optional. `code` and `description` accept null to clear. `prices`, when sent, replaces all of them |
| | `version` | `IsInt`, `Min(1)`, required |
| `CreatePackageDto` | `name` | `Transform(collapseSpaces)`, `IsString`, `Length(2, PACKAGE_NAME_MAX_LENGTH = 60)` |
| | `tagline` | optional, `Transform(collapseToNull)`, `MaxLength(PACKAGE_TAGLINE_MAX_LENGTH = 120)` |
| | `currency`, `prices` | as for services |
| | `services` | `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(PACKAGE_SERVICES_MAX = 40)`, `ValidateNested`, `Type(() => PackageLineDto)`. Array order is the display order |
| `PackageLineDto` | `serviceId` | `Transform(lowerCaseId)`, `IsUUID('4')` |
| | `included` | `IsBoolean` |
| | `note` | optional, `Transform(collapseToNull)`, `MaxLength(PACKAGE_LINE_NOTE_MAX_LENGTH = 120)` |
| `UpdatePackageDto` | `name`, `tagline`, `currency`, `prices`, `services` | as above, all optional. `services`, when sent, replaces the lines |
| | `version` | `IsInt`, `Min(1)`, required |
| `OrderCatalogDto` | `ids` | `Transform(lowerCaseIds)`, `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(max)`, `ArrayUnique`, `IsUUID('4', { each: true })` |
| `CatalogVatSplitDto` | `currency` | `IsIn(SUPPORTED_CODES)` (any supported code: a turned-off stored currency still previews) |
| | `lines` | `IsArray`, `ArrayMinSize(1)`, `ArrayMaxSize(4)`, `ValidateNested`, `Type(() => VatSplitLineDto)` |
| `VatSplitLineDto` | `amount` | as `PriceDto.amount` |
| | `vatMode` | `IsEnum(VatMode)` |

The service runs these checks as `fieldError` 400s. On update they run on the merged result:

- Two prices with the same `interval`: 400 on `prices`, "Each period can have one price".
- `currency` is not active and differs from the item's stored currency: 400 on `currency`, "Choose one of the active currencies". An item in a currency that was later turned off stays editable and keeps it, as deals do.
- An amount with decimals in a currency without decimals (JPY): 400 on `prices`, "This currency has no decimals" (`assertAmountFits`). The same check runs on `vat-split` lines (400 on `lines`).
- A `serviceId` twice in `services`: 400 on `services`, "Each service can be in a package once".
- No line with `included: true`: 400 on `services`, "Include at least one service".
- A `serviceId` that is not a service of this company: 400 on `services`, "One of these services no longer exists". An archived service can stay on a line it is already on, but cannot be newly added: "Archived services can't be added".
- An update that sends nothing but `version`: 400, "Change at least one field".

### 4.2 Deals (changes)

No new deal route except the preview. Existing routes keep their permissions; the bodies and responses gain fields.

| Route | Permission | Change |
| --- | --- | --- |
| `POST /deals` | `DEALS`, create (unchanged) | `CreateDealDto` gains `vatMode`, `serviceId`, `packageId` |
| `PATCH /deals/:id` | `DEALS`, edit (unchanged, `If-Match` unchanged) | `UpdateDealDto` gains the same three |
| Lead conversion `newDeal` | unchanged | `DealFieldsDto` gains the same three, so the convert dialog can pick too |
| `POST /deals/vat-split` (200) | `DEALS`, view | `DealVatSplitDto` → `VatSplitResult` (one line). For the deal sheet and convert dialog preview |

| DTO | Field | Rules |
| --- | --- | --- |
| `DealFieldsDto`, `UpdateDealDto` | `vatMode` | `ValidateIf(not undefined)`, `IsEnum(VatMode)`. Null rejected. Left out on create: `ADDED` |
| | `serviceId` | `IsOptional`, `Transform(lowerCaseId)`, `IsUUID('4')`. Null: no service. On update, `undefined` = unchanged |
| | `packageId` | as `serviceId` |
| `DealVatSplitDto` | `currency` | `IsIn(SUPPORTED_CODES)` |
| | `amount` | `IsString`, `Matches(AMOUNT_PATTERN)` |
| | `vatMode` | `IsEnum(VatMode)` |

Deal checks in `DealsService` (create, edit and conversion all go through it):

- `serviceId` and `packageId` both non-null in one request: 400 on `serviceId`, "Choose a service or a package, not both". Setting one to an id clears the other on the stored deal, so switching from a service to a package needs only `packageId`.
- Setting, changing or clearing the link without `CATALOG.view`: 403 "You can't pick from the catalog". The route keeps its one `DEALS` permission; this is a second check inside the service (Q4: Service staff and any custom role without catalog access never touch it). Sending the stored value unchanged is not a change and is allowed.
- The id is not a service or package of this company: 400 on `serviceId` / `packageId`, "This service no longer exists" / "This package no longer exists".
- Newly linking an archived item: 400 on the field, "Archived services can't be picked" / "Archived packages can't be picked". A deal already linked to an item that is archived later keeps it.
- The amount and currency rules of `deal-money.ts` are unchanged; the server never requires the amount to equal the catalog price (staff may change it, question 3 and 4 answers).
- No route or field lets a deal change a catalog item's name or default price.

### 4.3 Types (mirrored in `client/src/types/index.ts`)

```ts
type VatMode = "ADDED" | "INCLUDED";

/** All strings with the currency's decimals ("476.19"); never numbers. */
type VatSplit = { net: string; vat: string; total: string };

type VatSplitResult = { vatRate: string; lines: VatSplit[] }; // deals: one line

type CatalogPrice = {
  interval: BillingInterval;
  currency: string;
  amount: string;               // as typed, two decimals, "1500.00"
  vatMode: VatMode;
  split: VatSplit;              // at the company's current VAT rate, computed on read
};

type ServiceItem = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  defaultFrequency: BillingInterval;
  currency: string;             // of its prices; the default currency when it has none
  prices: CatalogPrice[];       // ordered ONE_TIME, MONTHLY, QUARTERLY, YEARLY
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: { packages: number; deals: number };  // deals: all deals of the company, archived included
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

type PackageLine = {
  serviceId: string;
  name: string;
  defaultFrequency: BillingInterval;
  archived: boolean;
  included: boolean;
  note: string | null;
};

type ServicePackageItem = {
  id: string;
  name: string;
  tagline: string | null;
  currency: string;
  prices: CatalogPrice[];
  services: PackageLine[];      // in package order
  /** Sum of the included services' own NET prices per period, in the package currency. Only periods
   *  where every included service has a price in that currency. Computed on the server. */
  separatePrices: { interval: BillingInterval; currency: string; net: string }[];
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: { deals: number };
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

type CatalogOption = {
  kind: "SERVICE" | "PACKAGE";
  id: string;
  name: string;
  code: string | null;          // services only
  defaultFrequency: BillingInterval | null; // services only
  currency: string;
  prices: CatalogPrice[];
};

type CatalogOptions = { vatRate: string; services: CatalogOption[]; packages: CatalogOption[] };

/** On DealListItem and DealDetail. */
type DealCatalogItem = { kind: "SERVICE" | "PACKAGE"; id: string; name: string; archived: boolean };

// DealListItem gains:
//   vatMode: VatMode;
//   vatRate: string | null;      // null when amount is null
//   netAmount: string | null;    // the revenue figure
//   vatAmount: string | null;
//   totalAmount: string | null;  // net + VAT, computed on read
//   catalogItem: DealCatalogItem | null;  // the item's current name (link, not a copy)
```

`actions.edit` and `actions.archive` are `CATALOG.edit`. `actions.delete` is `CATALOG.delete` **and** nothing uses the item: for a service, `usage.packages === 0 && usage.deals === 0`; for a package, `usage.deals === 0`. Order: active ones by `position`, `name`, `id`; archived ones by `name`, `id`.

### 4.4 Errors

| Case | Answer |
| --- | --- |
| No permission on the route | 403, the standard message |
| Deal link changed without `CATALOG.view` | 403 "You can't pick from the catalog" |
| Missing or in another tenant | 404 "Service not found" / "Package not found" |
| `version` differs from the stored one | 409 "This service was just changed. Reload and try again" (package: "This package …") |
| Name taken, archived ones included (P2002 on `normalizedName`) | 409 with `fieldErrors.name`: "A service with this name already exists" (an archived one with the name adds " (archived)") |
| Code taken (P2002 on `Service_company_code`) | 409 with `fieldErrors.code`: "Another service uses this code" |
| More than 200 active services / 30 active packages (create, unarchive) | 409 "You can have up to 200 services" / "… 30 packages" |
| Order ids are not exactly the active ones | 409 "The list was just changed. Reload and try again" |
| Delete a service on a package line | 409 "This service is in Starter and Essential. Remove it from them first, or archive it" (up to 3 names, then "and 2 more") |
| Delete a service or package linked to deals | 409 "This service is on 3 deals. Archive it instead" / "This package is on 3 deals. Archive it instead". Counts only, no deal names (the admin may not see those deals) |
| Delete, P2003 (a line, a deal link or a later use was added at the same moment) | 409 "This is now in use. Archive it instead" |
| Edit, reorder or add lines to an archived item | 409 "Unarchive it first" |
| Archive what is archived, unarchive what is active | 200, unchanged (idempotent) |
| Second deadlock | 409 "This is being changed right now. Try again" |

## 5. Service rules

### 5.1 Pieces and where they live

| Piece | Module | Job |
| --- | --- | --- |
| `CatalogController`, `CatalogService`, DTOs | `catalog/` | Routes; all reads and writes of the five tables |
| `catalog-prices.ts` | `catalog/` | Pure: price list diff, ordering, `separatePrices` with `Prisma.Decimal`, the field checks above |
| `CatalogUsageRegistry` | `catalog/` | Provider interface for "who uses this item" (5.4). Deals register in 18; quotations, client services and reminder rules later |
| `common/money.ts` | `common/` | `AMOUNT_PATTERN`, `normalizeAmount`, `assertAmountFits` moved from `deals/deal-money.ts` (which keeps the deal-only `resolveCreateMoney` / `resolveUpdateMoney` and imports them). It imports the pure `currencyDecimals` from `settings/currencies.ts` |
| `common/vat.ts` | `common/` | Pure `splitVat(amount, vatMode, ratePercent, currency): VatSplit` with `Prisma.Decimal` (5.3). The only VAT maths in the app; 19 uses it for quotation lines |
| `settings/vat.ts`, `SettingsService.vatRate(companyId)` | `settings/` | `DEFAULT_VAT_RATE`, `parseVatSetting`; reads the `VAT` row, falls back to `"5.00"`; an unparsable row is a 500 that names the key and company in the log, as `currencies` does |
| `SettingsService.currencies` | `settings/` | Active and default currency. `CatalogModule` imports `SettingsModule` and `AuditModule` |
| `DealsService` changes, `deal-money.ts` | `deals/` | VAT option and stored split, the catalog link checks (4.2), `catalogItem` on reads, `POST /deals/vat-split`. `DealsModule` imports `CatalogModule` |

`CatalogModule` exports `CatalogService` and `CatalogUsageRegistry`. Deals (18) and quotations (19) read and lock catalog rows only through `CatalogService` methods: `options(companyId)`, `refs(companyId, { serviceIds, packageIds })` (names and archived flags for deal reads, one query per list page), and `lockPickable(tx, companyId, { kind, id }, currentLink)` (`FOR SHARE`, the 4.2 existence, company and archived checks). They never query these tables themselves. `CatalogModule` never imports `DealsModule`: deals register a usage counter on `onModuleInit`, so there is no import cycle.

### 5.2 Scope and permissions

- The catalog is company data, not owned data: no `ownerId`, and `ownerScope()` does not apply. The `CATALOG` matrix row says "Scope does not apply". Every query, lock and write carries `companyId = user.companyId`. A row of another company is a 404, never a 403.
- The permission check runs on every route through the guard. `actions` repeat it for the UI only.
- Deals keep their scope: a deal edit, including its price, VAT option and catalog link, goes through the existing `ownerScope()` and `DEALS.edit` checks. The catalog link adds a `CATALOG.view` check (4.2); it never widens what deals a user can see or edit.
- The usage counts on catalog items count every deal of the company, whatever the reader's deal scope, but return numbers only, never deal titles or ids.
- What that means for the seeded roles (question 4 answer):

| Role | Catalog | On a deal they can edit |
| --- | --- | --- |
| Super Admin, Admin | Everything, including default prices (`CATALOG.edit`) | Pick an item, change the price and VAT option |
| Manager, Sales | See both pages and all prices, read-only | Pick an item, change the price and VAT option (not the catalog default) |
| Service staff | No page, no prices | No deals (`DEALS` none) |

A custom role with `DEALS.edit` but no `CATALOG.view` can still change a deal's price and VAT option, sees the linked item's name, but cannot pick, change or clear the item.

### 5.3 Prices and VAT

- A catalog price is the **default price of one period** in its currency, with its VAT option (question 2 answer). `ADDED`: the figure is net and VAT goes on top. `INCLUDED`: the figure is the total and VAT is inside it. Default for new prices and new deals: `ADDED`, which keeps the meaning prices and deals had before this answer. No row for a period means the item is not sold that way. An item with no prices shows "Price on request" and is priced on the deal or quotation.
- **The VAT split** (`common/vat.ts` `splitVat`), all in `Prisma.Decimal`, never a JS number. `places` is the currency's decimals (2; 0 for JPY and the other zero-decimal codes, so the VAT is a whole amount there; the developer said 2 places, and this plan reads that as "the currency's minor unit"). Rounding is half-up (`Decimal.ROUND_HALF_UP`; amounts are never negative, so this equals Postgres `round`).
  - `ADDED`: `net = amount`; `vat = round(amount × rate / 100)`; `total = net + vat`. 500 at 5%: 500.00 / 25.00 / 525.00.
  - `INCLUDED`: `total = amount`; `net = round(amount × 100 / (100 + rate))`; `vat = total − net`. 500 at 5%: 476.19 / 23.81 / 500.00. Net is rounded first and VAT is the remainder, so net + VAT always equals the figure typed.
- **The rate** comes from `SettingsService.vatRate(companyId)` (the `VAT` setting, `"5.00"` when there is no row). 18 has no screen to change it.
- **Catalog splits are not stored.** Catalog prices are defaults, so their split is computed on every read at the current rate (`CatalogPrice.split`).
- **Deal splits are stored.** Whenever a create or edit sets `amount`, or changes `vatMode` or `currency` while an amount is set, `DealsService` reads the current rate and writes `vatRate`, `netAmount` and `vatAmount` in the same update. Clearing the amount clears all three. Changing only `vatMode` with no amount stores the option only. An edit that changes none of these keeps the stored split, so a later rate change never rewrites existing deals. `totalAmount` is `netAmount + vatAmount` on read. The DB CHECK `Deal_vat_split` refuses a row whose split does not fit.
- **Which deal figure counts as revenue.** `netAmount`, the amount without VAT. Today nothing sums deal amounts: the board column total is a count of deals, and there is no forecast or report yet (checked in `deals.service.ts` and the client). Stage win chances exist but nothing multiplies them yet. Feature 26 (and any pipeline total added before it) must sum `netAmount` per currency, never `amount` or `totalAmount`. Existing deals were backfilled as `ADDED`, so their `netAmount` equals today's `amount` and nothing changes for them.
- All four periods are allowed for services and packages (question 1).
- **One currency per item in 18** (question 8). The DTO's `currency` applies to every price. When a PATCH changes `currency` without sending `prices`, the stored amounts and VAT options are kept and moved to the new code. The decimals rule is checked on them, and the change is audited as a price change. The DB allows several currencies per item, so a later price list in USD needs no migration.
- Amounts are normalised with `normalizeAmount` (`1500` becomes `1500.00`) and stored as `Decimal(14,2)`. They are never turned into a JS number.
- **Writing prices** (`catalog-prices.ts` `diffPrices(stored, wanted)`): rows whose interval is gone are deleted, changed amounts, VAT options or currencies are updated, new ones are inserted. An unchanged list writes nothing and raises no `version`.
- **`separatePrices`** of a package, computed when it is read. For each interval, it is the sum (`Prisma.Decimal.add`) of the included lines' service prices' **net** for that interval in the package's currency, archived services included. Net is used so a mix of `ADDED` and `INCLUDED` prices adds up correctly; the UI compares it with the package price's net. An interval is left out when any included service has no such price. Lines with `included: false` never count. The client shows the result and never adds anything up itself.
- **Preview routes** (`/catalog/vat-split`, `/deals/vat-split`) run `normalizeAmount`, `assertAmountFits` and `splitVat` at the current rate and return the result. They write nothing and are not audited or logged per call.

### 5.4 Archive and delete (question 5)

| Action | Rule |
| --- | --- |
| **Archive** | Hidden from the active list and from the deal picker (and, from 19, the quotation picker). Keeps prices, lines and history. An archived service stays on the package lines it is on, marked "Archived". An archived item stays on the deals linked to it, marked "Archived". Archiving a package changes nothing else |
| **Unarchive** | Back at the end of the active list (`position = max + 1`), counted against the limit |
| **Delete** | Only when nothing uses the item. A service on any package line (an archived package included) is refused with the package names. A service or package linked to any deal (an archived deal included) is refused with the count. Prices and lines go with it (cascade) |

**Usage registry.** `CatalogUsageRegistry.register({ key, count(tx, companyId, { serviceIds, packageIds }) })`. `CatalogService` asks every registered counter for `usage` on list reads (one batched call per list, not per row) and inside the delete transaction. Deals register `deals`: `DealsService.countCatalogLinks`, a grouped count of `Deal` rows of the company by `serviceId` / `packageId`, archived deals included. Package lines stay counted inside `CatalogService`, as they are its own table. From 19, quotation lines, client services and reminder rules register their counters, and their `Restrict` foreign keys turn a racing delete into the P2003 409. Every feature that points at a service or package must register a counter and add a `Restrict` key.

### 5.5 Transactions and locks

One transaction per write with `DEFAULT_TX_OPTIONS`, one retry on deadlock, and the audit row inside it.

| Write | Steps |
| --- | --- |
| Create | `lockCompany` (advisory, the existing helper); count the active ones against the limit; `position = max(active) + 1`; insert the item, prices and lines; audit. Names and codes rely on the unique indexes (P2002, 409) |
| Edit | Lock the item `FOR UPDATE`, compare `version` (409), refuse if archived; write the changed fields, the price diff and, for packages, the lines; `version + 1` when anything changed; audit |
| Package lines | Inside the edit or create: read the named services `WHERE companyId = user.companyId` `FOR SHARE`, in id order (existence, company, archived checks); delete the lines no longer wanted, upsert the rest with `position` = array index |
| Reorder | `lockCompany`; ids must equal exactly the active ones (409); one `UPDATE … FROM unnest(…) WITH ORDINALITY` as lead sources do; no version change; logged only, no audit row |
| Archive, unarchive | Lock `FOR UPDATE`; set or clear `archivedAt`; `version + 1`; audit. Unarchive takes `lockCompany` first for the limit and the position |
| Delete | Lock `FOR UPDATE`; for a service count `PackageService` rows (409 with names); run every registered usage counter (409 with the deal count); delete; audit |
| Deal create or edit with a link change | Inside the existing deal transaction, after the deal's own lock: `CatalogService.lockPickable` takes `FOR SHARE` on the new service or package row and runs the 4.2 checks; then the deal update with the link, VAT option and split |

Lock order: company advisory lock, then the package, then services in id order, then prices and lines. A deal write locks the deal first, then the one catalog row `FOR SHARE`. A catalog delete locks the catalog row `FOR UPDATE` and only counts deals, never locks them, so the two orders cannot deadlock. A service edit never locks packages or deals. Inserting a line or a deal link takes a key-share lock on the item through the foreign key, so a delete and a new use cannot both succeed.

| At the same time | Result |
| --- | --- |
| Two admins edit one item | The second gets the version 409 and keeps the dialog open with Reload |
| Delete a service while it is added to a package | One wins; the other gets "This is now in use" or "One of these services no longer exists" |
| Delete an item while a deal is linked to it | One wins; the other gets "This is now in use" or "This service no longer exists" on the deal field |
| Archive an item while a deal picks it | Either the pick saves first (the deal keeps the now-archived item) or the archive does (the pick gets "Archived services can't be picked") |
| Two creates for the last place, or with the same name | The second gets the limit or name 409 |
| Reorder while another admin adds or archives | The reorder gets the stale-list 409 |

### 5.6 Invariants that apply (architecture.md)

- "Money uses `Decimal`, never floats." The VAT split and the separate total are computed with `Prisma.Decimal` on the server, and the client formats strings only.
- "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals." The catalog and deals store the figure staff typed plus its VAT option; net, VAT and total are always computed by the server, including the form previews. The client never sends `netAmount`, `vatAmount` or a total, and the DTOs have no such fields.
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion …" Services and packages allow deletion only while unused (5.4).
- "Catalog-driven services. Services, packages and prices are data. A new service (e.g. Audit Support) is a catalog row with default frequency and reminder rules — no code change." The reminder rules part comes in 25 (question 6).
- "Every service method that touches owned records takes the current user and applies company + permission scope …" Catalog rows are not owned; the company filter applies to every query. Deal writes keep `ownerScope()` and gain the `CATALOG.view` check for the link.
- "Controllers contain no Prisma calls and no business logic." and "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Settings is used only through `SettingsService`. Deals use `CatalogService` methods and register a `CatalogUsageRegistry` counter; the catalog never reads `Deal`.
- "Settings via `Setting` JSON keys for company-level options (VAT rate, currency, …)". The VAT rate is the `VAT` key, not a constant in code; the constant is only the fallback when the row is missing.
- "Every RTK Query mutation defines correct `invalidatesTags`."
- "No hardcoded hex values or raw Tailwind colors — use tokens from `ui-tokens.md`."

**Events:** none emitted or consumed.

### 5.7 Audit

| Action | Entity | Payload |
| --- | --- | --- |
| `service.created` | `SERVICE` | `after`: name, code, description, defaultFrequency, prices |
| `service.updated` | `SERVICE` | the changed ones of that list, before and after |
| `service.archived`, `service.unarchived` | `SERVICE` | none |
| `service.deleted` | `SERVICE` | `before`: the full list |
| `servicepackage.created` | `SERVICE_PACKAGE` | `after`: name, tagline, prices, lines |
| `servicepackage.updated` | `SERVICE_PACKAGE` | the changed ones, before and after |
| `servicepackage.archived`, `servicepackage.unarchived` | `SERVICE_PACKAGE` | none |
| `servicepackage.deleted` | `SERVICE_PACKAGE` | `before`: the full list |
| `deal.updated` (existing) | `DEAL` | allow list gains `vatMode` and `catalogItem` (`{ kind, id, name } \| null`) |

`prices` is `{ interval, currency, amount, vatMode }[]` and `lines` is `{ serviceId, included, note }[]`, in order. Both get their own payload types in `audit.types.ts` (`CatalogPriceValues`, `PackageLineValues`), as `ReminderRuleValues` did. `AUDIT_FIELD_ALLOW_LIST` gains the ten catalog actions and the two deal fields. The stored deal split is derived, so `vatRate`, `netAmount` and `vatAmount` are not audited separately; `amount`, `currency` and `vatMode` are. Catalog text holds no personal data, so names and notes may be logged in the audit row. Server logs carry ids and counts only. Reorder writes a log line, not an audit row, as lead sources and stages do.

### 5.8 Constants (`common/constants.ts`)

`SERVICE_NAME_MAX_LENGTH = 120`, `SERVICE_CODE_MAX_LENGTH = 20`, `SERVICE_DESCRIPTION_MAX_LENGTH = 1000`, `PACKAGE_NAME_MAX_LENGTH = 60`, `PACKAGE_TAGLINE_MAX_LENGTH = 120`, `PACKAGE_LINE_NOTE_MAX_LENGTH = 120`, `CATALOG_SERVICES_MAX = 200`, `CATALOG_PACKAGES_MAX = 30`, `PACKAGE_SERVICES_MAX = 40`. `DEFAULT_VAT_RATE = "5.00"` lives in `settings/vat.ts`. The client mirrors the length limits in `lib/constants.ts`; it has no VAT rate constant and always shows the rate the server returns.

### 5.9 Deal link and name

- **Link, not a copy** (question 3 answer). The deal stores only `serviceId` or `packageId`. Reads show the item's current name through `CatalogService.refs`, so a rename in the catalog shows on every deal, and staff cannot rename it on the deal: there is no name field to send. Quotations (19) are different: they copy name and price into their lines so a sent quotation never changes.
- The link and the price are independent. Picking fills the form (6.7); the server stores what the form sends. Changing the price, period or VAT option later keeps the link. Clearing the link keeps the price.
- An item in another company can never be linked (404-style 400 in 4.2, and `lockPickable` filters on `companyId`).

## 6. Frontend contract

Paths are `client/src/...`. Every primitive needed is already installed: `table`, `dialog`, `sheet`, `alert-dialog`, `dropdown-menu`, `combobox`, `collapsible`, `input`, `input-group`, `textarea`, `select`, `switch`, `badge`, `skeleton`, `alert`, `sonner`. Nothing new to install. No `dark:` classes, no raw colours, no gradients, and `components/ui` is not edited.

### 6.1 RTK Query: `store/api/catalogApi.ts`

| Endpoint | Tags |
| --- | --- |
| `listServices({ archived })` | provides `Service` `LIST` and each id |
| `createService`, `updateService`, `archiveService`, `unarchiveService`, `deleteService` | invalidate `Service` `LIST` and the id, and `ServicePackage` `LIST` (lines show service names, archived marks and separate prices), and `{ Deal, CATALOG }` (`catalogItem.name` and `archived` show on deals; see below) |
| `orderServices({ ids })` | optimistic in `onQueryStarted` on the active list, undone on error; invalidates `Service` `LIST` and `CatalogOptions` |
| `listPackages({ archived })` | provides `ServicePackage` `LIST` and each id |
| `createPackage`, `updatePackage`, `archivePackage`, `unarchivePackage`, `deletePackage` | invalidate `ServicePackage` `LIST` and the id, `Service` `LIST` (`usage.packages`), and `{ Deal, CATALOG }` as above |
| `orderPackages({ ids })` | as `orderServices`, on packages |
| `listCatalogCurrencies()` | provides `Setting` `CURRENCY` (the tag the currencies page already invalidates) |
| `catalogOptions()` | provides `CatalogOptions`, `Service` `LIST`, `ServicePackage` `LIST`, `Setting` `VAT`. Every catalog mutation above invalidates it through those tags |
| `previewCatalogVat({ currency, lines })` | a `query` with a POST body, no tags, `keepUnusedDataFor: 30` |

Add `CatalogOptions` to `TAG_TYPES`. "Each open deal" means: every deal list and deal detail query also provides `{ type: "Deal", id: "CATALOG" }`, and the catalog edit, archive, unarchive and delete mutations invalidate that one tag, so linked names and archived marks refresh without knowing which deals are linked.

**`dealsApi.ts` changes:** `createDeal`, `updateDeal` and the conversion mutation additionally invalidate `Service` `LIST` and `ServicePackage` `LIST` when the request sends `serviceId` or `packageId` (the `usage.deals` counts). New `previewDealVat({ currency, amount, vatMode })`, a POST `query`, no tags.

### 6.2 Navigation and pages

- `SETTINGS_ITEMS` gains **Services** (`/settings/services`, `Briefcase01Icon`) and **Packages** (`/settings/packages`, `PackageIcon`), both `requires: { module: "CATALOG", action: "view" }`, after Deal stages. `PAGE_META` entries "Services" and "Packages".
- Each page: `PermissionGate module="CATALOG" action="view"` with `AccessDenied`, one `ContentSurface`, then `ServicesManagement` or `PackagesManagement`.
- Roles matrix: `CATALOG` description becomes "Services, packages and default prices. Edit changes default prices. View lets staff pick them on deals. Scope does not apply".
- `lib/catalog.ts`: `FREQUENCY_LABEL` (One time, Monthly, Quarterly, Yearly), `PRICE_LABEL` ("One-time price", "Monthly price", "Quarterly price", "Yearly price"), `INTERVAL_ORDER`, `VAT_MODE_LABEL` ("VAT added", "VAT included"), `VAT_MODE_SUFFIX` ("+ VAT", "incl. VAT").

### 6.3 Settings > Services (`components/catalog/`)

**Top.** A one-line hint on the left, `text-sm text-muted-foreground`: "What you sell. Prices are per period, with VAT added or included. Deals and quotations pick from this list." On the right, the solid blue **Add service** button with icon (`PermissionGate CATALOG create`, `max-md:h-9`) and an outline refresh `icon-sm`.

**`ServiceTable`**, modelled on `LeadSourceTable`: full width, no frame, rows `h-11 border-border/60 hover:bg-muted/40`, header `h-10 text-xs font-medium text-muted-foreground`.

| Column | Content |
| --- | --- |
| (handle) | Drag handle, only with `actions.edit` (`aria-label="Reorder <name>"`) |
| Service | Name `font-medium truncate`; code after it as `text-xs text-muted-foreground` |
| Work done | `FREQUENCY_LABEL`, muted |
| Prices | `CatalogPrices`: each price as `MoneyValue` of `amount` with its period suffix and the muted VAT suffix (`AED 1,500/m + VAT · AED 4,200/q incl. VAT`; one-time has no period suffix), right-aligned; none: "Price on request", muted |
| In use | "2 packages · 3 deals", or empty, muted, `md` and up |
| (menu) | `ghost icon-sm`, "Actions for <name>": Edit, Move up, Move down, Archive, Delete (destructive, shown only with `actions.delete`; without it, a disabled item "Delete" with the hint "In use. Archive it instead") |

Drag, Move up and Move down, `usePendingOrder`, focus return and announcements work exactly as in `LeadSourceTable`. Reordering is off while saving or fetching. On a phone the Prices column wraps under the name.

**Archived.** Below the table, a `Collapsible` "Archived (3)" (ghost trigger with chevron, hidden when there are none). It loads `listServices({ archived: true })` only when opened. Rows have no handle, and the menu has Unarchive and Delete.

**`ServiceFormDialog`** (`Dialog` with `ScrollDialogContent`), title "Add service" or "Edit service". Fields have visible labels, errors sit under each field with `role="alert"`, and only Name is marked required.

1. **Name**: `Input`, placeholder "VAT return filing".
2. **How often is the work done?**: `ChoiceButtons` One time, Monthly, Quarterly, Yearly. Hint: "Used when you add this service to a client. Billing can follow a different period."
3. **Prices**: `CatalogPriceFields` (6.5).
4. **More details** (collapsed): **Code**, `Input` with upper case shown, hint "Optional. Short code, for example VAT-Q"; **Description**, `Textarea` 3 rows, hint "Shown on quotations".
5. Footer: **Cancel** (outline) and the solid blue **Save**, disabled until something changed and while saving.

Edit sends only changed fields plus `version`. `prices` is sent whole when any price or VAT option changed. A 409 version error keeps the dialog open and shows "This service was just changed" above the footer with **Reload**. Field 409s (name, code) go to their field.

**`ArchiveCatalogItemDialog`** (`AlertDialog`): "Archive VAT return filing?" / "It won't be offered on new deals and quotations. Packages and deals that have it keep it. You can unarchive it at any time." Cancel and **Archive**.
**`DeleteCatalogItemDialog`** (`AlertDialog`): "Delete VAT return filing?" / "This can't be undone. Archive it instead if you may need it again." Cancel and destructive **Delete**.

### 6.4 Settings > Packages

**Top.** Hint: "Bundles of services with their own default price. Staff can change the price on a deal. Not included services show as 'not included' when packages are compared on a quotation." On the right, the solid blue **Add package** (create only) and refresh.

**`PackageTable`**, the same pattern and drag as `ServiceTable`:

| Column | Content |
| --- | --- |
| (handle) | as above |
| Package | Name `font-medium`; tagline under it `text-xs text-muted-foreground truncate` |
| Includes | "6 services", plus " · 2 not included" when there are any, muted |
| Price | `CatalogPrices` of the package; under it, muted `text-xs`: "Separately AED 2,300/m excl. VAT" from `separatePrices` (only for intervals the package also has a price for) |
| In use | "3 deals" or empty, muted, `md` and up |
| (menu) | Edit, Move up, Move down, Archive, Delete |

The archived `Collapsible` works as on Services.

**`PackageFormSheet`** (wide right `Sheet`, `AccountFormSheet` pattern), title "Add package" or "Edit package". It is stacked in three sections with a `text-base font-semibold` heading each and a lot of air:

1. **Details**: Name (required), Tagline (hint "One line under the name, for example 'For new companies'").
2. **Prices**: `CatalogPriceFields`. Under it, muted, from the saved package: "If bought separately: AED 2,300/m · AED 6,600/q, excl. VAT", or nothing for a new package.
3. **What's included**: `PackageServiceLines`.
   - One row per line: drag handle (`aria-label="Reorder <service>"`), service name with a small muted "Archived" when archived, a `Switch` "Included" (`aria-label="<service> included"`), an `Input` "Note" (placeholder "Optional, for example 'Up to 50 invoices a month'", `h-8`), and a `ghost icon-sm` remove button "Remove <service>". Rows are separated by `divide-y divide-border/60`, with no boxes. Below `md` the note goes under the name.
   - A switched-off row shows its name in `text-muted-foreground` with the hint "Shown as not included".
   - Below the rows: a `Combobox` **Add a service** over the active services not yet in the package (search by name and code), with the price shown muted in each option. The new line goes last and is included.
   - Keyboard path for order: the drag handle supports the keyboard (dnd-kit `KeyboardSensor`), and each row's menu has Move up and Move down, as in the settings lists.
   - Error under the section: "Include at least one service".
4. Footer: **Cancel** and the solid blue **Save**, as in the service dialog. Edit sends `services` whole when any line changed.

### 6.5 Shared pieces

| Component | Job |
| --- | --- |
| `CatalogPriceFields` | **Currency** `Select` (active currencies from `listCatalogCurrencies`, labels from `currencyLabel`; hidden when only one is active and the item has no other; a turned-off stored currency shows "(turned off)"). Then four rows, one per interval in `INTERVAL_ORDER`: label `PRICE_LABEL`; an `InputGroup` with the currency code as prefix and `inputMode="decimal"`, `tabular-nums`, placeholder "Not offered"; next to it a `VatModeField` (compact, `h-8`, shown once the row has an amount). Under each filled row, a `VatSplitLine`. Hint: "Leave empty if you don't sell it this way." The amount stays text and is never turned into a number. Below `sm` the VAT option goes under the amount |
| `VatModeField` | A two-option `ChoiceButtons` (or `Select` in compact mode): "VAT added" / "VAT included", `aria-label="VAT for <label>"`. Default "VAT added" |
| `VatSplitLine` | One muted `text-xs tabular-nums` line from the server: "Net AED 476.19 · VAT 5% AED 23.81 · Total AED 500.00". `aria-live="polite"`. While a new figure is being worked out it keeps the last line at reduced opacity; nothing while the amount is empty or invalid; "VAT could not be worked out" on error (Save stays allowed, the server computes on save anyway) |
| `useVatPreview` | Debounces (300 ms) the amounts and VAT options of a form and calls `previewCatalogVat` or `previewDealVat`; skips amounts that fail `AMOUNT_PATTERN`. It never computes anything itself. For a saved, unchanged price it uses the `split` already in the response instead of calling |
| `CatalogPrices` | The read-only list of `MoneyValue`s with period and VAT suffix separated by `·`, or "Price on request" |
| `useCatalogReorder` | The shared reorder logic of both tables (pending order, optimistic save, focus return), taken from `LeadSourcesManagement` so it is not copied twice |

### 6.6 States (catalog pages)

- Loading: 8 `Skeleton h-11` with `aria-busy` and `aria-label="Loading services"` (or "packages").
- Error with no data: a destructive `Alert` "Services could not be loaded" with Retry. Error after data: the could-not-be-refreshed alert above the last rows.
- Empty: `rounded-xl bg-muted/40 p-6`. Services: "No services yet. Add the services you sell." Packages: "No packages yet. A package bundles services at one price." Each has its Add button when allowed.
- Read-only (no `CATALOG.edit`): no handles, no menus, no Add. One muted line under the list: "You can see the catalog. Ask an admin to change it."
- Currencies failed to load inside a form: "Currencies could not be loaded." with Retry, and Save stays disabled.

### 6.7 Deals: picker, VAT and display

**`CatalogItemPicker`** (`components/catalog/`), a `Combobox` labelled **Service or package**, placed above the Value fields in `DealFormSheet` and in the Deal section of `ConvertLeadDialog` (after Title, before `DealValueFields`; the registry's "do not change the field order" note is updated by docs-keeper).

- Options from `catalogOptions()`, in two groups, "Services" and "Packages", searchable by name and code. Each option shows the name and, muted, the default price for the deal's current period if there is one ("AED 2,000/m + VAT"), else the first price.
- Shown only inside `PermissionGate module="CATALOG" action="view"`. Without it: a read-only line with the linked item's name, or nothing when none is linked.
- The chosen item shows as its name, not as an editable text; a `ghost icon-sm` "Clear service or package" removes the link. A linked archived item shows "<name> (archived)" and can be cleared, but is not in the list, so it cannot be re-picked after clearing.
- Loading: the combobox is disabled with "Loading…". Error: "Services could not be loaded" with Retry; the rest of the form still works.
- Empty catalog: "No services in the catalog yet" (with "Add services in Settings" link only for `CATALOG.create`).

**Fill rules (client, form state only; the server does not enforce them).**

1. On pick, if the item has a price for the deal's current billing period, fill amount, currency and VAT option from it. Otherwise fill from the item's price for its `defaultFrequency` (services) or the first price in `INTERVAL_ORDER`, and set the billing period to match. An item with no prices fills nothing; the amount stays as it was.
2. If the item's currency is not active, fill nothing and show under the picker "This price is in <code>, which is turned off. Enter the value yourself."
3. While the link is set and the amount has not been typed over since the last fill, changing the billing period refills from that period's price (if any). Once staff type in Value, period changes never overwrite it.
4. Picking another item replaces the link and refills by rule 1. Clearing the link changes no figure.
5. The deal title is never filled or changed by the picker.

**`DealValueFields`** gains the `VatModeField` ("VAT added" / "VAT included") next to Value and a `VatSplitLine` under the row, through `useVatPreview` with `previewDealVat`. The `value` shape gains `vatMode`. On save the form sends `amount`, `currency`, `billingInterval`, `vatMode`, and `serviceId` / `packageId` only when the link changed.

**Display.**

- `DealOverview`: a "Service or package" row (name, "Archived" muted when archived, or "None"), and the value as three figures: "Net AED 476.19 · VAT 5% AED 23.81 · Total AED 500.00" (from `netAmount`, `vatRate`, `vatAmount`, `totalAmount`).
- `DealHeader`, `DealTable`, `DealBoardCard`, `AccountDealsTab`: the amount as typed with its period suffix and the muted VAT suffix ("AED 500/m incl. VAT"), so staff see the figure they agreed. The linked item's name shows muted under the title in the table and on the card when set.
- `HistoryEntry`: renders the `vatMode` and `catalogItem` changes ("VAT: added → included", "Service or package: none → Starter").

### 6.8 Types and constants

`client/src/types/index.ts` mirrors 4.3. No client money maths: every net, VAT and total string comes from the server.

## 7. Tests

Lean testing (developer decision): cheap pure unit specs, then the orchestrator's rolled-back run on the dev DB, then the manual test. The build plan names no test for 18, so the manual test below is this plan's own.

- `common/vat.spec.ts`:
  - 500 `INCLUDED` at 5%: 476.19 / 23.81 / 500.00. 500 `ADDED` at 5%: 500.00 / 25.00 / 525.00.
  - Half-up at the boundary: `0.10` `ADDED` at 5% gives VAT 0.01 (0.005 rounds up); `0.30` `INCLUDED` gives net 0.29, VAT 0.01; net + VAT always equals the typed figure for `INCLUDED`.
  - Rate 0: VAT 0 for both. A zero-decimal currency (JPY 1000 `INCLUDED`): net 952, VAT 48.
  - Decimal strings only: `12345678901.99` keeps every digit, no float drift.
- `settings/vat.spec.ts`: `parseVatSetting` accepts `"5.00"`, `"0"`, `"100"`; refuses `-1`, `101`, `"5.123"`, non-objects; missing row falls back to `"5.00"`.
- `deals/deal-money.spec.ts` (extended): when the split is recomputed (amount set, VAT option or currency changed with an amount) and when it is kept (other field edits); clearing the amount clears the split.
- `deals/deal-catalog-link.spec.ts` (pure part of the 4.2 checks): both ids sent; setting one clears the other; unchanged link without `CATALOG.view` allowed; changed or cleared without it refused (403); archived newly linked refused, already linked kept.
- `catalog/catalog-prices.spec.ts`:
  - `diffPrices`: insert, update, delete, no change; a VAT option change alone is an update; a currency change keeps the amounts and VAT options.
  - The duplicate-interval check, the decimals rule (JPY) and normalisation (`1500` becomes `1500.00`).
  - `separatePrices`: the sum of nets per interval using Decimal strings (`0.10 + 0.20 = 0.30`, no float drift); a mix of `ADDED` and `INCLUDED` sums nets (525 incl. + 500 added = 1000.00 net); an interval with a service missing a price is left out; not-included lines and other currencies never count; archived services count.
  - Line checks: none included, a duplicate, an archived service newly added versus already there.
- `catalog/catalog-actions.spec.ts`: `actions` for Admin, Manager, Sales and a custom role with edit but not delete; `delete` false while a service is in a package or on a deal, and while a package is on a deal.
- `common/money.spec.ts`: the moved helpers keep the existing `deal-money` cases (moved, not rewritten).
- `seed/catalog.spec.ts`: the starter list is inserted on an empty company only; never after one service exists, archived included. The `VAT` setting row is written only when absent.
- `audit.spec.ts`: the ten catalog actions, their allow lists, and the two new `deal.updated` fields.

**Rolled back on the dev DB (orchestrator):** both migrations' CHECKs and the partial unique code index; the deal backfill (every deal with an amount has `ADDED`, rate 5.00, net = amount, VAT = 5% rounded; a row breaking `Deal_vat_split` or `Deal_one_catalog_item` is refused); the seed run twice; create, edit with a stale version, reorder with a stale list, archive, unarchive at the limit, delete of a service in a package (refused), of an item linked to a deal (refused with the count) and of a free one; a deal linked to another tenant's service is refused; another tenant's ids give 404; row counts unchanged afterwards.

**Manual (developer)**

1. As Admin, open Settings > Services: the ten starter services, no prices. Give Accounting and bookkeeping a monthly price of 1500 "VAT added" and a quarterly price of 4200 "VAT included". While typing, the split shows under each: "Net AED 1,500.00 · VAT 5% AED 75.00 · Total AED 1,575.00" and "Net AED 4,000.00 · VAT 5% AED 200.00 · Total AED 4,200.00". The row shows `AED 1,500/m + VAT · AED 4,200/q incl. VAT`.
2. Type 500 "VAT included" on a price: the split shows 476.19 / 23.81 / 500.00. Switch to "VAT added": 500.00 / 25.00 / 525.00.
3. Add "Audit support (large companies)" with code `AUD-L` and a yearly price. Try a second service with the same name, then the same code: each is refused on its field.
4. Drag VAT return filing to the top, reload: it stays there. Do the same with Move up and Move down from the row menu, and once with the keyboard only.
5. Settings > Packages: add Starter with Accounting and bookkeeping and VAT return filing included, Corporate tax return not included with the note "Available as an extra", and a price of 2000 a month "VAT added". The row shows "Separately AED …/m excl. VAT" when every included service has a monthly price.
6. As Sales, open a deal and pick Starter under "Service or package": Value becomes 2,000, period Monthly, "VAT added", with the split under it. Change the value to 1,800 and save: the deal shows Starter and 1,800; Settings > Packages still shows Starter at 2,000. The name Starter cannot be typed over on the deal.
7. As Admin, rename Starter to "Starter plus": the deal from step 6 now shows "Starter plus". Archive it: the deal still shows it, marked Archived, and a new deal cannot pick it. Try to delete it: refused, "on 1 deal". Unarchive it.
8. Convert a lead and pick a service in the Deal section: the new deal is linked and its value filled.
9. Try to delete VAT return filing: refused, naming Starter. Archive it instead: it leaves the list, appears under Archived, and Starter still shows it marked Archived. Unarchive it: it comes back at the end.
10. Open the same service in two browser tabs, save in one, then save in the other: "This service was just changed", with Reload.
11. Settings > Currencies: turn on EUR. Give a new service EUR prices. Turn EUR off: the service keeps its EUR prices and can still be edited.
12. Type `12.5` and `abc` as prices: `AED 12.50` is saved; `abc` is refused under the field.
13. An existing deal from before this feature shows "VAT added" and the same value as before, with net equal to that value.
14. As Manager and as Sales: both catalog pages are read-only (no Add, no handles, no menus), but both can pick an item and change the price on a deal they can edit. As Service staff: no Services or Packages tab, and `/settings/services` shows Access denied.
15. On a phone (390 px): both lists, the service dialog with VAT options, the package sheet (adding a service, switching one to not included), and the deal sheet with the picker and split.

**Deferred to the combined test pass:** every route per built-in role and a custom role (including a custom role with `DEALS.edit` and no `CATALOG.view` changing a link: 403); other-tenant ids on every route; the database checks; real concurrency (two admins, delete against add-to-package, delete against a deal link, reorder against archive); volume at 200 services.

## 8. Work split

1. `db-schema`: the `VatMode` enum, the audit enum values, the five models and back-relations, the `Deal` fields, relations and indexes, migration 1 (catalog, raw SQL) and migration 2 (deal columns, backfill, CHECKs), the `VAT` setting in `seed-settings.ts` with its summary field, `seed/catalog.ts` with its `runSeed` call and summary field, `seed-dev-catalog.ts`, `seed-dev-deals.ts` updated for the split and links (it needs `common/vat.ts`, so `backend-api` writes that file first or `db-schema` waits for it), then generate the client.
2. In parallel, both against sections 3 to 6:
   - `backend-api`, in this order: `common/money.ts` (moving the helpers, deals updated, specs moved); `common/vat.ts` with specs (first, as the dev seed uses it); `settings/vat.ts` and `SettingsService.vatRate`; constants; `catalog-prices.ts` with specs; DTOs; `CatalogUsageRegistry`; `CatalogService` (services, then packages, then reorder, archive and delete, then `options`, `refs`, `lockPickable`, the VAT preview); controller; `GET /catalog/currencies`; deals (DTO fields, split on write, link checks, `catalogItem` on reads, `countCatalogLinks` registered, `POST /deals/vat-split`, conversion passes the fields through); audit types and allow lists; specs.
   - `frontend-ui`: types and constants; `catalogApi.ts` and the `dealsApi.ts` changes; `lib/catalog.ts`; `CatalogPrices`, `VatModeField`, `VatSplitLine`, `useVatPreview`, `CatalogPriceFields`, `useCatalogReorder` (with `LeadSourcesManagement` moved onto it only if that needs no behaviour change; otherwise left as it is); Services page, table, dialog and archive and delete dialogs; Packages page, table, sheet and `PackageServiceLines`; `CatalogItemPicker`; `DealValueFields`, `DealFormSheet`, `ConvertLeadDialog`, `DealOverview`, `DealHeader`, `DealTable`, `DealBoardCard`, `AccountDealsTab`, `HistoryEntry`; navigation, `PAGE_META` and the roles matrix text.
3. `test-writer`: not run.
4. Typecheck, lint, build and unit tests; the orchestrator's rolled-back DB run; the developer's manual test; one `invariant-reviewer` pass (focus: 5.3 money and VAT maths, no client maths, 5.4 delete rules and the usage registry, 5.5 locks, the `CATALOG.view` check on deal links, company filter on every query).
5. `docs-keeper`: build plan, tracker, registry (`ServiceTable`, `PackageTable`, `ServiceFormDialog`, `PackageFormSheet`, `PackageServiceLines`, `CatalogPriceFields`, `CatalogPrices`, `VatModeField`, `VatSplitLine`, `useVatPreview`, `CatalogItemPicker`, `useCatalogReorder`; `DealValueFields` and `ConvertLeadDialog` entries updated). The orchestrator updates `db-schema.md`, `architecture.md` and `project-overview.md` for the conflicts below.

**What later features build on**

| Feature | Uses |
| --- | --- |
| 19 Quotations | `CatalogService.options` (the same picker data) and `lockPickable`. `QuotationItem.serviceId` / `packageId` (`Restrict`) copy name, description, price and VAT option, so later catalog changes never alter a quotation; staff may change the price, never the package name (question 3 answer). VAT on each line from `splitVat` at the `VAT` setting's rate, stored per line (`vatRate`). A quotation from a linked deal starts with that item and the deal's price. 19 adds the screen that changes the VAT rate. Package lines feed the comparison cards. Registers a `quotations` usage counter |
| 21 Onboarding, 24 Client services | `ClientService.serviceId` (`Restrict`); its frequency starts from `Service.defaultFrequency`; billing interval and price come from the accepted quotation, not the catalog. Registers a `clientServices` counter |
| 25 Service reminders | `ReminderRule.serviceId` / `packageId` filters (`Restrict`), the "default reminder rules" of a service. Registers a `reminderRules` counter |
| 26 Dashboard & Reports | Pipeline and forecast figures sum `Deal.netAmount` per currency, never `amount` or `totalAmount` (5.3) |

## 9. Open questions

Each had one recommendation, and the plan was first written with it. The developer's answers follow the list.

1. **Which billing periods should prices have?** **Recommended:** one-time, monthly, quarterly and yearly, the same four as on deals, for both services and packages. Half-yearly is not offered. Tell us if you bill some clients every six months.
2. **Are catalog prices with or without VAT?** **Recommended: without VAT.** The 5% VAT is added on the quotation, so the same price works for every client and the quotation shows VAT on its own line.
3. **Does a package have its own price, or is it the total of its services?** **Recommended: its own fixed price per period**, which is usually a discount. The screen shows what the services would cost separately, so you can see the saving.
4. **Who may change prices, and who may see them?** **Recommended:** Admins (and the Super Admin) change them. Managers and salespeople can see the list, because they quote from it. Service staff don't see prices. These are the permissions already set up, and you can change them under Roles.
5. **What happens to a service you stop offering?** **Recommended: archive it.** It disappears from new quotations but stays on old quotations and clients, with its history. Delete is only possible while nothing uses it, for example a service added by mistake. A service that is in a package must be taken out of it first.
6. **Should each service carry its own reminder settings now?** For example "remind 14 and 3 days before the VAT return is due". **Recommended: no, in feature 25**, when service deadlines exist. In this feature a service only says how often the work is done.
7. **Should we start you with a list of common services?** **Recommended: yes.** Ten usual UAE services (bookkeeping, VAT registration and returns, corporate tax registration and return, financial statements, audit support, payroll and WPS, goAML registration, transfer pricing), without prices. You rename, price, archive or delete them. We would not add packages for you.
8. **Which currency are prices in?** **Recommended: one currency per service or package, AED by default.** Each price remembers its currency, so prices in USD for some clients can be added later without changing anything you entered.
9. **Do prices differ by client size, for example by turnover or number of invoices?** **Recommended: not in the catalog for now.** The catalog holds your standard price, and the quotation (feature 19) lets you change the price or give a discount for one client. If you use fixed tiers, tell us and we will plan them.
10. **Do services need a short code?** **Recommended: optional**, hidden under "More details". It helps later to match your Tally item names. Most people can leave it empty.

### Developer answers (2026-12-18)

- **Q1, Q5, Q6, Q7, Q8, Q9, Q10: as recommended.** The plan already follows them. Q5 now also counts deals as "in use" (5.4).
- **Q2, VAT: a choice on every price.** Each catalog price, and each deal, has a VAT option: "VAT included" (the 5% is inside the figure: 500 incl. = 476.19 net + 23.81 VAT) or "VAT added" (500 + 5% = 525). Planned as:
  - `VatMode` enum (`ADDED`, `INCLUDED`) on `ServicePrice`, `ServicePackagePrice` and `Deal`. **Default `ADDED`** for new prices and deals, and for all existing deals in the backfill, because until now `Deal.amount` meant the price without VAT.
  - The rate comes from the `VAT` setting. It did not exist yet in code (only in `db-schema.md`), so 18 adds the minimal version: the key, a parser, `SettingsService.vatRate`, a seeded `{ rate: "5.00" }` row and a 5.00 fallback. No screen to change it until 19.
  - All maths on the server in `common/vat.ts` with `Decimal`, half-up, to the currency's decimals (2 for AED; 0 for JPY-type currencies, which is how this plan reads "2 places" for currencies without decimals). For "included", net is rounded first and VAT is the remainder, so the parts always add up to the figure typed.
  - The split (net / VAT / total) shows under every price and deal value as it is typed, worked out by the server through two preview routes (`/catalog/vat-split`, `/deals/vat-split`), never in the browser.
  - Deals store the split (`vatRate`, `netAmount`, `vatAmount`). **Forecasts use `netAmount`** (VAT is not revenue). Today nothing sums deal values yet (the board counts deals, no forecast or report exists), so nothing changes in what staff see now; feature 26 must sum `netAmount`.
  - Catalog prices do not store the split; they are defaults and always show the current rate.
- **Q3, packages: default prices that staff can change on a deal; the name never changes.** A package has its own default price per period (as recommended). In 18 a deal gets an optional link to one service or package through a "Service or package" picker on the deal sheet and the convert dialog. Picking fills value, currency, billing period and VAT option from the default price for that period, all editable afterwards. **Decided: link only, showing the item's current name** (no name copy on the deal), so staff can never rename it on the deal and a catalog rename shows everywhere. Archived items stay shown on existing deals but cannot be picked for new ones. A linked item cannot be deleted (deals join the "in use" check through a usage registry). Quotations (19) reuse the picker, but copy name and price into their lines so a sent quotation never changes.
- **Q4, permissions: only Admin changes default prices.** `CATALOG.edit` (existing rows: Admin and Super Admin only) changes catalog defaults; `configure` stays unused. Sales, and anyone who can edit the deal, change the price on their deal, never the defaults. Managers and Sales see the catalog read-only. Service staff see no prices. Picking, changing or clearing a deal's catalog item also needs `CATALOG.view` (checked in the service), so a role without catalog access never handles catalog items.

**Picked here, not blocking (tell us if you want otherwise):**

- No third "No VAT" option. Some supplies (for example to clients abroad) may be zero-rated; if the firm needs that on deals or quotations, a `NONE` mode can be added later without changing stored rows.
- A deal keeps the VAT rate it was saved with; a later rate change only applies when its value, VAT option or currency is edited.
- Lists and boards show the deal value as typed with "+ VAT" or "incl. VAT"; the deal page shows net, VAT and total.
- The picker never changes the deal title.

### Settled here

- Settings > Services and Settings > Packages are two tabs, each a dense list with drag to reorder. Order matters, because pickers, quotations and comparison cards follow it.
- Archived items are in a closed "Archived" section under each list, not in a filter.
- A price of 0 is allowed (an included free item). A missing price means "Price on request".
- Each period's price is typed by hand. Quarterly is never worked out from monthly.
- Packages contain services only, never other packages, and need at least one included service.
- Services have no categories, colours or units in 18. Tag colours are reserved for tags (`ui-tokens.md`).
- Reordering is logged but not audited, as for lead sources and stages.
- A deal links to at most one catalog item; several items are quotation lines (19).

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| db-schema `Service`: `code` company-unique (required) | `code` optional, unique when set (partial index); name unique per company ignoring case (question 10) |
| db-schema `Service` and `ServicePackage`: `isActive` | `archivedAt`, following the archive invariant; no second on/off flag |
| db-schema `ServicePackagePrice`: interval `MONTHLY`, `QUARTERLY`, `YEARLY` | Any `BillingInterval`, one-time included, for packages and services (question 1) |
| db-schema: "`Service` may also carry a standalone list price per interval" | A `ServicePrice` table with the same shape as `ServicePackagePrice` |
| db-schema and architecture: prices have no currency | `currency` on every price row; one currency per item in 18 (question 8) |
| db-schema and architecture: prices have no VAT option; VAT only on quotation lines | `vatMode` on `ServicePrice`, `ServicePackagePrice` and `Deal` (question 2 answer) |
| db-schema `Deal`: `amount` is "price of one billing period", no VAT fields, no catalog link | `amount` is the figure as typed; adds `vatMode`, `vatRate`, `netAmount`, `vatAmount`, `serviceId?`, `packageId?` with CHECKs `Deal_vat_split` and `Deal_one_catalog_item` (question 2 and 3 answers) |
| build-plan 19 and plan 18 (first version): the VAT setting comes with quotations | The `VAT` key, parser and seeded 5.00 row come in 18; 19 adds the screen to change it |
| architecture data flow: "VAT from Setting" only for quotations | Deals and the catalog preview use the same setting through `SettingsService.vatRate` and `common/vat.ts` |
| db-schema `PackageService`: link with `included` | Adds `note`, `position`, `companyId`, and a unique `(packageId, serviceId)` |
| project-overview and extensibility rule 1: services have "default frequency and default reminder rules" | Frequency now; reminder rules per service in 25 (question 6) |
| project-overview pages: `/settings/services` holds "Service catalog and packages" | `/settings/services` and `/settings/packages`, two settings tabs |
| project-overview: Service staff have "no pricing access"; seeded `CATALOG` for Service staff is none | Kept: Service staff see no catalog. Feature 24 shows service names through client services, not the catalog |
| ui-registry `ConvertLeadDialog`: "Do not change the field order" | The Deal section gains "Service or package" between Title and `DealValueFields`; docs-keeper updates the note |
| code-standards module list omits `catalog` | `CLAUDE.md`: the architecture tree is complete; module `catalog/` |
| `GET /settings/currencies/options` needs `DEALS.view` | `GET /catalog/currencies` with `CATALOG.view` for the price forms |
| ui-registry planned `PackageCard` / `PackageComparison` | Feature 19, which uses `services[].included` and `note` from here |
| code-standards: `prisma migrate dev` | Hand-written SQL and `migrate deploy`, as in features 08 to 17 |

Proposed rows for the `CLAUDE.md` "Known conflicts" table, for the orchestrator to add once the developer has seen this amendment (this agent does not edit `CLAUDE.md`):

| Docs say | Use |
| --- | --- |
| db-schema `Deal` has no VAT fields or catalog link; VAT exists only on quotation lines | Plan 18: `vatMode` on catalog prices and deals; `Deal.vatRate`, `netAmount`, `vatAmount`, `serviceId?`, `packageId?`; forecasts sum `netAmount` (developer decision, 2026-12-18) |
| build-plan: the VAT setting comes with feature 19 | The `VAT` key and its 5.00 default come with feature 18; 19 adds the screen (developer decision, 2026-12-18) |
