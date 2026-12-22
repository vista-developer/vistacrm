# 21 Onboarding & Engagements

Written 2026-12-22 against the tree at `dd61f71` (features 18 to 20 built; 20 is `[~]`). Where the docs lag, the code and plans 18 to 20 are right. Every choice marked **(Q n)** waits for the developer's answer in section 9. The plan uses the recommended answer, so if the developer agrees nothing changes.

Words used in this plan:

- **Set up a client** (UI) = onboarding (code). It creates an **engagement**, the agreement to bill a company for the work in one accepted quotation.
- **Period** (UI) = `BillingCycle` (code). One period is billed once.
- **Waiting for first payment** (UI) = engagement `PENDING`.

## 1. Goal

On a deal whose quotation was accepted, an Admin presses **Set up client**. A side sheet takes four short steps: the company (shown read-only, with who gets the bills ticked), billing (one-time or monthly etc., price and VAT shown read-only from the accepted quotation; only the start date and an optional end date are asked), services (ticked from the quotation's lines, with how often each is done and, optionally, who does it), and a review. Saving creates the engagement as **Waiting for first payment**, its client services and its first period, and joins the first-payment proforma that already exists to that period, so the first period is billed by the existing proforma and nothing else. The deal's Overview shows a **Client setup** card. The company now shows under **Clients** (`/clients`), with Overview and Engagement tabs. The setup can be changed or cancelled while it waits for the first payment. A deal or company with a setup cannot be marked lost or archived until the setup is cancelled. Taking the first payment, moving the deal to Won and making the company Active stay in feature 22.

## 2. Scope

**In**

- Models `Engagement`, `BillingCycle` (first period only), `ClientService` (no service cycles), and `ProformaInvoice.billingCycleId` for the first-payment proforma (Q4).
- `billing` module: start data for the sheet, create, read, change and cancel a setup; joining the first-payment proforma to the first period.
- `client-services` module, minimal: rows written inside the setup transaction, and the catalog usage counter.
- `clients` module: read-only list and detail of companies that are clients or are being set up (Q7).
- Guards: a deal with a setup cannot be marked lost or archived; a company with a setup or an active engagement cannot be archived (Q10).
- Billing contacts: the setup ticks `Contact.isBillingContact` on the company's contacts.
- Client: `/clients` list and `/clients/[id]` with Overview and Engagement tabs; the setup sheet; the deal's Client setup card and header button; the Clients nav item; a link from the company page to its client page.
- Dev seed: one deal with an accepted quotation set up as a client, when the dev data has one.

**Out**

- Payments, `payment.recorded`, Engagement `ACTIVE`, Account `ACTIVE`, Deal `WON`, turning paid proformas and card payments into payments, later periods and the period generation job, linking `LATER_PERIOD` proformas to periods, the Billing tab, `/billing`: feature 22.
- Payment reminders and `engagement.created` planning: 23.
- Service cycles, the `/services` board, the Services tab, required assignees, service reminders: 24 and 25.
- Pausing, ending or churning a client, and changing an active engagement: 22 and later.
- Editing the price, VAT, currency or one-time/recurring choice in the setup: they come from the accepted quotation (Q2).
- Setting up a client with no accepted quotation (for example an existing client brought in by hand): not in v1 of this feature (Q1).
- Mixing one-time and recurring work in one engagement (Q5).
- Any change to the automatic first proforma or the client's `/q` and `/p` pages.

## 3. Prisma changes

Hand-written SQL applied with `prisma migrate deploy` (code-standards). Two migrations, because new enum values cannot be used in the transaction that adds them (as plan 20 A1 and A2).

Note on order: plan 20's deferred migration B2 is named `20261223090000_drop_quotation_allow_payment` and is not applied. These two are named after it on purpose; `migrate deploy` still applies B2 later, out of order, without trouble. `prisma migrate diff` keeps showing B2's one expected difference until then.

### 3.1 Migration `20261223120000_add_engagement_enums`

```prisma
enum EngagementStatus {
  PENDING   // set up, waiting for the first payment (UI "Waiting for first payment")
  ACTIVE    // first payment recorded (feature 22)
  PAUSED
  ENDED
}

enum BillingCycleStatus {
  UNPAID
  PARTIAL
  PAID
  WAIVED
}

enum ClientServiceStatus {
  ACTIVE
  PAUSED
  ENDED
}
```

`AuditEntity` gains `ENGAGEMENT` (`ALTER TYPE "AuditEntity" ADD VALUE 'ENGAGEMENT'`).

### 3.2 Migration `20261223120100_add_engagements`

```prisma
// One per deal: the agreement to bill a company for the accepted quotation of that deal. No ownerId:
// scope follows the deal's owner, as quotations and proformas do (Q11). Price, VAT, currency and
// interval are copied from the accepted quotation and never typed by a person.
model Engagement {
  id              String           @id @default(uuid()) @db.Uuid
  companyId       String           @db.Uuid
  accountId       String           @db.Uuid
  dealId          String           @unique @db.Uuid
  // The accepted quotation it was set up from. Restrict: an accepted quotation is never deleted while used.
  quotationId     String           @unique @db.Uuid
  // ONE_TIME or the recurring interval; replaces db-schema "mode + interval" (no impossible pair).
  billingInterval BillingInterval
  // First day of the first period (company date).
  startDate       DateTime         @db.Date
  // Recurring only (CHECK). Null: until stopped.
  endDate         DateTime?        @db.Date
  currency        String           @db.Char(3)
  vatRate         Decimal          @db.Decimal(5, 2)
  // Per period (the whole amount for one-time). amount = netAmount + vatAmount (CHECK).
  netAmount       Decimal          @db.Decimal(14, 2)
  vatAmount       Decimal          @db.Decimal(14, 2)
  amount          Decimal          @db.Decimal(14, 2)
  status          EngagementStatus @default(PENDING)
  // Feature 22 sets it with ACTIVE.
  activatedAt     DateTime?        @db.Timestamptz(3)
  endedAt         DateTime?        @db.Timestamptz(3)
  createdById     String           @db.Uuid
  createdAt       DateTime         @default(now()) @db.Timestamptz(3)
  updatedAt       DateTime         @updatedAt @db.Timestamptz(3)

  company        Company         @relation(fields: [companyId], references: [id], onDelete: Restrict)
  account        Account         @relation(fields: [accountId], references: [id], onDelete: Restrict)
  deal           Deal            @relation(fields: [dealId], references: [id], onDelete: Restrict)
  quotation      Quotation       @relation(fields: [quotationId], references: [id], onDelete: Restrict)
  createdBy      User            @relation("EngagementCreator", fields: [createdById], references: [id], onDelete: Restrict)
  cycles         BillingCycle[]
  clientServices ClientService[]

  @@index([companyId, status])
  @@index([accountId])
  @@index([createdById])
}

// One payable period. Feature 21 writes only the first (sequence 1); feature 22 generates the rest
// and keeps paidAmount and status from payments (never set by hand).
model BillingCycle {
  id           String             @id @default(uuid()) @db.Uuid
  companyId    String             @db.Uuid
  engagementId String             @db.Uuid
  // 1 for the first period, then 2, 3 ...
  sequence     Int
  periodStart  DateTime           @db.Date
  // Null exactly for one-time work (service rule; the cycle has no interval of its own).
  periodEnd    DateTime?          @db.Date
  // Q6: the first day of the period.
  dueDate      DateTime           @db.Date
  currency     String             @db.Char(3)
  netAmount    Decimal            @db.Decimal(14, 2)
  vatAmount    Decimal            @db.Decimal(14, 2)
  amount       Decimal            @db.Decimal(14, 2)
  paidAmount   Decimal            @default(0) @db.Decimal(14, 2)
  status       BillingCycleStatus @default(UNPAID)
  createdAt    DateTime           @default(now()) @db.Timestamptz(3)
  updatedAt    DateTime           @updatedAt @db.Timestamptz(3)

  company    Company           @relation(fields: [companyId], references: [id], onDelete: Restrict)
  // Cascade only matters when a setup still waiting for its first payment is cancelled.
  engagement Engagement        @relation(fields: [engagementId], references: [id], onDelete: Cascade)
  proformas  ProformaInvoice[]

  @@unique([engagementId, periodStart])
  @@unique([engagementId, sequence])
  @@index([companyId, status, dueDate])
}

// A service the client bought. Feature 24 adds service cycles, the board and a required assignee.
model ClientService {
  id           String              @id @default(uuid()) @db.Uuid
  companyId    String              @db.Uuid
  engagementId String              @db.Uuid
  // Copy of Engagement.accountId, for the client's services list (24) without a join.
  accountId    String              @db.Uuid
  serviceId    String              @db.Uuid
  // How often the work is done; independent of billing. Default: Service.defaultFrequency.
  frequency    BillingInterval
  startDate    DateTime            @db.Date
  endDate      DateTime?           @db.Date
  // Optional now (Q8).
  assigneeId   String?             @db.Uuid
  status       ClientServiceStatus @default(ACTIVE)
  createdAt    DateTime            @default(now()) @db.Timestamptz(3)
  updatedAt    DateTime            @updatedAt @db.Timestamptz(3)

  company    Company    @relation(fields: [companyId], references: [id], onDelete: Restrict)
  engagement Engagement @relation(fields: [engagementId], references: [id], onDelete: Cascade)
  account    Account    @relation(fields: [accountId], references: [id], onDelete: Restrict)
  // Restrict: a service a client uses cannot be deleted (counted through CatalogUsageRegistry).
  service    Service    @relation(fields: [serviceId], references: [id], onDelete: Restrict)
  assignee   User?      @relation("ClientServiceAssignee", fields: [assigneeId], references: [id], onDelete: Restrict)

  @@unique([engagementId, serviceId])
  @@index([companyId, assigneeId])
  @@index([accountId])
  @@index([serviceId])
}
```

`ProformaInvoice` gains:

```prisma
  // The period this proforma bills. Feature 21 sets it on the first-payment proforma; 22 on later periods.
  billingCycleId  String?         @db.Uuid
  billingCycle    BillingCycle?   @relation(fields: [billingCycleId], references: [id], onDelete: SetNull)
  @@index([billingCycleId])
```

Back relations: `Account.engagements`, `Account.clientServices`, `Deal.engagement Engagement?`, `Quotation.engagement Engagement?`, `Service.clientServices`, `User` relations `EngagementCreator` and `ClientServiceAssignee`, `Company` lists.

**Raw SQL in the migration**

| Name | Rule |
| --- | --- |
| `Engagement_amounts` | `netAmount >= 0 AND vatAmount >= 0 AND amount = netAmount + vatAmount AND vatRate BETWEEN 0 AND 100` |
| `Engagement_end` | `endDate IS NULL OR ("billingInterval" <> 'ONE_TIME' AND "endDate" >= "startDate")` |
| `Engagement_activated` | `"status" = 'PENDING' OR "activatedAt" IS NOT NULL` (anything past PENDING was activated once) |
| `BillingCycle_amounts` | `netAmount >= 0 AND vatAmount >= 0 AND amount = netAmount + vatAmount AND paidAmount >= 0 AND paidAmount <= amount` |
| `BillingCycle_period` | `sequence >= 1 AND (periodEnd IS NULL OR periodEnd >= periodStart)` |
| `ClientService_dates` | `endDate IS NULL OR endDate >= startDate` |
| `ProformaInvoice_one_live_per_cycle` | partial unique index on `("billingCycleId") WHERE "billingCycleId" IS NOT NULL AND "status" <> 'CANCELLED'` |
| (no CHECK) | A proforma is joined only to a period of its own deal; the database cannot check that across tables, so `linkFirstToCycleWithin` does (5.5) |

The proforma freeze trigger (`proforma_frozen`) does not list `billingCycleId`, so the link can be written on sent and cancelled rows without changing the trigger (plan 20, 5.17). An `ON DELETE SET NULL` from cancelling a setup also passes it. Verify both in the rolled-back run.

After applying: `prisma migrate diff` from the migrations to the schema must be empty apart from B2's known difference (library-docs, Prisma).

### 3.3 Seed

- No change to `built-in-roles.ts` (Q3): `BILLING` create stays Admin only; Super Admin bypasses.
- New `prisma/seed/seed-dev-engagements.ts`, called after `seed-dev-quotations.ts`: for the first dev deal with an `ACCEPTED` quotation and no engagement, create one engagement with start date = today, its first period, client services from the quotation's lines, the primary contact as billing contact, and the link to a live first-payment proforma when one matches. Idempotent (skip when the deal has an engagement). Writes through Prisma directly like the other dev seeds, with the same amounts rule as 5.4.

## 4. API contract

All bodies are validated with `class-validator`; the envelope is `{ success, data }`. Dates are `YYYY-MM-DD` company dates, validated with `@Matches(DATE_PATTERN)` like the existing DTOs. Money is a decimal string. "Out of scope" is always 404, never 403 (as plans 19 and 20).

### 4.1 Billing routes (`server/src/billing/`, `EngagementsController`)

| Method and path | Guard | Body / query | `data` |
| --- | --- | --- | --- |
| `GET /deals/:dealId/onboarding` | `@RequirePermission(BILLING, 'create')` | none | `OnboardingStart` |
| `POST /deals/:dealId/engagement` | `@RequirePermission(BILLING, 'create')` | `OnboardClientDto` | `EngagementDetail` (201) |
| `GET /deals/:dealId/engagement` | `@RequirePermission(BILLING, 'view')` | none | `DealEngagement` |
| `GET /engagements/:id` | `@RequirePermission(BILLING, 'view')` | none | `EngagementDetail` |
| `PATCH /engagements/:id` | `@RequirePermission(BILLING, 'edit')` | `UpdateEngagementDto`, header `If-Match` (quoted `updatedAt`, required) | `EngagementDetail` |
| `DELETE /engagements/:id` | `@RequirePermission(BILLING, 'delete')` | header `If-Match` (required) | `{ id: string }` |

Scope for every route: the deal must be in the reader's `DEALS` view scope and its owner in the reader's `BILLING` scope (`DealsService.lockForQuotation(tx, user, dealId, PermissionModule.BILLING)` for writes, `quotationDealRead(user, dealId, BILLING)` for reads). For `/engagements/:id` the engagement's deal decides.

### 4.2 Clients routes (`server/src/clients/`, `ClientsController`)

| Method and path | Guard | Query | `data` |
| --- | --- | --- | --- |
| `GET /clients` | `@RequirePermission(ACCOUNTS, 'view')` | `ListClientsDto` | `{ items: ClientListItem[]; total: number; page: number; limit: number }` |
| `GET /clients/:id` | `@RequirePermission(ACCOUNTS, 'view')` | none | `ClientDetail` |
| `GET /clients/:id/engagements` | `@RequirePermission(BILLING, 'view')` | none | `EngagementDetail[]` |

`:id` is the `Account` id. Scope: `ownerScope(user, ACCOUNTS)` on `Account.ownerId` for the company; engagements additionally filtered to deals whose owner is in the reader's `BILLING` scope. A company that is not a client (5.8) is 404 on `/clients/:id`.

### 4.3 DTOs

```ts
// server/src/billing/dto/onboard-client.dto.ts
class OnboardServiceDto {
  @IsUUID('4') serviceId: string;
  @IsEnum(BillingInterval) frequency: BillingInterval;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID('4') assigneeId?: string | null;
}

class OnboardClientDto {
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' }) startDate: string;
  @IsOptional() @ValidateIf((_, v) => v !== null)
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' }) endDate?: string | null;
  @IsArray() @ArrayMinSize(1, { message: 'Choose who gets the bills' }) @ArrayMaxSize(20)
  @ArrayUnique() @IsUUID('4', { each: true }) billingContactIds: string[];
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => OnboardServiceDto)
  services: OnboardServiceDto[];   // may be empty: a setup can bill before services are chosen
}

// server/src/billing/dto/update-engagement.dto.ts: every field optional, same rules;
// at least one field (400 "Change at least one field", as catalog).
class UpdateEngagementDto {
  @IsOptional() startDate?: string;
  @IsOptional() endDate?: string | null;
  @IsOptional() billingContactIds?: string[];   // replaces the ticks on the contacts the reader can see
  @IsOptional() services?: OnboardServiceDto[]; // replaces the whole list
}

// server/src/clients/dto/list-clients.dto.ts (same shape and limits as ListAccountsDto)
class ListClientsDto {
  page = 1; limit = 25;          // @IsInt @Min(1); limit @Max(100)
  search?: string;               // @MaxLength(200), matches company name, TRN
  sort?: 'name' | 'startDate' | 'createdAt';  // default 'name'
  order?: 'asc' | 'desc';
  statuses?: ClientStatus[];     // comma list, @ArrayMaxSize(50), @IsIn each
  ownerIds?: string[];           // comma list of uuids, max 50, ANDed with scope
  intervals?: BillingInterval[]; // comma list; matches any live engagement's interval (only engagements in BILLING scope)
}
```

No body carries an amount, a VAT figure, a currency or a billing interval. The server takes them from the accepted quotation.

### 4.4 Response types (mirrored in `client/src/types/index.ts`)

```ts
type ClientStatus = 'SETTING_UP' | 'ACTIVE' | 'PAUSED' | 'CHURNED';
type EngagementStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'ENDED';
type BillingCycleStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
type ProformaState = 'DRAFT' | 'DUE' | 'OVERDUE' | 'PROCESSING' | 'PAID' | 'CANCELLED'; // as built (plan 20, 5.7)

type OnboardingBlocker =
  | 'NO_ACCEPTED_QUOTATION' | 'ALREADY_SET_UP' | 'DEAL_LOST' | 'DEAL_ARCHIVED' | 'COMPANY_ARCHIVED';

type OnboardingStart = {
  blocker: OnboardingBlocker | null;        // the sheet shows the reason instead of the steps
  deal: { id: string; title: string; ownerName: string };
  company: {                                 // read-only in the sheet (Q2)
    id: string; name: string; trn: string | null; tradeLicenseNumber: string | null;
    phone: string | null; website: string | null;
    addressLine1: string | null; addressLine2: string | null; city: string | null;
    region: string | null; postalCode: string | null; country: string | null;
    canEdit: boolean;                        // shows "Edit company" (opens /companies/:id)
  };
  quotation: {
    id: string; number: string; version: number; decidedAt: string;
    billingInterval: BillingInterval; currency: string; vatRate: string;
    netAmount: string; vatAmount: string; total: string;
  } | null;                                  // null only with a blocker
  firstPayment: {
    proforma: { id: string | null; number: string; state: ProformaState; total: string; currency: string; joins: boolean } | null;
    received: { number: string | null; on: string | null } | null;   // paid by card or by hand already
  };
  contacts: {                                // the company's contacts the reader may see, not archived
    id: string; name: string; email: string | null;
    isPrimary: boolean; isBillingContact: boolean; quotationRecipient: boolean;
  }[];
  hiddenBillingContacts: number;             // billing contacts outside the reader's scope (kept as they are)
  services: { serviceId: string; name: string; frequency: BillingInterval; fromPackage: string | null }[];
  defaultStartDate: string;                  // company today
  startDateRange: { min: string; max: string }; // today -365 / +365
};

type EngagementSummary = {
  id: string; status: EngagementStatus; billingInterval: BillingInterval;
  startDate: string; endDate: string | null; currency: string; amount: string;
  deal: { id: string; title: string };
};

type DealEngagement = {
  engagement: EngagementSummary | null;
  canStart: boolean;                         // BILLING create, an accepted quotation, no blocker
  blocker: OnboardingBlocker | null;
};

type EngagementDetail = EngagementSummary & {
  vatRate: string; netAmount: string; vatAmount: string;
  activatedAt: string | null; createdAt: string; updatedAt: string; // updatedAt is the If-Match version
  createdBy: { id: string; name: string };
  account: { id: string; name: string };
  dealOwner: { id: string; name: string };
  quotation: { id: string; number: string; version: number } | null; // null without QUOTATIONS view or scope
  firstCycle: {
    id: string; sequence: number; periodStart: string; periodEnd: string | null; dueDate: string;
    amount: string; paidAmount: string; status: BillingCycleStatus;
    proforma: { id: string | null; number: string; state: ProformaState } | null; // id null without PROFORMAS view
  };
  firstPaymentReceived: { on: string | null } | null; // money already in, recorded by feature 22
  services: {
    id: string; serviceId: string; name: string; frequency: BillingInterval;
    status: 'ACTIVE' | 'PAUSED' | 'ENDED'; assignee: { id: string; name: string } | null;
  }[];
  billingContacts: { id: string; name: string; email: string | null }[]; // visible ones
  hiddenBillingContacts: number;
  actions: { edit: boolean; cancel: boolean };
};

type ClientListItem = {
  id: string;                                // Account id
  name: string;
  status: ClientStatus;
  owner: { id: string; name: string };       // the company's "Assigned to"
  billing: { billingInterval: BillingInterval; amount: string; currency: string; more: number } | null;
  // null without BILLING view or when no engagement is in BILLING scope; `more` = other live engagements
  startDate: string | null;                  // earliest live engagement start in BILLING scope
  createdAt: string;                         // when the first setup was saved
};

type ClientDetail = {
  id: string; name: string; status: ClientStatus;
  owner: { id: string; name: string };
  trn: string | null; tradeLicenseNumber: string | null; phone: string | null; website: string | null;
  addressLine1: string | null; addressLine2: string | null; city: string | null;
  region: string | null; postalCode: string | null; country: string | null;
  primaryContact: { id: string; name: string; email: string | null; phone: string | null } | null;
  billingContacts: { id: string; name: string; email: string | null }[]; // CONTACTS scope
  canViewEngagements: boolean;               // BILLING view
};
```

### 4.5 Errors

| Case | Status | Message |
| --- | --- | --- |
| Deal or engagement missing, other company, or out of scope | 404 | "Deal not found" / "Client setup not found" |
| Company not a client, or out of `ACCOUNTS` scope | 404 | "Client not found" |
| Missing capability | 403 | generic forbidden (guard) |
| No accepted quotation | 409 | "Accept a quotation on this deal first" |
| Deal already has a setup (also the unique index) | 409 | "This client is already set up" |
| Deal lost or archived, company archived | 409 | "This deal is closed" / "This deal is archived" / "This company is archived" |
| Start date outside the range | 400 field `startDate` | "Choose a date within a year of today" |
| End date on one-time work | 400 field `endDate` | "One-time work has no end date" |
| End date before the end of the first period | 400 field `endDate` | "The end date must be after the first period ends" |
| A billing contact id not among the company's visible contacts | 400 field `billingContactIds` | "Choose contacts of this company" |
| No billing contact with an email after saving | 400 field `billingContactIds` | "Choose at least one contact with an email address" |
| A service missing or archived | 400 field `services` | "A chosen service is no longer offered" |
| An assignee not an active user of the company | 400 field `services` | "Choose someone who can sign in" |
| Duplicate service in `services` | 400 field `services` | "Each service once" |
| Change or cancel when not `PENDING` | 409 | "This setup can no longer be changed here" |
| Start date change or cancel after the first payment arrived or while it is being confirmed | 409 | "The first payment has arrived. Billing will record it" |
| `If-Match` missing | 428 | "Reload and try again" |
| `If-Match` stale | 412 | "Someone changed this setup. Reload and try again" |
| Deal lost or archived while it has a setup (deals routes) | 409 | "This deal has a client setup. Cancel the setup first" |
| Company archived while it has a setup or an active engagement (accounts route) | 409 | "This company is a client. Cancel its setup first" |
| A service used by a client deleted (catalog route, existing message shape) | 409 | "Used on N clients" |

## 5. Service rules

### 5.1 Pieces

| Piece | Job |
| --- | --- |
| `billing/billing.module.ts` | Imports `DealsModule`, `QuotationsModule` (`QuotationSourceService`), `ProformasModule`, `OnlinePaymentsModule`, `ContactsModule`, `CatalogModule`, `UsersModule`, `ClientServicesModule`, `SettingsModule`, `AuditModule`. Registers the deal and company guards (5.9) in `onModuleInit` |
| `billing/engagements.service.ts` | Start data, create, read, change, cancel |
| `billing/engagement-rules.ts` (pure) | First period of a start date and interval, date range, end date rule, amounts from a quotation source, `proformaJoins`, actions |
| `billing/engagement-views.ts` (pure) | Row to `EngagementDetail`, hiding what the reader may not see |
| `client-services/client-services.module.ts`, `client-services.service.ts` | `replaceWithin(tx, input)`, `listFor(db, engagementIds)`; registers the `clientServices` catalog usage counter |
| `clients/clients.module.ts`, `clients.service.ts`, `client-status.ts` (pure) | List and detail (5.8) |
| `proformas`: `ProformasService.firstPaymentFacts(tx, companyId, dealId)` and `linkFirstToCycleWithin(tx, companyId, dealId, cycleId, expect)` | The only code that reads or writes `ProformaInvoice.billingCycleId` |
| `contacts`: `ContactsService.setBillingContactsWithin(tx, user, accountId, ids)` and `billingContactsOf(db, user, accountId)` | The only code that writes `isBillingContact` for the setup |
| `deals/deal-close-guard.registry.ts`, `accounts/account-archive-guard.registry.ts` | Ports in the pattern of `CatalogUsageRegistry`; billing registers one guard each |
| `sales-documents/period.ts` | `monthsIn` and `periodEndOf` move here from `proformas/proforma-period.ts` (re-exported there) so billing does not import proforma internals |

Billing imports proformas; proformas never import billing. A first-payment proforma created **after** a setup is joined by the billing side: `ProformasService.create` and the automatic job call the port `FirstCycleLookup` (`sales-documents/first-cycle.registry.ts`, registered by billing) inside their own transaction, after the deal lock, to get the first period's id; with no handler it answers null and nothing changes.

### 5.2 Who may do what

- Start data and create: `BILLING.create` (Q3). Change: `BILLING.edit`. Cancel: `BILLING.delete`. Read: `BILLING.view`. Clients pages: `ACCOUNTS.view` (db-schema: `ACCOUNTS` "also gates the `/clients` view").
- By default: Super Admin (bypass) and Admin set up, change and cancel. Manager (`BILLING` Team view) and Sales (`BILLING` Own view) see the setup on deals they may see; Service staff see the Clients list and Overview (`ACCOUNTS` Company view) but no Engagement tab (no `BILLING`).
- The setup asks for no `CONTACTS.edit` and no `DEALS.edit`: ticking billing contacts is part of the setup, as moving the deal to Awaiting Payment is part of accepting (plan 19, 5.8). It only touches contacts the reader may see under `CONTACTS` scope; hidden contacts keep their ticks and are counted, never named.
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." Every query carries `companyId` from the user and the scope of 4.1 and 4.2.
- "Never loosen a permission or scope check": no default role gains a capability in this feature.

### 5.3 When a setup can start (Q1)

By hand, at any time after a quotation of the deal is accepted, by staff or online, and before or after the first payment arrives. Conditions, checked under the deal lock:

1. The deal is not archived and not Lost. Open stages and Won are allowed (Won cannot happen before 22).
2. The company is not archived.
3. The deal has an `ACCEPTED` quotation (`QuotationSourceService.forDeal` → `kind: 'ACCEPTED'`).
4. The deal has no engagement (backed by `Engagement.dealId` unique).

`GET /deals/:dealId/onboarding` answers these as `blocker` instead of an error, so the sheet can say why. `POST` answers them with the 409s of 4.5.

### 5.4 What the setup copies and what it asks (Q2, Q5)

Copied from the accepted quotation under the deal lock, never from the request:

- `billingInterval`, `currency`, `vatRate`, `amount = total`, `vatAmount`, `netAmount = total - vatAmount`, using `Prisma.Decimal` (no floats). "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals."
- These are the same figures as the first-payment proforma made from that quotation, whose lines and totals are copied exactly and locked (plan 20, 5.4 rule 5). So the first period and the first proforma always ask for the same money.

Asked:

- `startDate`: first day of the first period. Default company today; within 365 days either side.
- `endDate`: recurring only, optional; on or after the first period's last day.
- `billingContactIds`: at least one; after saving the company must have at least one non-archived billing contact with an email, counting hidden ones.
- `services`: suggested from the quotation (each line's `serviceId`, and for each package line the package's `included` services, through `CatalogService`); the reader may untick, add any active catalog service, set `frequency` (default `Service.defaultFrequency`) and an optional assignee (Q8). Archived services are refused.

**One-time work** (`ONE_TIME`): one period, `periodStart = startDate`, `periodEnd = null`, no end date, nothing generated later. **Recurring work**: the first period runs from `startDate` to `periodEndOf(startDate, interval)` (the rule proformas already use: 1 Jan gives 31 Jan, 31 Jan gives 27 Feb); later periods are made by 22, each starting the day after the previous one ends. Billing and service schedules are independent: "A client can pay quarterly for a service that has monthly deliverables."

### 5.5 The first period and the first proforma (Q4, Q6)

- The setup writes period 1 only: `sequence 1`, dates from 5.4, `dueDate = periodStart` (Q6), amounts from 5.4, `UNPAID`, `paidAmount 0`.
- **The first period is billed by the first-payment proforma. A setup never makes a proforma.** In the same transaction it looks for the deal's live (`DRAFT` or `SENT`) `FIRST_PAYMENT` proforma with `ProformasService.firstPaymentFacts`:
  - none: nothing to join. When staff (or the automatic job) later make one, it is joined at creation through `FirstCycleLookup` (5.1).
  - one whose `currency` and `total` equal the period's: `billingCycleId` = period 1 (`linkFirstToCycleWithin`, which re-checks the deal and the figures).
  - one with other figures (made from the deal before the quotation, plan 20 `ALREADY_SENT`): not joined; the setup still saves, and the sheet and the Engagement tab say "The first proforma {number} asks for a different amount. Cancel it and create a new one". A new one made later is joined at creation.
- Cancelled first-payment proformas are never joined.
- Money already received (`OnlinePaymentsService.firstPaymentState` → `PAID` or `PROCESSING`) is shown ("First payment received on {date}. It will be recorded on this period when billing is switched on" until 22), and does not change the period's status: "cycle status is derived from payments, never set by hand", and payments come with 22.
- Plan 20 5.17 said 22 adds `billingCycleId`. This plan adds it in 21 for the first period only, because 21 makes that period; 22 joins later-period proformas by start date as plan 20 describes (section 9, conflicts).

### 5.6 Create (`POST /deals/:dealId/engagement`)

Before the transaction (reads that need no lock, to keep the transaction short on the remote dev DB at about 200 ms a query): company time zone; the chosen services (`CatalogService`, active, same company); the assignees (`UsersService`, active, same company). Failures are the 400s of 4.5.

One transaction (`DEFAULT_TX_OPTIONS`, 30 s; one retry on deadlock as the other writers), in the lock order of plan 20 5.13 extended at the end: **deal → quotation rows → proforma rows → engagement → contacts**:

1. `DealsService.lockForQuotation(tx, user, dealId, BILLING)` (404 out of scope); 5.3 rules 1 and 2 (company archived from the lock's facts or one read).
2. `QuotationSourceService.forDeal` → accepted source (409 otherwise).
3. `ProformasService.firstPaymentFacts` (locks the deal's first-payment proforma rows by `createdAt, id`).
4. Insert `Engagement` (unique `dealId` → 409 on a race), `BillingCycle` 1, `ClientService` rows (`createMany`, `startDate` = engagement start, `endDate` = engagement end).
5. `linkFirstToCycleWithin` when 5.5 says join.
6. `ContactsService.setBillingContactsWithin`: locks the company's visible contacts by id, ticks the chosen ones, unticks the other visible ones, writes `contact.updated` audit rows for those that changed, then checks the email rule of 5.4.
7. Audit `engagement.created`.

Target: about 15 statements. After the commit, read `EngagementDetail` outside the transaction (the P2028 lesson of feature 20 Part B). Log `[billing:create] actor=<id> deal=<id> engagement=<id>` only.

### 5.7 Change and cancel (Q9)

- **Change** (`PATCH`): only while `PENDING`, with `If-Match`. Same locks and checks as create.
  - `startDate` or `endDate`: rewrites period 1's dates and due date and the client services' start and end. Allowed only while `firstPaymentState` is `NONE`. The invariant "Changing an engagement or service regenerates only future cycles that are unpaid and have no issued document" is met because the first-payment proforma prints no dates (plan 20, 5.2), so a joined sent proforma is unaffected; once money has arrived, dates are fixed (409).
  - `services`: replaces the list (`ClientServicesService.replaceWithin`; rows kept when the service stays, so ids stay stable).
  - `billingContactIds`: as create step 6.
  - Audit `engagement.updated` with the changed fields only.
- **Cancel** (`DELETE`): only while `PENDING` and `firstPaymentState` is `NONE`. Deletes the engagement; its period and client services go with it (`Cascade`); a joined proforma's `billingCycleId` becomes null (`SetNull`); contact ticks stay. Audit `engagement.deleted` with the copied figures. "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion": a setup waiting for its first payment explicitly allows it, because nothing has been billed through it yet; feature 22's `Payment` rows (Restrict) will block it once money is recorded.
- Once `ACTIVE` (22), the Engagement tab shows no Edit or Cancel; changes to active work come later.

### 5.8 Clients list and detail

A company is a client when it is not archived, is in the reader's `ACCOUNTS` scope, and **either** its status is `ACTIVE`, `PAUSED` or `CHURNED` **or** it has at least one engagement (Q7). `clientStatus(account, engagements)`, pure: `ACTIVE`/`PAUSED`/`CHURNED` from `Account.status` when it is not `PROSPECT`; otherwise `SETTING_UP`. `Account.status` is not written by this feature ("Account.status: PROSPECT → ACTIVE (first payment activates its first engagement)").

The `clients` module reads `Account`, `Contact`, `Engagement` read-only, as architecture allows: "the `clients` module reads `Account` plus its engagements, billing cycles, services and documents." It writes nothing. Filters are OR inside one filter, AND between filters, always ANDed with the scope filter; `intervals` and the `billing` column use only engagements whose deal owner is in the reader's `BILLING` scope, so the list never reveals a price the reader may not see. `ownerIds` filters the company's owner.

### 5.9 Guards on other modules (Q10)

- `DealCloseGuardRegistry` (deals): `DealsService.moveStage` to a `LOST` stage and `archive` ask every registered guard inside their transaction after the deal lock; billing's guard answers 409 "This deal has a client setup. Cancel the setup first" when the deal has a `PENDING` engagement.
- `AccountArchiveGuardRegistry` (accounts): `AccountsService.archive` asks it after the account lock; billing answers 409 when the company has an engagement in `PENDING`, `ACTIVE` or `PAUSED`.
- `undoFacts`: "Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`". `Deal` and `Account` undo facts count engagements (and accounts count client services) in `otherRecords`. Undo is already refused by the accepted quotation; this keeps it true if that changes.
- `CatalogUsageRegistry`: counter key `clientServices` counts `ClientService` rows per service, so a used service cannot be deleted. Packages are not referenced.
- Contacts: archiving a contact already clears `isBillingContact` (db-schema); the setup stays valid with fewer contacts. Feature 23 decides what reminders do with none left.

### 5.10 Invariants that apply

- "Controllers contain no Prisma calls and no business logic." / "`PrismaService` is the only way modules touch the database." / "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." (`DELETE` takes only the `If-Match` header; the id is a `ParseUUIDPipe` param.)
- "Money uses `Decimal`, never floats."
- "A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists." Nothing here changes a stage; `resolveStageMove` is untouched.
- "A payment can never exceed the cycle's outstanding amount; cycle status is derived from payments, never set by hand." The period is written `UNPAID` with `paidAmount 0` and never changed here.
- "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles." Only period 1 exists; its dates change only under 5.7's rule.
- "A proforma invoice is never a tax invoice" and its content stays frozen: only `billingCycleId` is written on a sent row.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Proforma rows through `ProformasService`, contacts through `ContactsService`, deals through `DealsService`, guards through registries; the `clients` read exception is the one architecture names.
- "External calls (storage, queue, email) are wrapped in try/catch": there are none in this feature.
- Logs carry ids only, never a company name, contact name or email.

### 5.11 Domain events

None emitted or consumed. Architecture lists `engagement.created` for reminder planning, but reminders plan from a change feed (feature 17, library-docs: an event emitted inside a transaction "can plan from rolled-back data or be lost in a crash"). Feature 23 reads engagements and periods through its resolver.

### 5.12 Audit

`AuditEntity.ENGAGEMENT`; actions added to the action types, the entity map and `AUDIT_FIELD_ALLOW_LIST` (format `^[a-z]+\.[a-z_]+$`):

| Action | Payload (approved fields only) |
| --- | --- |
| `engagement.created` | `after`: `dealId`, `quotationId`, `billingInterval`, `startDate`, `endDate`, `currency`, `amount`, `serviceIds`, `billingContactIds`, `proformaId` (joined or null) |
| `engagement.updated` | `before`/`after` of changed: `startDate`, `endDate`, `serviceIds`, `billingContactIds`, `assigneeIds` |
| `engagement.deleted` | `before`: the `created` fields |
| `contact.updated` (existing) | `isBillingContact` before/after, per changed contact |

Written in the same transaction as the change, with the user as actor. The company's History shows nothing new in this feature.

### 5.13 Constants (`server/src/common/constants.ts`)

`ONBOARDING_START_RANGE_DAYS = 365`, `ENGAGEMENT_BILLING_CONTACTS_MAX = 20`, `ENGAGEMENT_SERVICES_MAX = 50`. `BILLING_CYCLE_HORIZON = 3` stays for 22.

## 6. Frontend contract

Paths are under `client/src/`. Plain words in every label; dense full-width lists; known data read-only; `DatePicker` for dates; no phone fields in this feature.

### 6.1 RTK Query

`store/api/billingApi.ts` (mirrors `server/src/billing/`):

| Endpoint | Kind | Tags |
| --- | --- | --- |
| `getOnboardingStart(dealId)` | query | provides `{ type: 'Engagement', id: 'deal-' + dealId }` |
| `getDealEngagement(dealId)` | query | provides `{ type: 'Engagement', id: 'deal-' + dealId }`, and `{ type: 'Engagement', id }` when one exists |
| `getEngagement(id)` | query | provides `{ type: 'Engagement', id }` |
| `onboardClient({ dealId, body })` | mutation | invalidates `{ Engagement, 'deal-'+dealId }`, `{ Engagement, 'LIST' }`, `{ Client, 'LIST' }`, `{ Client, accountId }`, `{ Deal, dealId }`, `{ Contact, 'LIST' }`, `{ Proforma, 'LIST' }`, `{ Account, accountId }` |
| `updateEngagement({ id, version, body })` | mutation, `If-Match: "version"` | invalidates `{ Engagement, id }`, `{ Engagement, 'deal-'+dealId }`, `{ Client, accountId }`, `{ Client, 'LIST' }`, `{ Contact, 'LIST' }` |
| `cancelEngagement({ id, version })` | mutation | the create set plus `{ Engagement, id }` |

`store/api/clientsApi.ts` (mirrors `server/src/clients/`):

| Endpoint | Kind | Tags |
| --- | --- | --- |
| `listClients(params)` | query | provides `{ Client, 'LIST' }` and `{ Client, id }` per row |
| `getClient(id)` | query | provides `{ Client, id }` |
| `getClientEngagements(id)` | query | provides `{ Engagement, 'ACCOUNT-'+id }` and `{ Engagement, eid }` per item |

Tag types `Engagement`, `BillingCycle`, `ClientService` and `Client` already exist in `lib/constants.ts`. 404 and 412 are handled in the component (412 shows "Someone changed this setup. Reload" with a Reload button).

### 6.2 Routes and navigation

- `app/(protected)/clients/page.tsx` → `ClientsManagement`; `app/(protected)/clients/[id]/page.tsx` → `ClientDetailView`.
- `lib/navigation.ts`: nav item **Clients** after Companies, `href: '/clients'`, an unused Hugeicons user-group icon, `tone: 'teal'`, `requires: { module: 'ACCOUNTS', action: 'view' }` (Menu drawer on phones, not a bottom-nav item); `PAGE_META` `{ href: '/clients', meta: { title: 'Clients' } }`.

### 6.3 Components

New, registered in `ui-registry.md` when built:

| Component | File | Notes |
| --- | --- | --- |
| `ClientsManagement` | `components/clients/ClientsManagement.tsx` | `ListPageLayout` + `ListToolbar` (search, refresh, Filters, Columns; no primary action: clients are made from deals). Filters: Status (`MultiFilterSelect`), Assigned to (`OwnerFilterSelect`), Billing (`MultiFilterSelect` One-time / Monthly / Quarterly / Yearly, shown only with `BILLING.view`). URL query state, `ActiveFilterChips`, `ListPagination`, `useColumnVisibility` |
| `ClientTable` | `components/clients/ClientTable.tsx` | Columns: Name (link), Status, Billing (`MoneyValue` with period, "+N more"), Starts, Assigned to, Set up on. Dense `h-10` rows; `SortHead` on Name, Starts, Set up on |
| `ClientStatusBadge` | `components/clients/ClientStatusBadge.tsx` | Same look as `AccountStatusBadge`; adds "Waiting for first payment" (`outline`, `Clock01Icon`). Text and icon, never colour alone |
| `ClientDetailView` | `components/clients/ClientDetailView.tsx` | "Record detail page layout": header `ContentSurface` (name, `ClientStatusBadge`, Assigned to, outline **Open company** link to `/companies/:id`), `BackButton` + tabs Overview and Engagement (Engagement only with `canViewEngagements`; no empty Billing or Services tabs) |
| `ClientOverview` | `components/clients/ClientOverview.tsx` | Left: `DetailFields` (TRN, trade licence, phone, website, address), Primary contact, Bills go to (billing contacts, links when visible). Right 24rem: `RecordFollowUps`, `RecordNotes`, `RecordFiles` for the account (existing components, existing gates), inside `RecordFileDrop` |
| `ClientEngagementsTab` | `components/clients/ClientEngagementsTab.tsx` | One `EngagementPanel` per engagement, newest first |
| `EngagementPanel` | `components/billing/EngagementPanel.tsx` | One `ContentSurface`: `EngagementStatusBadge`, billing line (`MoneyValue` "AED 1,050.00/m incl. VAT", or "One-time AED 5,250.00"), Starts / Ends, Deal and quotation links (when visible); **First period** row (dates or "One-time", due date, amount, "Not paid", proforma number with `ProformaStatusBadge` or "No proforma yet"); the amount-differs and money-received notes of 5.5 as `Alert`; Services (name, how often, who does it or "Not assigned"); Bills go to; actions **Change setup** and **Cancel setup** (`outline`, per `actions`) |
| `EngagementStatusBadge` | `components/billing/EngagementStatusBadge.tsx` | Waiting for first payment (`outline`, clock), Active (`default`), Paused (`secondary`), Ended (`outline`, muted) |
| `DealEngagementCard` | `components/billing/DealEngagementCard.tsx` | Deal Overview, left column under the details: no setup → "Not set up yet" and **Set up client** when `canStart`, the blocker in words otherwise, nothing for readers without `BILLING.view`; with a setup → status, billing line, start date, **Open client** link |
| `SetUpClientButton` | `components/billing/SetUpClientButton.tsx` | Deal header primary action when `canStart` (inside `PermissionGate` BILLING create); opens `OnboardingWizard` |
| `OnboardingWizard` | `components/billing/OnboardingWizard.tsx` | The planned registry name. A wide right `Sheet` (`AccountFormSheet` width), `StepPath` at the top with **Company → Billing → Services → Review**, Back / Next / **Set up client** in the footer. Create and change mode (change starts on Review with each step editable). `useUnsavedChangesGuard` on close. Errors next to fields with `role="alert"`; submit disabled while saving |
| `OnboardingCompanyStep` | `components/billing/OnboardingCompanyStep.tsx` | Company details read-only (`DetailFields`, "Not set" muted, **Edit company** link opening a new tab when `canEdit`); "Who gets the bills" as a `Checkbox` list of contacts (name, email or "No email", "Primary", "Quotation sent here"); "N more billing contacts you cannot see stay as they are" when hidden > 0 |
| `OnboardingBillingStep` | `components/billing/OnboardingBillingStep.tsx` | Read-only: "Monthly" / "One-time", price per period with VAT split (`VatSplitLine`), "From quotation QT-… v2, accepted 20 Dec". Asked: **Starts on** (`DatePicker`, range from `startDateRange`), **Ends on** (recurring only, optional, `DatePicker`). Shows "First period: 1 Jan – 31 Jan, due 1 Jan" live. First proforma line: "Proforma PI-… will bill this period" / "No proforma yet. Create one from the deal" / the amount-differs warning / "First payment received on …" |
| `OnboardingServicesStep` | `components/billing/OnboardingServicesStep.tsx` | `Checkbox` rows from `services` (with "From package Essential" caption), each with **How often** (`OptionSelect`) and **Who does it** (`PersonSelect`, optional); **Add a service** via `CatalogItemPicker` (services only). Empty is allowed with the note "You can add services later" |
| `OnboardingReviewStep` | `components/billing/OnboardingReviewStep.tsx` | Plain summary of everything, each block with **Change** jumping to its step |
| `CancelSetupDialog` | `components/billing/CancelSetupDialog.tsx` | `AlertDialog`: "Cancel the setup of {company}? The first period and the chosen services are removed. The proforma stays and can be sent or cancelled as before." Destructive confirm **Cancel setup**, secondary **Keep it** |

Changed:

- `components/deals/DealDetailView.tsx` / `DealHeader.tsx` / `DealOverview.tsx`: `SetUpClientButton` and `DealEngagementCard`.
- `components/accounts/AccountDetailView.tsx`: **Open client page** link in the header when `useGetClientQuery(id)` succeeds (skipped without `ACCOUNTS.view`, a 404 shows nothing). (ui-rules: "when the account is onboarded it shows a link to its `/clients/[id]` page".)
- Deal lost and archive dialogs and the company archive dialog show the new 409 message as they show others.
- The settings Services page shows "Used on N clients" through the existing usage text.

shadcn primitives: none to install (`sheet`, `checkbox`, `alert`, `alert-dialog`, `select`, `popover`, `calendar`, `tabs`, `badge` are installed). No `RadioGroup`: the billing choice is read-only. `components/ui/*` is not edited.

### 6.4 States and access

- Lists and tabs: `Skeleton` rows while loading (`aria-label="Loading clients"`), destructive `Alert` with **Retry** on error, empty state "No clients yet. A company shows here once it is set up from a deal with an accepted quotation." With filters: "No clients match these filters" and **Clear filters**.
- Detail 404: `Alert` "Client not found" with a link back to `/clients`.
- `OnboardingWizard`: loading skeleton in the sheet; a `blocker` shows its sentence and a Close button instead of the steps; a 409 on save closes nothing and shows the message at the top.
- `PermissionGate` around: Clients nav item (ACCOUNTS view), Engagement tab and the Billing column and filter (BILLING view), `SetUpClientButton` (BILLING create), **Change setup** (BILLING edit), **Cancel setup** (BILLING delete). These are presentation only; the server decides.

## 7. Tests

Lean testing (developer decision): the backend-api and frontend-ui agents write pure unit specs with their code; no `test-writer` run; DB and e2e tests go to the combined test pass.

**Unit specs (with the code)**

- `engagement-rules.spec.ts`: first period per interval (1 Jan monthly → 31 Jan; 31 Jan → 27 Feb; quarterly; yearly; one-time → null end); start date range at both edges; end date rules (one-time refused, before the first period end refused, same day as period end accepted); amounts from a source (net = total − VAT, Decimal, no rounding drift); `proformaJoins` (same figures, other currency, other total, cancelled, none).
- `client-status.spec.ts`: PROSPECT with an engagement → SETTING_UP; ACTIVE / PAUSED / CHURNED pass through; PROSPECT without one is not a client.
- `engagement-views.spec.ts`: hidden quotation (no QUOTATIONS scope) → null; hidden proforma id → null with number kept; hidden billing contacts counted not named; `actions` per capability and status.
- `onboard-client.dto.spec.ts`: dates, empty and duplicate contact lists, duplicate services, null assignee, no amount field accepted (`forbidNonWhitelisted`).
- Guard metadata spec (the pattern used for earlier controllers): each new route carries exactly the `@RequirePermission` of section 4.
- `deal-close-guard.registry.spec.ts`, `account-archive-guard.registry.spec.ts`: no guard → allowed; a guard's message becomes a 409.
- Moved `periodEndOf` keeps the existing `proforma-period.spec.ts` green.
- Client: `ClientStatusBadge` and wizard step validation helpers if they hold logic.

**Rolled-back dev DB run (orchestrator, as in features 19 to 20)**: create for each built-in role (Super Admin and Admin 201; Manager, Sales 403 on create and 200 on `GET /deals/:id/engagement` in scope, 404 out of scope; Service staff 403 on billing routes, 200 on `/clients`); a custom role with `BILLING` create and Own scope on another person's deal → 404; other-company ids → 404; two creates at once → one 201, one 409; the CHECKs and the partial unique index; `billingCycleId` written on a sent proforma passes `proforma_frozen`; cancel sets it back to null; lost and archive refused with a setup; catalog delete refused; row counts unchanged after rollback.

**Deferred to the combined test pass**: `test:db` and e2e for billing and clients; every route per built-in role and scope (Own / Team / Company) with real users; concurrency of create against accept, proforma create and the automatic job; the clients list scope with multi-value filters never widening scope.

**Manual test** (build-plan 21 names none; this is the list for the developer):

1. Open a deal whose quotation was accepted online and whose first proforma was sent automatically. The deal shows **Set up client** and a Client setup card saying "Not set up yet".
2. Press **Set up client**. Company step: details are read-only; the quotation's contacts are ticked; untick all and press Next → "Choose who gets the bills".
3. Billing step: Monthly and the price with VAT are shown, not editable. Pick a start date of 31 Jan → "First period: 31 Jan – 27 Feb, due 31 Jan". The proforma line says it will bill this period.
4. Services step: the quotation's services (and a package's included ones) are ticked; change one to Quarterly, assign one person, add one more service.
5. Review, then **Set up client**. The card shows "Waiting for first payment", the start date and **Open client**.
6. `/clients` lists the company as "Waiting for first payment" with the monthly price. Filter by status and billing; search by name.
7. The client page: Overview shows details and "Bills go to"; Engagement shows the first period, the proforma number and status, the services and contacts.
8. **Change setup**: move the start date; the first period's dates move. **Cancel setup**, confirm; the company leaves `/clients` and the proforma is unchanged.
9. Set it up again. Try to mark the deal as Lost and to archive the company: both refused with the message.
10. As Sales: the deal's card shows the setup without buttons; `/clients` shows own companies. As Service staff: `/clients` works, no Engagement tab, no prices.
11. On a deal accepted by staff with no proforma: set up the client, then **Create proforma** and **Send**; the Engagement tab now shows that proforma on the first period.
12. A phone at 390 px: the list scrolls sideways, the sheet steps fit, the date fields are native.

## 8. Work split

1. `db-schema`: migrations 3.1 and 3.2, Prisma schema, `seed-dev-engagements.ts`; apply with `migrate deploy`; constraint checks in a rolled-back run; `migrate diff` result.
2. Then in parallel, once section 9 is answered (sections 3 to 6 are complete for the recommended answers):
   - `backend-api`: `billing`, `client-services`, `clients` modules; the proformas, contacts, deals, accounts and catalog changes of 5.1 and 5.9; `sales-documents/period.ts` and `first-cycle.registry.ts`; unit specs of section 7.
   - `frontend-ui`: `billingApi.ts`, `clientsApi.ts`, types, routes, navigation and the components of 6.3.
3. Orchestrator: the rolled-back DB run of section 7 and a browser pass.
4. `invariant-reviewer` on the diff.
5. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md` (new patterns; remove `OnboardingWizard` from Planned), and the doc corrections below if the developer agrees.

No `test-writer` run (lean testing).

## 9. Open questions

**Answered 2026-12-22: the developer accepted every recommended answer below (questions 1 to 11) and every row of the conflicts table. They are decisions now.**

### For the developer (plain words, each with a recommended answer)

1. **When is a client set up?** Recommended: by a person, any time after the quotation is accepted, before or after the first payment arrives. The deal shows a **Set up client** button until it is done. It cannot be automatic on acceptance because the start date and the services need a person. (Other choices: only after the first payment; or by hand also for companies with no accepted quotation, for example existing clients brought in from before. That second case would need a separate "add an existing client" screen and is left out.)
2. **What does the set-up ask?** Recommended: who gets the bills (ticked from the people the quotation was sent to), the start date (today by default), an end date for monthly work (optional), and the services with how often each is done and who does it. The price, VAT, currency and monthly or one-time are shown from the accepted quotation and cannot be changed there. Company details are shown read-only with an **Edit company** link, rather than edited inside the set-up.
3. **Who may set up a client?** Recommended: Super Admin and Admin by default (the "Billing: Add" right), and you can give it to Sales or Managers in Settings > Roles. Be aware that "Billing: Add" also lets someone mark a proforma as paid. If you want sales people to set up clients without being able to mark payments, say so, and the set-up will use "Billing: Edit" instead.
4. **What happens to the first proforma?** Recommended: nothing new is made. The proforma that was already sent for the first payment (automatically or by staff) becomes the bill for the first period. If none exists yet, staff create it as today and it joins the period by itself. If the existing one asks for a different amount than the accepted quotation, the screen says so and staff cancel it and make a new one. If the client has already paid, the screen says so; billing (feature 22) records that payment on the first period.
5. **How does one-time work differ from monthly work?** Recommended: one-time work has one bill and no end date, and nothing more is billed. Monthly, quarterly and yearly work bills the first period from the start date; each later period starts the day after the previous one ends and gets its own proforma (by hand now, automatic in feature 22). How often a service is *done* is separate from how often it is *billed*. A client who buys a monthly service plus a one-time job (such as a registration) needs two deals with a quotation each, giving two set-ups, because one quotation is either one-time or recurring.
6. **When is each period's payment due?** Recommended: on the first day of the period (paid in advance), so the first payment is due on the start date.
7. **When does a company appear under Clients?** Recommended: as soon as it is set up, labelled "Waiting for first payment". It becomes "Active" when the first payment is recorded (feature 22). Its status on the Companies page stays "Prospect" until then.
8. **Must every service have a person assigned now?** Recommended: no, it is optional now and shows "Not assigned". Feature 24 (service work and deadlines) will require it before deadlines are made.
9. **Can a set-up be changed or cancelled?** Recommended: yes, while it is waiting for the first payment: start and end date, who gets the bills and the services can be changed, or the whole set-up cancelled. Once the first payment has arrived, the dates can no longer be changed and the set-up cannot be cancelled.
10. **What if a deal with a set-up is lost, or the company archived?** Recommended: refused with "Cancel the setup first", so no half-set-up client is left behind.
11. **Whose is a client set-up?** Recommended: it follows the deal's owner, like quotations and proformas, so reassigning the deal moves it too and there is no separate "Assigned to" to keep in step. The Clients list itself follows the company's owner.

### Conflicts in the docs (need the developer's confirmation; proposed rows for the `CLAUDE.md` table)

| Docs say | This plan uses |
| --- | --- |
| db-schema `Engagement`: `mode` + `interval`, `ownerId`, optional `dealId`, `autoGenerateCycles` | One `billingInterval` (shared enum), no `ownerId` (deal owner, Q11), required unique `dealId` and `quotationId`; `autoGenerateCycles` left to 22 |
| architecture: `POST /deals/:id/onboard { billingMode, interval?, startDate, amount, services[], billingContactIds[] }` | `POST /deals/:dealId/engagement { startDate, endDate?, billingContactIds, services }`; mode, interval and amount come from the accepted quotation ("the client never submits totals") |
| architecture: onboarding emits `engagement.created` for reminder planning | No event; feature 23 plans from a change feed (feature 17 decision) |
| Plan 20 5.17: feature 22 adds `ProformaInvoice.billingCycleId` | Feature 21 adds it and joins the first-payment proforma; 22 joins later periods (Q4) |
| build-plan 21 and architecture: `/clients` shows only ACTIVE / PAUSED / CHURNED | Also companies with a set-up, as "Waiting for first payment" (Q7) |
| ui-rules: onboarding steps "Client → Billing mode → Services → Review" with RadioGroup; client tabs "Overview, Quotations, Billing, Services, Documents, Timeline" | Steps Company → Billing (read-only mode) → Services → Review, no RadioGroup; tabs Overview and Engagement as build-plan 21 says |
| db-schema `ClientService`: "engagementId (or accountId)", `assigneeId` required | Both `engagementId` and an `accountId` copy; `assigneeId` optional until 24 (Q8) |
| db-schema `BillingCycle` dates all required | `periodEnd` null for one-time work |
| architecture: "Changing an engagement or service regenerates only future cycles that are unpaid and have no issued document" | The first period's dates may move while nothing is paid even if its proforma was sent, because a first-payment proforma prints no dates (5.7) |

### Not decided here

- No package outside the approved list is needed.
- Progress-tracker Open decisions that touch this feature and stay open: exact UAE VAT and tax-invoice timing rules (affects 22, not 21); the combined test pass.
- Feature 20 is still `[~]` (reviewer re-check and server build report pending). The orchestrator decides whether 21 starts before 20 is `[x]`; this plan depends only on 20's built code.
