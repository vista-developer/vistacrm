# 22 Billing Cycles, Payments, Tax Invoice Attach

Written 2026-12-22 against the tree at `e34912b` (features 19b, 20 and 21 built and `[x]`). Where the docs lag, the code and plans 19b, 20 and 21 are right. Every choice marked **(Q n)** waits for the developer's answer in section 9; the plan uses the recommended answer, so if the developer agrees nothing changes.

Words used in this plan (same as plan 21):

- **Period** (UI) = `BillingCycle` (code). **Set up a client** = onboarding, which makes an **engagement**.
- **Payment** (UI and code) = a `Payment` row: money recorded against a period. Not the same as `OnlinePayment`, which is one Stripe checkout attempt.
- **Waiting payment** = a `Payment` recorded before the client was set up, so it has no period yet.

Why the developer saw "Waiting for first payment" after paying: features 19b and 20 record card payments (`OnlinePayment`) and paid-by-hand marks (columns on `ProformaInvoice`), but nothing turns them into a payment on a period, and nothing activates the engagement or wins the deal. Plan 20 D2 and plan 21 section 2 left that to this feature on purpose.

## 1. Goal

When the first money for a deal is recorded, by a Stripe payment on the proforma, by **Mark as paid** on the proforma, or by **Record payment** on the period, the first period shows **Paid** (or **Partly paid**), the client shows **Active** under Clients and Companies, and the deal moves to **Won** with one stage-history row. This works in either order: if the client paid before anyone pressed **Set up client**, saving the setup picks the payment up and the client is Active at once. Deals and clients that were paid before this feature are fixed by a catch-up run when the server starts. A deal still cannot be moved to Won by hand. On top of that: later periods of monthly, quarterly and yearly clients appear by themselves; staff record full or part payments with an optional proof file; staff attach the tax invoice made in Tally (PDF, number, date, amounts) to a period and can email it to the client's billing contacts; and a new **Billing** page and a **Billing** tab on the client page list every period with what is due, overdue and paid.

## 2. Scope

**In**

- Models `Payment` and `TaxInvoice`; enums `PaymentSource`, `TaxInvoiceSource`; `AuditEntity` `PAYMENT` and `TAX_INVOICE`.
- Recording money: payment on a period (full or part, proof file optional), turning a paid proforma mark and a paid card payment into a `Payment` in the same transaction, waiting payments before setup, attaching them at setup, removing a mistaken payment (Q7).
- Activation on the first money: engagement `PENDING → ACTIVE` with `activatedAt`, account `PROSPECT → ACTIVE`, deal to the Won stage with `closedAt` and one `DealStageHistory` row.
- A catch-up pass for money already recorded by features 19b and 20.
- The billing job: catch-up plus generation of later periods for active recurring engagements (Q4, Q5).
- Joining `LATER_PERIOD` proformas to their period (plan 20, 5.17).
- Tax invoice: attach (PDF), download, email to billing contacts, remove (void).
- Receivables: `/billing` list of periods with summary figures; the client page's Billing tab; the deal's Client setup card shows Active.
- The deal follows its accepted quotation's billing interval, currency and price (Q10).

**Out**

- Payment reminders, `PAYMENT_DUE` / `PAYMENT_OVERDUE`: 23.
- Making and emailing later-period proformas automatically (Q6): after 23. In 22 staff press **Create proforma** on a period.
- Service cycles, generated when a client is activated: 24.
- Waiving a period, pausing, ending or churning a client, changing an active engagement: later.
- Refunds (stay in the Stripe dashboard), credit notes, a receipt document, a Tally API.
- Dashboard and the receivables ageing report: 26. CSV export of periods: 27.
- Dropping the paid-by-hand columns of `ProformaInvoice` (section 9, conflicts).

## 3. Prisma changes

Hand-written SQL applied with `prisma migrate deploy` (code-standards). Plan 20's B2 (`20261223090000_drop_quotation_allow_payment`) is still not applied; these names sort after it on purpose, as plan 21 did.

### 3.1 Migration `20261224090000_add_payment_enums`

```prisma
// Where a payment came from. The source decides which other columns it must have (CHECK).
enum PaymentSource {
  MANUAL         // "Record payment" on a period
  PROFORMA_MARK  // "Mark as paid" on a proforma (bank transfer, cash, cheque ...)
  ONLINE         // a PAID Stripe checkout (OnlinePayment)
}

enum TaxInvoiceSource {
  MANUAL_TALLY   // uploaded by hand; a Tally adapter can add a value later
}
```

`ALTER TYPE "AuditEntity" ADD VALUE 'PAYMENT'; ALTER TYPE "AuditEntity" ADD VALUE 'TAX_INVOICE';` (new enum values cannot be used in the same transaction, as plan 20 A1 and plan 21 3.1).

### 3.2 Migration `20261224090100_add_payments_and_tax_invoices`

```prisma
// Money recorded for a deal's billing. Append-only (trigger "payment_guard"): the only later writes
// are attaching a waiting payment to its period once, and removing (voiding) it once.
model Payment {
  id               String          @id @default(uuid()) @db.Uuid
  companyId        String          @db.Uuid
  // Always set: scope follows the deal owner (as engagements), and a waiting payment has no period.
  dealId           String          @db.Uuid
  // Null only while waiting for the client to be set up (PROFORMA_MARK or ONLINE).
  billingCycleId   String?         @db.Uuid
  source           PaymentSource
  amount           Decimal         @db.Decimal(14, 2)   // > 0 (CHECK)
  currency         String          @db.Char(3)
  // Company date the money arrived.
  paidOn           DateTime        @db.Date
  method           PaymentMethod                         // existing enum
  reference        String?                               // max 100
  note             String?                               // max 500
  // The proforma it paid (PROFORMA_MARK always; ONLINE when the checkout was on a proforma; MANUAL when
  // the period's live proforma existed, for display only).
  proformaId       String?         @db.Uuid
  // Old checkouts made on a quotation before feature 20.
  quotationId      String?         @db.Uuid
  onlinePaymentId  String?         @unique @db.Uuid
  // A Stripe test payment (recorded only while the server runs test keys, Q2).
  testMode         Boolean         @default(false)
  // Optional proof file (PDF, JPEG, PNG). All four set together (CHECK).
  proofStorageKey  String?         @unique
  proofFileName    String?
  proofMimeType    String?
  proofSize        Int?
  // Null: recorded by the system (a card payment, the catch-up pass).
  recordedById     String?         @db.Uuid
  createdAt        DateTime        @default(now()) @db.Timestamptz(3)
  attachedAt       DateTime?       @db.Timestamptz(3)  // when a waiting payment got its period
  voidedAt         DateTime?       @db.Timestamptz(3)
  voidedById       String?         @db.Uuid
  voidReason       String?                               // max 500

  company       Company          @relation(fields: [companyId], references: [id], onDelete: Restrict)
  deal          Deal             @relation(fields: [dealId], references: [id], onDelete: Restrict)
  // Restrict: a period with payments cannot be removed, so a setup with money cannot be cancelled.
  billingCycle  BillingCycle?    @relation(fields: [billingCycleId], references: [id], onDelete: Restrict)
  proforma      ProformaInvoice? @relation(fields: [proformaId], references: [id], onDelete: Restrict)
  quotation     Quotation?       @relation(fields: [quotationId], references: [id], onDelete: Restrict)
  onlinePayment OnlinePayment?   @relation(fields: [onlinePaymentId], references: [id], onDelete: Restrict)
  recordedBy    User?            @relation("PaymentRecorder", fields: [recordedById], references: [id], onDelete: Restrict)
  voidedBy      User?            @relation("PaymentVoider", fields: [voidedById], references: [id], onDelete: Restrict)

  @@index([companyId, paidOn])
  @@index([billingCycleId])
  @@index([dealId])
  @@index([proformaId])
  @@index([quotationId])
  @@index([recordedById])
  @@index([voidedById])
}

// The record of an invoice issued in Tally, with its file. The platform never makes a tax invoice
// number; it stores what Tally issued.
model TaxInvoice {
  id               String           @id @default(uuid()) @db.Uuid
  companyId        String           @db.Uuid
  billingCycleId   String           @db.Uuid
  invoiceNumber    String                                // as printed by Tally, trimmed, max 50
  issueDate        DateTime         @db.Date
  currency         String           @db.Char(3)          // the period's currency
  subtotal         Decimal          @db.Decimal(14, 2)
  vatAmount        Decimal          @db.Decimal(14, 2)
  total            Decimal          @db.Decimal(14, 2)   // = subtotal + vatAmount, worked out by the server (CHECK)
  source           TaxInvoiceSource @default(MANUAL_TALLY)
  storageKey       String           @unique
  fileName         String
  mimeType         String                                // application/pdf only
  size             Int
  uploadedById     String           @db.Uuid
  createdAt        DateTime         @default(now()) @db.Timestamptz(3)
  sentAt           DateTime?        @db.Timestamptz(3)   // last email
  sentById         String?          @db.Uuid
  voidedAt         DateTime?        @db.Timestamptz(3)
  voidedById       String?          @db.Uuid
  voidReason       String?

  company      Company      @relation(fields: [companyId], references: [id], onDelete: Restrict)
  billingCycle BillingCycle @relation(fields: [billingCycleId], references: [id], onDelete: Restrict)
  uploadedBy   User         @relation("TaxInvoiceUploader", fields: [uploadedById], references: [id], onDelete: Restrict)
  sentBy       User?        @relation("TaxInvoiceSender", fields: [sentById], references: [id], onDelete: Restrict)
  voidedBy     User?        @relation("TaxInvoiceVoider", fields: [voidedById], references: [id], onDelete: Restrict)

  @@index([billingCycleId])
  @@index([companyId, issueDate])
  @@index([uploadedById])
  @@index([sentById])
  @@index([voidedById])
}
```

Back relations: `BillingCycle.payments`, `BillingCycle.taxInvoices`, `Deal.payments`, `ProformaInvoice.payments`, `Quotation.payments`, `OnlinePayment.payment Payment?`, `User` relations `PaymentRecorder`, `PaymentVoider`, `TaxInvoiceUploader`, `TaxInvoiceSender`, `TaxInvoiceVoider`, `Company` lists.

No column is added to `Engagement` (no `autoGenerateCycles`, section 9 conflicts), `BillingCycle` or `ProformaInvoice`. The paid-by-hand columns of `ProformaInvoice` stay.

**Raw SQL in the migration**

| Name | Rule |
| --- | --- |
| `Payment_amount` | `amount > 0` and currency is three upper-case letters (as `BillingCycle_currency`) |
| `Payment_source` | `MANUAL`: `billingCycleId`, `recordedById` not null, `onlinePaymentId` null. `PROFORMA_MARK`: `proformaId`, `recordedById` not null, `onlinePaymentId` null. `ONLINE`: `onlinePaymentId` not null, `method = 'CARD'`, `recordedById` null, exactly one of `proformaId`, `quotationId` |
| `Payment_test` | `testMode = false OR source = 'ONLINE'` |
| `Payment_proof` | the four proof columns all null or all set; `proofSize BETWEEN 1 AND 10485760` |
| `Payment_void` | `voidedAt`, `voidedById`, `voidReason` all null or all set |
| `Payment_attached` | `attachedAt IS NULL OR billingCycleId IS NOT NULL` |
| `Payment_one_live_mark` | partial unique index on `("proformaId") WHERE "source" = 'PROFORMA_MARK' AND "voidedAt" IS NULL` |
| `payment_guard` trigger | rejects `DELETE`; on `UPDATE` only allows `billingCycleId` and `attachedAt` to go from null to a value once, and the three void columns to go from null to set once. Everything else fixed |
| `TaxInvoice_amounts` | `subtotal >= 0 AND vatAmount >= 0 AND total = subtotal + vatAmount` |
| `TaxInvoice_number` | `length(btrim("invoiceNumber")) BETWEEN 1 AND 50` |
| `TaxInvoice_file` | `mimeType = 'application/pdf' AND size BETWEEN 1 AND 10485760` |
| `TaxInvoice_void` | void triple all null or all set |
| `TaxInvoice_one_number` | partial unique index on `("companyId", lower("invoiceNumber")) WHERE "voidedAt" IS NULL` |
| `tax_invoice_guard` trigger | rejects `DELETE`; on `UPDATE` only `sentAt`, `sentById` and (once) the void triple may change |
| `BillingCycle_status_paid` | `("status" = 'UNPAID' AND "paidAmount" = 0) OR ("status" = 'PARTIAL' AND "paidAmount" > 0 AND "paidAmount" < "amount") OR ("status" = 'PAID' AND "paidAmount" = "amount") OR "status" = 'WAIVED'` |
| (no CHECK) | A payment's period belongs to its deal's engagement, and its currency equals the period's: checked by `PaymentsService` under the deal lock (the database cannot check across tables) |

### 3.3 Migration `20261224090200_deal_follows_accepted_quotation` (only if Q10 is answered yes)

Data fix, no schema change: for each deal that has an `ACCEPTED` quotation, set `billingInterval` and `currency` to the quotation's, `vatMode = 'ADDED'`, `vatRate` to the quotation's rate, `netAmount = total - vatAmount`, `vatAmount`, `amount = netAmount`. Count before and after; `Deal_vat_split` must pass. No audit rows (raw SQL); the log line of the migration run records the count.

### 3.4 Seed

No change to `built-in-roles.ts` (Q8). `seed-dev-engagements.ts` gains one paid first period (a `MANUAL` payment by the seed admin) so the Billing page has an Active client in dev; idempotent.

After applying: `prisma migrate diff` from the migrations to the schema must be empty apart from B2's known difference.

## 4. API contract

All bodies are validated with `class-validator`; envelope `{ success, data }`. Dates are `YYYY-MM-DD` company dates (`@Matches(DATE_PATTERN)`). Money is a decimal string matched by the existing money pattern (two decimals at most, `> 0` where it is a payment). "Out of scope" is always 404, never 403. List endpoints return `{ items, total, page, limit }`.

Scope for every route: the deal that owns the period, payment or tax invoice must be in the reader's `DEALS` view scope and its owner in the reader's `BILLING` scope (`ownerScope(user, BILLING)` on `Deal.ownerId`, as plan 21 4.1). Writes lock it with `DealsService.lockForQuotation(tx, user, dealId, BILLING)`.

### 4.1 Routes (`server/src/billing/`)

| Method and path | Guard | Body / query | `data` |
| --- | --- | --- | --- |
| `GET /billing-cycles` | `@RequirePermission(BILLING, 'view')` | `ListBillingCyclesDto` | `{ items: BillingCycleRow[]; total; page; limit }` |
| `GET /billing-cycles/summary` | `@RequirePermission(BILLING, 'view')` | same filters as the list, no paging | `ReceivablesSummary` |
| `GET /billing-cycles/:id` | `@RequirePermission(BILLING, 'view')` | none | `BillingCycleDetail` |
| `POST /billing-cycles/:id/payments` | `@RequirePermission(BILLING, 'create')` | `RecordPaymentDto` | `BillingCycleDetail` (201) |
| `POST /payments/:id/proof` | `@RequirePermission(BILLING, 'create')` | multipart `file` | `PaymentView` |
| `GET /payments/:id/proof` | `@RequirePermission(BILLING, 'view')` | none | file stream (`Content-Disposition: attachment`), audited `payment.proof_opened` |
| `POST /payments/:id/void` | `@RequirePermission(BILLING, 'delete')` | `VoidDto` | `BillingCycleDetail` or `{ waiting: true }` |
| `GET /payments/waiting` | `@RequirePermission(BILLING, 'view')` | `page`, `limit` | `{ items: WaitingPayment[]; total; page; limit }` |
| `POST /payments/:id/attach` | `@RequirePermission(BILLING, 'edit')` | `AttachPaymentDto` | `BillingCycleDetail` |
| `POST /billing-cycles/:id/tax-invoices` | `@RequirePermission(BILLING, 'create')` | multipart `file` + fields of `AttachTaxInvoiceDto` | `BillingCycleDetail` (201) |
| `GET /tax-invoices/:id/file` | `@RequirePermission(BILLING, 'view')` | `?inline=1` optional | PDF stream, audited `taxinvoice.opened` |
| `GET /tax-invoices/:id/send-options` | `@RequirePermission(BILLING, 'send')` | none | `TaxInvoiceSendOptions` |
| `POST /tax-invoices/:id/send` | `@RequirePermission(BILLING, 'send')` | `SendTaxInvoiceDto` | `BillingCycleDetail` |
| `POST /tax-invoices/:id/void` | `@RequirePermission(BILLING, 'delete')` | `VoidDto` | `BillingCycleDetail` |

Existing routes that change behaviour (no new guard): `POST /proformas/:id/paid-by-hand` and `DELETE /proformas/:id/paid-by-hand` (mark and clear, 5.4); `POST /deals/:dealId/proformas` (joins a later period, 5.6); `POST /deals/:dealId/engagement` (attaches waiting payments, 5.3); `PATCH /deals/:id` (value fields locked by an accepted quotation, Q10); `PATCH /deals/:id/stage` (unchanged: Won always refused by hand).

`GET /clients/:id/engagements` (plan 21) stays; the client page's Billing tab uses `GET /billing-cycles?accountIds=:id`.

### 4.2 DTOs

```ts
// server/src/billing/dto/list-billing-cycles.dto.ts (shape and limits as ListClientsDto)
class ListBillingCyclesDto {
  page = 1; limit = 25;                 // @IsInt @Min(1); limit @Max(100)
  search?: string;                      // @MaxLength(200): company name, deal title, proforma or tax invoice number
  sort?: 'dueDate' | 'amount' | 'outstanding' | 'company';  // default 'dueDate'
  order?: 'asc' | 'desc';               // default 'asc'
  statuses?: BillingCycleStatus[];      // comma list, @ArrayMaxSize(50), @IsIn each
  due?: ('OVERDUE' | 'NEXT_30_DAYS' | 'LATER')[];  // against company today; OR inside, AND with others
  accountIds?: string[];                // uuids, max 50
  ownerIds?: string[];                  // deal owner, max 50, ANDed with scope
  intervals?: BillingInterval[];
  taxInvoice?: ('WITH' | 'WITHOUT')[];
}

// server/src/billing/dto/record-payment.dto.ts
class RecordPaymentDto {
  @Matches(MONEY_PATTERN) amount: string;             // > 0, <= outstanding (service)
  @Matches(DATE_PATTERN) paidOn: string;              // not after company today, not before MIN_DAY
  @IsEnum(PaymentMethod) method: PaymentMethod;       // CARD allowed for a card taken outside Stripe
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

// server/src/billing/dto/void.dto.ts
class VoidDto { @IsString() @MinLength(3) @MaxLength(500) reason: string; }

// server/src/billing/dto/attach-payment.dto.ts
class AttachPaymentDto { @IsUUID('4') billingCycleId: string; }

// server/src/billing/dto/attach-tax-invoice.dto.ts (multipart fields, strings)
class AttachTaxInvoiceDto {
  @IsString() @MaxLength(50) invoiceNumber: string;   // trimmed, not empty
  @Matches(DATE_PATTERN) issueDate: string;           // not after company today
  @Matches(MONEY_PATTERN_ZERO_OK) subtotal: string;
  @Matches(MONEY_PATTERN_ZERO_OK) vatAmount: string;
  // No total: the server works it out (invariant "the client never submits totals").
}

// server/src/billing/dto/send-tax-invoice.dto.ts
class SendTaxInvoiceDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsUUID('4', { each: true }) contactIds: string[];
  @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @IsOptional() @IsString() @MaxLength(5000) message?: string;
}
```

`MarkProformaPaidDto` (plan 20) is unchanged. No body anywhere carries a period amount, a cycle status, a paid amount or a tax invoice total.

### 4.3 Response types (mirrored in `client/src/types/index.ts`)

```ts
type BillingCycleStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'WAIVED';
type PaymentSource = 'MANUAL' | 'PROFORMA_MARK' | 'ONLINE';
type PaymentMethod = 'BANK_TRANSFER' | 'CARD' | 'CASH' | 'CHEQUE' | 'OTHER';

type BillingCycleRow = {
  id: string; sequence: number;
  periodStart: string; periodEnd: string | null;      // null: one-time
  dueDate: string; overdue: boolean;                   // UNPAID/PARTIAL and dueDate < company today
  currency: string; amount: string; paidAmount: string; outstanding: string;
  status: BillingCycleStatus;
  billingInterval: BillingInterval;
  client: { id: string; name: string };                // Account
  deal: { id: string; title: string; owner: { id: string; name: string } };
  engagement: { id: string; status: EngagementStatus };
  proforma: { id: string | null; number: string; state: ProformaState } | null;  // id null without PROFORMAS view
  taxInvoices: { count: number; latestNumber: string | null };
};

type ReceivablesSummary = {
  // One row per currency; amounts are sums of outstanding on UNPAID and PARTIAL periods in scope.
  byCurrency: { currency: string; outstanding: string; overdue: string; dueNext30Days: string; periods: number }[];
};

type PaymentView = {
  id: string; source: PaymentSource; amount: string; currency: string; paidOn: string;
  method: PaymentMethod; reference: string | null; note: string | null; testMode: boolean;
  proforma: { id: string | null; number: string } | null;
  recordedBy: { id: string; name: string } | null;     // null: by the system
  hasProof: boolean; proofFileName: string | null;
  voided: { on: string; by: { id: string; name: string }; reason: string } | null;
  createdAt: string;
};

type TaxInvoiceView = {
  id: string; invoiceNumber: string; issueDate: string; currency: string;
  subtotal: string; vatAmount: string; total: string;
  differsFromPeriod: boolean;                          // total <> period amount (a note, never a block)
  fileName: string; size: number;
  uploadedBy: { id: string; name: string }; createdAt: string;
  sentAt: string | null;
  voided: { on: string; by: { id: string; name: string }; reason: string } | null;
};

type BillingCycleDetail = BillingCycleRow & {
  netAmount: string; vatAmount: string;
  payments: PaymentView[];                              // newest first, voided ones included and marked
  taxInvoices: TaxInvoiceView[];
  actions: {
    recordPayment: boolean;   // BILLING create, outstanding > 0, not WAIVED
    attachTaxInvoice: boolean;// BILLING create
    sendTaxInvoice: boolean;  // BILLING send
    voidItems: boolean;       // BILLING delete
    createProforma: boolean;  // PROFORMAS create, recurring period 2+, no live proforma, deal not archived
  };
  proformaBlocksCard: boolean; // the period has a payment, so its proforma no longer takes cards (5.5)
};

type WaitingPayment = {
  id: string; amount: string; currency: string; paidOn: string; source: PaymentSource;
  deal: { id: string; title: string }; client: { id: string; name: string };
  proforma: { id: string | null; number: string } | null;
  reason: 'NOT_SET_UP' | 'DOES_NOT_FIT';               // no setup yet / currency or amount does not fit a period
};

type TaxInvoiceSendOptions = {
  contacts: { id: string; name: string; email: string | null; isBillingContact: boolean }[]; // visible, not archived
  defaultContactIds: string[];                          // billing contacts with an email
  subject: string; message: string;                     // defaults with placeholders filled
  mailConfigured: boolean;
};
```

`EngagementDetail` (plan 21) gains `cycles: BillingCycleRow[]` limited to the newest 12, and `firstPaymentReceived` is now filled from `Payment` rows. `DealEngagement.engagement.status` now reaches `ACTIVE`.

### 4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| Period, payment, tax invoice or deal missing, other company, or out of scope | 404 | "Billing period not found" / "Payment not found" / "Tax invoice not found" |
| Missing capability | 403 | generic (guard) |
| Amount above what is left to pay | 400 field `amount` | "This is more than the AED 1,050.00 still to pay" |
| Amount zero or negative | 400 field `amount` | "Enter an amount above zero" |
| Period already paid or waived | 409 | "This period is already paid" |
| Paid date in the future / too old | 400 field `paidOn` | as plan 20 (`MSG_PAID_FUTURE`, `MSG_PAID_OLD`) |
| Period of a deal that is archived | 409 | "This deal is archived" |
| A card payment on this proforma's group is paid or being confirmed (record, mark) | 409 | "A card payment for this period is being confirmed. Try again in a minute" |
| Mark as paid on a proforma whose period already has a payment | 409 | "This period already has payments. Record the rest in Billing" |
| Void a card payment | 409 | "A card payment cannot be removed here. Refund it in Stripe" |
| Void a payment already voided | 409 | "This payment was already removed" |
| Void a `PROFORMA_MARK` payment | handled by clearing the proforma mark in the same transaction; no error |
| Attach: payment not waiting, period of another deal, other currency, amount above what is left | 409 | "This payment cannot go on that period" |
| Proof or tax invoice file of the wrong type | 400 field `file` | "Choose a PDF" (tax invoice) / "Choose a PDF, JPEG or PNG" (proof) |
| File over 10 MB / empty | 400 field `file` | "The file is larger than 10 MB" / "The file is empty" |
| Proof already attached | 409 | "This payment already has a proof file" |
| Tax invoice number already used (not voided) | 409 field `invoiceNumber` | "Tax invoice {number} is already recorded" |
| Issue date in the future | 400 field `issueDate` | "The issue date cannot be in the future" |
| Send: a contact not of this company, archived, or without email | 400 field `contactIds` | "Choose contacts of this company with an email address" |
| Send: mail not set up | 409 | "Email is not set up. Download the PDF and send it yourself" |
| Send: mail server failed | 502 | "The email could not be sent. Try again" |
| Send or void a voided tax invoice | 409 | "This tax invoice was removed" |
| Change a deal's value while it has an accepted quotation (Q10) | 409 | "The price comes from the accepted quotation" |
| Move a deal to Won by hand (unchanged) | 409 | "A deal is won when its first payment is recorded" |
| Archive a deal with an active client (extends plan 21 5.9) | 409 | "This deal has an active client" |
| Deadlock after one retry | 503 | "Busy. Try again" (as other writers) |

## 5. Service rules

### 5.1 Pieces

| Piece | Job |
| --- | --- |
| `online-payments/billing-money.registry.ts` | A port in the pattern of `FirstCycleRegistry`. Billing registers the one handler in `onModuleInit`; online-payments and proformas call it. With no handler, writes do nothing and reads answer "no money" (only in unit tests) |
| `billing/payments.service.ts` | Record, void, attach, proof; the handler of the port; `applyWithin` (5.3) |
| `billing/activation.service.ts` | `activateWithin(tx, actor, engagementId)` (5.2) |
| `billing/billing-cycles.service.ts` | List, summary, detail; `generateFor(engagementId)` (5.7) |
| `billing/tax-invoices.service.ts` | Attach, stream, send, void; uses `AccountingProvider` |
| `billing/billing-job.service.ts` | The timer: catch-up money, then generate periods (5.8) |
| `billing/cycle-rules.ts` (pure) | Status from paid amount, outstanding, overdue, next period, which periods to generate, whether a payment fits |
| `billing/money-mapping.ts` (pure) | Which `OnlinePayment` rows and proforma marks become a `Payment`, and with which fields |
| `integrations/accounting-provider.ts`, `integrations/manual-tally.provider.ts`, `integrations/integrations.module.ts` | `AccountingProvider` token; `ManualTallyProvider.store(file, meta)` writes through `StorageProvider` with the `FileCleanup` pattern (architecture extensibility rule 4) |
| `deals`: `DealsService.winByPaymentWithin(tx, companyId, actorId, dealId)` and `lockForSystem(tx, companyId, dealId)` | 5.2; the lock with no user for the webhook, job and catch-up |
| `pipelines`: `lockWonStage(tx, companyId, pipelineId)` | Found by `type = 'WON'`, never by name |
| `accounts`: `AccountsService.becomeClientWithin(tx, companyId, actorId, accountId)` | `PROSPECT → ACTIVE` only; any other status left alone |
| `proformas`: `linkLaterToCycleWithin`, mark and clear calling the port, the subject's `payable` rule, the state reading period money | 5.4 to 5.6 |
| `quotations`: `acceptWithin` ports gain `deals.followAcceptedQuotation` | Q10 |
| `mail/templates/tax-invoice.template.ts` | Plain text and escaped HTML, PDF attached |

```ts
type BillingMoneyHandler = {
  /** In the caller's transaction, which already holds the deal lock. Idempotent. */
  recordWithin(tx, input: {
    companyId: string; dealId: string; actorId: string | null;
    source: 'PROFORMA_MARK' | 'ONLINE';
    proformaId: string | null; quotationId: string | null; onlinePaymentId: string | null;
    amount: Prisma.Decimal; currency: string; paidOn: string; method: PaymentMethod;
    reference: string | null; testMode: boolean;
  }): Promise<void>;
  /** Clear-paid-mark: voids the live PROFORMA_MARK payment of this proforma. */
  voidMarkWithin(tx, input: { companyId: string; proformaId: string; actorId: string; reason: string }): Promise<void>;
  /** Reads, no lock: what is recorded on the periods of these proformas. */
  periodMoney(db, companyId: string, proformaIds: readonly string[]): Promise<Map<string, { status: BillingCycleStatus; anyPayment: boolean }>>;
  /** Money recorded on the deal's first period or waiting for it, from MANUAL payments only (the others are already seen by firstPaymentState). */
  firstPeriodManual(db, companyId: string, dealId: string): Promise<{ paidOn: string } | null>;
};
```

Billing imports deals, accounts, proformas, online-payments, contacts, mail, storage, integrations, audit; **proformas and online-payments never import billing** (ports only). The `clients` module keeps reading `Account` and engagements read-only and now also reads `BillingCycle` for the Billing tab, as architecture allows ("the `clients` module reads `Account` plus its engagements, billing cycles, services and documents").

### 5.2 Activation on the first money

`ActivationService.activateWithin(tx, actor, engagementId)` runs in the same transaction as any payment that lands on **period 1** of a `PENDING` engagement (Q1: any amount above zero):

1. Engagement `PENDING → ACTIVE`, `activatedAt = now()` (`updateMany where status = 'PENDING'`; 0 rows means it was already active: stop, nothing else is written).
2. `AccountsService.becomeClientWithin`: `PROSPECT → ACTIVE`, audit `account.updated` (status before/after).
3. `DealsService.winByPaymentWithin`: when the deal's stage type is `OPEN`, move it to the pipeline's Won stage: `stageId`, `closedAt = now()`, probability follows the stage, one `DealStageHistory` row (`changedById` = actor, null for the system), audit `deal.updated` (stage). Already `WON`: nothing. `LOST` or archived: nothing and a warning log (cannot happen: plan 21's guards refuse both while a setup exists).
4. Audit `engagement.activated`.
5. After the commit, the caller kicks `BillingCyclesService.generateFor(engagementId)` without awaiting it (5.7).

**Exactly one Won row**: every path that records money takes the deal lock first (5.9), so two payments, a webhook and a retry, or a payment and a setup, run one after the other; the second sees `ACTIVE` in step 1 and stops. `resolveStageMove` is untouched: "A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists." (The code refuses every manual move to Won; that stays.)

### 5.3 Recording money: one door per source

`PaymentsService.applyWithin(tx, cycleId)` is the only code that writes `BillingCycle.paidAmount` and `status`: it sums the period's live (not voided) payments with `Prisma.Decimal`, derives the status (`cycle-rules.ts`), writes it, and calls `activateWithin` when the period is sequence 1 and the engagement is `PENDING` and the sum is above zero. "A payment can never exceed the cycle's outstanding amount; cycle status is derived from payments, never set by hand."

| Where the money comes from | What happens, in the same transaction as the money |
| --- | --- |
| **Record payment** on a period (`POST /billing-cycles/:id/payments`) | Lock deal → (account, when activation may follow) → engagement → period `FOR UPDATE` → card-money check on the period's proforma group (`OnlinePaymentsService.groupFacts`: paid or processing → 409) → amount ≤ outstanding → insert `MANUAL` payment (`proformaId` = the period's live proforma, display only) → `applyWithin` → audit `payment.recorded` |
| **Mark as paid** on a proforma (plan 20 route) | As built (deal → proforma lock, card checks, mark columns), then `recordWithin(PROFORMA_MARK)` with the proforma's total, `paidOn`, method, reference. Proforma joined to a period → payment on that period, `applyWithin`. Not joined → a **waiting payment** |
| **Card payment** settles (`settleWithin`, action `PAY`) | After `handler.paid`, when `issue` is null and the row counts (`counts(row, gateway.mode)`, Q2): `recordWithin(ONLINE)` with `amount = receivedAmount`, `currency`, `paidOn` = company day of `paidAt`, `method CARD`, `reference = providerPaymentId`, `testMode = !livemode`. The proforma (or old quotation) joined → on the period; else waiting. Unique `onlinePaymentId` makes a repeat (webhook plus timer) a no-op |
| A card payment with an issue (`AMOUNT_MISMATCH`, `DUPLICATE`, `DEAL_CLOSED`) | Not recorded (Q15). The existing bell already asks a person; they record it by hand after checking |
| **Setup saved** after the money (`POST /deals/:dealId/engagement`) | After period 1 is written and the proforma joined (plan 21 5.6 step 5), attach the deal's waiting payments of its first-payment group (`PROFORMA_MARK` or `ONLINE` on the joined proforma, a cancelled first-payment proforma of the deal, or the accepted quotation) when currency matches and the running sum fits; `attachedAt = now()`; `applyWithin` → activation in the same transaction. Ones that do not fit stay waiting with reason `DOES_NOT_FIT` |
| A **later period** generated or a later proforma joined | Waiting payments of that proforma are attached the same way |

Where `recordWithin` finds the period: the proforma's `billingCycleId`; for an old quotation checkout, period 1 of the engagement whose `quotationId` is that quotation. Under the deal lock, so a setup running at the same moment is either fully before or fully after.

Plan 21's rules stay true because `Payment.billingCycleId` is `Restrict`: a setup with money on period 1 cannot be cancelled, and its dates are already frozen by `firstPaymentState`.

### 5.4 Proforma marks stay, and mirror into payments

The five paid-by-hand columns of `ProformaInvoice` stay (they drive the proforma's own state, the `/p` page and the first-payment group in online-payments, all built and reviewed). Each mark has exactly one live `PROFORMA_MARK` payment (partial unique index), written and voided in the same transaction as the mark:

- **Mark as paid**: refused with 409 when the proforma's period already has any live payment (5.5), so marks and period payments never double count.
- **Clear the paid mark**: calls `voidMarkWithin` with reason "Paid mark cleared"; `applyWithin` recomputes the period. An activated client stays Active and a won deal stays Won (Q7); the dialog says so.
- **Void that payment from Billing**: billing calls `ProformasService.clearPaidWithin(tx, user, proformaId)` in the same transaction, so both sides change together. Same permission as void (`BILLING.delete`) plus the plan 20 rule (`BILLING.create` and `PROFORMAS.view`) for the proforma side.

### 5.5 Keeping the proforma and its period telling the same story

- `ProformaPaymentSubject.lock` sets `payable = false` when the proforma's period has any live payment (`periodMoney`), so a client cannot pay by card what was already recorded by hand on the period. The `/p` page shows the existing "Contact us" state (`OFF`).
- Proforma state (`proformaState`, plan 20 5.7) gains one row before `OVERDUE`: `SENT` and its period `PAID` → `PAID` ("Paid on the period"). A partly paid period keeps `DUE` / `OVERDUE`; the proforma detail shows "Partly paid: AED x of y" from `periodMoney`.
- `OnlinePaymentsService.firstPaymentState` also asks `firstPeriodManual`: a `MANUAL` payment on period 1 counts as `PAID` for create, send, the automatic job, `/q` and `/p`, exactly as a mark does today.

### 5.6 Later-period proformas

- `FirstCycleLookup.cycleFor` becomes `CycleLookup.cycleFor(tx, { companyId, dealId, purpose, periodStart?, currency, total })`: `FIRST_PAYMENT` → period 1 (as built); `LATER_PERIOD` → the engagement's period with the same `periodStart`, when currency and total equal the period's. Otherwise not joined, and the period's detail says "Proforma {number} asks for a different amount" (as plan 21 does for the first one).
- When the job generates a period, `ProformasService.linkLaterToCycleWithin` joins a live `LATER_PERIOD` proforma with the same start and figures that was made before the period existed.
- **Create proforma** on a period (button in the period sheet) calls the existing create route with `purpose LATER_PERIOD` and `periodStart` = the period's start; the proforma joins at creation.

### 5.7 Period generation (Q4, Q5)

For each `ACTIVE` engagement whose `billingInterval` is not `ONE_TIME`:

- Next period starts the day after the latest period's `periodEnd`; `periodEnd = periodEndOf(start, interval)` (`sales-documents/period.ts`); `dueDate = periodStart` (plan 21 Q6); amounts and currency copied from the engagement; `sequence + 1`; `UNPAID`.
- Generate while `nextStart <= company today + BILLING_CYCLE_LEAD_DAYS` (30) and (`endDate` is null or `nextStart <= endDate`); at most `BILLING_CYCLES_PER_RUN_MAX` (24) per engagement per run. Missed periods since the start date are generated too (Q5).
- One transaction per engagement: `lockForSystem` on the deal, then the engagement `FOR UPDATE`, then inserts. Idempotent on `(engagementId, periodStart)` and `(engagementId, sequence)` (both unique): a second run, a second server or a retry inserts nothing. "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles": it only inserts.
- After each insert: join a matching later proforma (5.6) and attach its waiting payments (5.3).
- One-time engagements have exactly their one period.
- No event and no audit row per period (log `engagement=<id> created=<n>` only); feature 23 plans reminders from a change feed on `BillingCycle.updatedAt` and `createdAt`.

### 5.8 The billing job and the catch-up

`BillingJobService`, a plain `unref`'d timer in the pattern of `OnlinePaymentReconcileService` (first run after `BILLING_JOB_FIRST_RUN_MS` 30 s, then every `BILLING_JOB_INTERVAL_MS` 60 min, one run at a time, stopped on shutdown, never in tests). Each run:

1. **Catch-up money** (makes the developer's stuck deals right on the first run, and covers a crash between a commit and a missed call):
   - `OnlinePayment` rows `PAID`, issue null, counting in the current mode, with no `Payment` → `recordWithin(ONLINE)`.
   - `ProformaInvoice` rows `SENT` with `paidOn` set and no live `PROFORMA_MARK` payment → `recordWithin(PROFORMA_MARK)` with the mark's day, method, reference and `paidMarkedById` as the actor.
   - Waiting payments whose deal now has a period they fit → attach.
   - Each item in its own short transaction with the full lock order, at most 50 items per run, ordered by `createdAt`. The unique `onlinePaymentId` and `Payment_one_live_mark` make it safe to run twice or on two servers.
2. **Generate periods** (5.7) for engagements due for one, at most 50 engagements per run.

Logs carry counts and ids only.

### 5.9 Locks and order (extends plan 20 5.13 and plan 21 5.6)

Everywhere: **deal** (`FOR NO KEY UPDATE`) → **quotation rows** by version → **proforma rows** by `createdAt, id` → **link** row → **online payment rows** by `createdAt, id` → **`AutoProforma`** row → **account** → **engagement** → **billing cycle rows** by `sequence` → **payment rows** by `createdAt, id` → **tax invoice rows** → **contacts**. A transaction takes only what it needs, in this order.

- Every write of a `Payment`, `BillingCycle`, `TaxInvoice` or `Engagement` holds the deal lock first. So reads of these under the deal lock are stable, and the port reads in 5.5 need no lock of their own.
- The setup (plan 21) already takes account before engagement and contacts last: it fits.
- No render, storage, email or Stripe call inside a transaction; one retry after a deadlock (`DEFAULT_TX_OPTIONS`).

### 5.10 Tax invoices

- **Attach**: multipart through `ManualTallyProvider`: detect the type from the bytes (`attachments/file-type.ts`), PDF only, ≤ 10 MB; write a `FileCleanup` row, store under `tax-invoices/{companyId}/{billingCycleId}/{uuid}.pdf`, then one transaction (deal lock, period, number unique check, insert with `total = subtotal + vatAmount` worked out with `Decimal`, remove the `FileCleanup` row, audit `taxinvoice.created`). "A tax invoice can be attached manually at any time, independently of proforma or payment order, and always links to a billing cycle": allowed on any period, paid or not, any engagement status, also while `PENDING`.
- The currency is the period's. `differsFromPeriod` is a note in the UI, never a block (Q9). The number is checked only for uniqueness among live ones: "the platform never invents tax invoice numbers".
- **Download** streams after the scope check, with `Content-Disposition`, and audits `taxinvoice.opened` (as attachments).
- **Send**: read options and the file outside a transaction; send through `MailService` with `mail/templates/tax-invoice.template.ts` (placeholders `{number}`, `{company}`, `{name}`, `{sender}`; the PDF attached; reply-to the sender); then one transaction: `sentAt`, `sentById`, an `EMAIL` activity on the deal (author = sender), audit `taxinvoice.sent` with `contactIds`. Recipients only among the company's visible, non-archived contacts with an email: "Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates" (a person chooses here; billing contacts are ticked by default). Email failures are caught and answered with 502; nothing is half-written.
- **Void**: keeps the row and the file, marks it removed with a reason; the number becomes free again. Audit `taxinvoice.voided`.

### 5.11 Proof files

`POST /payments/:id/proof` after the payment exists (the dialog uploads right after saving). PDF, JPEG, PNG by bytes, ≤ 10 MB, path `payments/{companyId}/{paymentId}/{uuid}.{ext}`, the same `FileCleanup` steps. One proof per payment; not on a voided one. Download audited `payment.proof_opened`.

### 5.12 Who may do what

| Action | Capability | Default roles |
| --- | --- | --- |
| See `/billing`, periods, payments, tax invoices, files | `BILLING.view` | Super Admin, Admin (Company); Manager (Team); Sales (Own); Service staff none |
| Record a payment, upload proof, attach a tax invoice | `BILLING.create` | Super Admin, Admin |
| Attach a waiting payment | `BILLING.edit` | Super Admin, Admin |
| Email a tax invoice | `BILLING.send` | Super Admin, Admin |
| Remove a payment or tax invoice | `BILLING.delete` | Super Admin, Admin |

- "Every service method that touches owned records takes the current user and applies company + permission scope": every query carries `companyId` from the user and `ownerScope(user, BILLING)` on the deal owner; lists AND the scope with every filter.
- "Never loosen a permission or scope check": no default role gains a capability (Q8).
- The webhook, the job and the catch-up have no user: they act on the one row they were given, always with its `companyId`, actor null.

### 5.13 Deal follows the accepted quotation (Q10)

In the accepting transaction (`acceptWithin`, staff and online), right after `moveToAwaitingPayment`, `DealsService.followAcceptedQuotation(tx, companyId, actorId, dealId, quotation)` sets `billingInterval`, `currency`, `vatMode ADDED`, `vatRate`, `netAmount = total − vatAmount`, `vatAmount`, `amount = netAmount`, audit `deal.updated` with changed fields only. While the deal has an accepted quotation, `PATCH /deals/:id` refuses changes to these fields (409) and the deal form shows them read-only with "From quotation QT-… v2". Migration 3.3 fixes existing deals.

### 5.14 Guards on other modules (extends plan 21 5.9)

- `DealCloseGuardRegistry`: billing also refuses **archive** when the engagement is `ACTIVE` or `PAUSED` ("This deal has an active client"). Lost cannot happen (a won deal cannot move).
- `undoFacts`: deals count payments; undo is already refused by the accepted quotation and by Won.
- `StoredContentRegistry` (storage clean-up): register `Payment.proofStorageKey` and `TaxInvoice.storageKey` as used content.

### 5.15 Invariants that apply

- "Controllers contain no Prisma calls and no business logic." / "`PrismaService` is the only way modules touch the database." / "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." (void uses `POST …/void` with `VoidDto`).
- "Money uses `Decimal`, never floats." / "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals." Paid amount and status come from payments; tax invoice total from subtotal + VAT.
- "A payment can never exceed the cycle's outstanding amount; cycle status is derived from payments, never set by hand." Backed by `BillingCycle_amounts` and `BillingCycle_status_paid`.
- "A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists."
- "A deal's stage must belong to the deal's pipeline. Every stage change writes `DealStageHistory` … terminal stages set `closedAt`."
- "A proforma invoice is never a tax invoice" and "`TaxInvoice` records only what was issued in Tally — the platform never invents tax invoice numbers."
- "A tax invoice can be attached manually at any time, independently of proforma or payment order, and always links to a billing cycle."
- "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles."
- "Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it."
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Every scheduled/BullMQ processor is idempotent and safe to run twice."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Ports `BillingMoneyRegistry` and `CycleLookup`; deals, accounts and proformas through their services; `AccountingProvider` for the file.
- `AuditLog` and `DealStageHistory` stay append-only; `Payment` and `TaxInvoice` are append-only too (triggers).
- Logs carry ids and counts only; never a company name, contact, email address, file name or amount.

### 5.16 Domain events

None emitted or consumed (section 9, conflicts). Activation runs in the payment's own transaction through direct service calls, so it happens exactly once and never on rolled-back data; this is the same reason plans 17, 20 and 21 chose no events. Feature 23 plans payment reminders from a change feed on `BillingCycle`.

### 5.17 Audit

`AuditEntity` `PAYMENT` and `TAX_INVOICE`; actions added to the action types, the entity map and `AUDIT_FIELD_ALLOW_LIST` (format `^[a-z]+\.[a-z_]+$`; payload keys never contain `link`, `url`, `token`, `hash`, `secret`, `pass`):

| Action | Payload |
| --- | --- |
| `payment.recorded` | `after`: `billingCycleId` (or null), `dealId`, `source`, `amount`, `currency`, `paidOn`, `method`, `reference`, `proformaId`, `onlinePaymentId`, `testMode` |
| `payment.attached` | `after`: `billingCycleId` |
| `payment.voided` | `after`: `reason` |
| `payment.proof_added`, `payment.proof_opened` | none |
| `engagement.activated` | `after`: `activatedAt`, `paymentId` |
| `taxinvoice.created` | `after`: `billingCycleId`, `invoiceNumber`, `issueDate`, `currency`, `subtotal`, `vatAmount`, `total` |
| `taxinvoice.sent` | `after`: `contactIds` |
| `taxinvoice.opened` | none |
| `taxinvoice.voided` | `after`: `reason` |
| `account.updated`, `deal.updated` (existing) | status / stage / value fields that changed |

System writes have a null actor.

### 5.18 Constants (`server/src/common/constants.ts`)

`BILLING_CYCLE_LEAD_DAYS = 30`, `BILLING_CYCLES_PER_RUN_MAX = 24`, `BILLING_JOB_FIRST_RUN_MS = 30_000`, `BILLING_JOB_INTERVAL_MS = 3_600_000`, `BILLING_JOB_BATCH = 50`, `PAYMENT_REFERENCE_MAX = 100`, `PAYMENT_NOTE_MAX = 500`, `VOID_REASON_MAX = 500`, `TAX_INVOICE_NUMBER_MAX = 50`, `TAX_INVOICE_SEND_TO_MAX = 10`, `BILLING_FILE_MAX_BYTES = ATTACHMENT_MAX_BYTES`. `BILLING_CYCLE_HORIZON = 3` is removed (replaced by days). No new dependency and no new environment variable.

## 6. Frontend contract

Paths are under `client/src/`. Plain words; dense full-width lists; `DatePicker` for dates; known data read-only; solid status badges with text.

### 6.1 RTK Query (`store/api/billingApi.ts`, extended)

| Endpoint | Kind | Tags |
| --- | --- | --- |
| `listBillingCycles(params)` | query | provides `{ BillingCycle, 'LIST' }` and `{ BillingCycle, id }` per row |
| `getReceivablesSummary(params)` | query | provides `{ BillingCycle, 'SUMMARY' }` |
| `getBillingCycle(id)` | query | provides `{ BillingCycle, id }`, `{ Payment, 'CYCLE-'+id }`, `{ TaxInvoice, 'CYCLE-'+id }` |
| `listWaitingPayments(params)` | query | provides `{ Payment, 'WAITING' }` |
| `recordPayment({ cycleId, body })` | mutation | invalidates `{ BillingCycle, cycleId }`, `{ BillingCycle, 'LIST' }`, `{ BillingCycle, 'SUMMARY' }`, `Engagement`, `{ Client, 'LIST' }`, `Client`, `{ Deal, dealId }`, `{ Deal, 'LIST' }`, `DealStageHistory`, `{ Account, accountId }`, `{ Proforma, 'LIST' }`, `Proforma`, `Dashboard` |
| `uploadPaymentProof({ paymentId, file })` | mutation (`upload-fetch`, progress) | `{ BillingCycle, cycleId }` |
| `voidPayment({ id, cycleId, body })` | mutation | the `recordPayment` set plus `{ Payment, 'WAITING' }` |
| `attachPayment({ id, body })` | mutation | the `recordPayment` set plus `{ Payment, 'WAITING' }` |
| `attachTaxInvoice({ cycleId, form })` | mutation (`upload-fetch`) | `{ BillingCycle, cycleId }`, `{ BillingCycle, 'LIST' }` |
| `getTaxInvoiceSendOptions(id)` | query | provides `{ TaxInvoice, id }` |
| `sendTaxInvoice({ id, cycleId, body })` | mutation | `{ BillingCycle, cycleId }`, `{ TaxInvoice, id }`, `{ Activity, 'LIST' }` |
| `voidTaxInvoice({ id, cycleId, body })` | mutation | `{ BillingCycle, cycleId }`, `{ BillingCycle, 'LIST' }` |

Downloads (`tax-invoices/:id/file`, `payments/:id/proof`) go through `lib/download.ts` as the Files card does.

Changed: `proformasApi` `markProformaPaid` and `clearProformaPaid` also invalidate `Engagement`, `BillingCycle`, `Client`, `Deal`, `DealStageHistory`, `Account`, `{ Payment, 'WAITING' }`. `billingApi.onboardClient` also invalidates `BillingCycle` and `{ Payment, 'WAITING' }`. A card payment arrives without a mutation: the deal and client pages refetch on focus (existing `refetchOnFocus`) and the period sheet uses `usePollWhileVisible` while a proforma is `PROCESSING`.

### 6.2 Routes and navigation

- `app/(protected)/billing/page.tsx` → `BillingManagement`.
- `lib/navigation.ts`: **Billing** after Proformas, `href: '/billing'`, an unused Hugeicons money icon, `requires: { module: 'BILLING', action: 'view' }` (Menu drawer on phones); `PAGE_META` `{ href: '/billing', meta: { title: 'Billing' } }`.
- `/clients/[id]`: new **Billing** tab (between Overview and Engagement), only with `canViewEngagements`.

### 6.3 Components

New, registered in `ui-registry.md` when built (the registry's planned names are used):

| Component | File | Notes |
| --- | --- | --- |
| `BillingManagement` | `components/billing/BillingManagement.tsx` | `ListPageLayout` + `ListToolbar` (search, refresh, Filters, Columns; no primary action). `ReceivablesStrip` above the rows. `WaitingPaymentsAlert` when any. Filters (`MultiFilterSelect`): Status (Not paid, Partly paid, Paid), When due (Overdue, Next 30 days, Later), Assigned to (`OwnerFilterSelect`, deal owner), Billing (One-time / Monthly / Quarterly / Yearly), Tax invoice (With / Without). URL query state, `ActiveFilterChips`, `ListPagination`, `useColumnVisibility`. Row click opens `BillingCycleSheet` |
| `BillingCycleTable` | `components/billing/BillingCycleTable.tsx` | Columns: Client (link), Period ("1 Jan – 31 Jan 2027" or "One-time"), Due, Amount, Paid, Still to pay (`MoneyValue`, right-aligned, tabular), Status, Proforma (number + `ProformaStatusBadge`), Tax invoice (number or "None"), Assigned to. `SortHead` on Due, Amount, Still to pay, Client. Also used, with `hideClient`, in the client's Billing tab |
| `BillingCycleStatusBadge` | `components/billing/BillingCycleStatusBadge.tsx` | Not paid, Partly paid, Paid, Waived; Overdue adds an alert icon and the word "Overdue". Never colour alone |
| `ReceivablesStrip` | `components/billing/ReceivablesStrip.tsx` | One line per currency: "Still to pay AED 12,400.00 · Overdue AED 3,150.00 · Next 30 days AED 4,200.00"; no cards inside cards |
| `BillingCycleSheet` | `components/billing/BillingCycleSheet.tsx` | Right `Sheet`: client, deal, period, due, amounts with VAT split (`VatSplitLine`), status; **Payments** list (`PaymentRow`); **Tax invoices** list (`TaxInvoiceRow`); proforma line with link and the "asks for a different amount" note; actions per `actions`: **Record payment**, **Attach tax invoice**, **Create proforma** |
| `PaymentRow` | `components/billing/PaymentRow.tsx` | Date, amount, method, reference, "By card (Stripe)" / "Marked paid on PI-…" / recorder, "Test" badge, proof download, **Remove** (menu, `BILLING.delete`, not for card payments); a removed one is struck through with its reason |
| `RecordPaymentDialog` | `components/billing/RecordPaymentDialog.tsx` | Amount (prefilled with what is left, shows "of AED 1,050.00"), Paid on (`DatePicker`, today), How (`OptionSelect`: Bank transfer, Cash, Cheque, Card, Other), Reference, Note, Proof (optional file input; uploaded right after save with `UploadRow` progress). Note when it is the first money: "This makes {company} an active client and moves the deal to Won." |
| `VoidPaymentDialog` | `components/billing/VoidPaymentDialog.tsx` | `AlertDialog` with a required reason; "The client stays active and the deal stays won." when that applies |
| `AttachTaxInvoiceDialog` | `components/billing/AttachTaxInvoiceDialog.tsx` | File (PDF, name, size, type checked inline), Invoice number, Issue date, Amount before VAT, VAT; shows the worked-out total read-only and a note when it differs from the period. ui-rules: "Upload of tax invoices/payment proofs uses an input of type file inside a Dialog with filename, size and type validation shown inline" |
| `TaxInvoiceRow` | `components/billing/TaxInvoiceRow.tsx` | Number, date, total, "Emailed on …", **Download**, **Email**, **Remove** |
| `SendTaxInvoiceDialog` | `components/billing/SendTaxInvoiceDialog.tsx` | Reuses `SendDocumentForm` (contacts, subject, message); "Email is not set up" state with a Download button |
| `VoidTaxInvoiceDialog` | `components/billing/VoidTaxInvoiceDialog.tsx` | `AlertDialog` with a required reason |
| `WaitingPaymentsAlert` and `AttachPaymentDialog` | `components/billing/WaitingPaymentsAlert.tsx`, `AttachPaymentDialog.tsx` | "2 payments are not on a period yet": each with deal, amount, reason in words ("The client is not set up yet. Set up the client from the deal" / "It does not fit a period. Choose one"), **Attach** (`BILLING.edit`) choosing among the deal's periods |
| `ClientBillingTab` | `components/clients/ClientBillingTab.tsx` | `ReceivablesStrip` for this client + `BillingCycleTable hideClient` + `BillingCycleSheet` |

Changed:

- `EngagementPanel`: status Active with "Active since {date}"; the First period row shows Paid / Partly paid and payments; a "Billing" link to the client's Billing tab; Change and Cancel setup hidden once active (as plan 21 said).
- `DealEngagementCard`: "Active client since {date}" and **Open billing**.
- `MarkProformaPaidDialog` / clear-mark confirm: the note "This makes {company} an active client and moves the deal to Won" when it is the first money and a setup exists, or "Saved. The client becomes active when it is set up" when not; clearing says the client stays active.
- `ProformaDetailView`: "Partly paid: AED x of y" and "Paid on the period" lines.
- Deal edit form (`DealValueFields`): value fields read-only with "From quotation {number} v{n}" while an accepted quotation exists (Q10).
- `ClientDetailView`: the Billing tab.

shadcn primitives: none to install (`sheet`, `dialog`, `alert-dialog`, `alert`, `table`, `input`, `select`, `popover`, `calendar`, `tabs`, `badge`, `progress`, `dropdown-menu` are installed). `components/ui/*` is not edited.

### 6.4 States and access

- `/billing` and the client Billing tab: `Skeleton` rows (`aria-label="Loading billing periods"`), destructive `Alert` with **Retry**, empty state "No billing periods yet. A period appears when a client is set up from a deal." With filters: "No periods match these filters" and **Clear filters**.
- `BillingCycleSheet`: skeleton while loading; 404 → "This period is no longer available"; mutation errors at the top of the dialog in an `aria-live` region; submit disabled while saving; field errors with `role="alert"`.
- `PermissionGate` around: the Billing nav item and tab (`BILLING.view`), Record payment / Attach tax invoice / proof upload (`BILLING.create`), Attach waiting payment (`BILLING.edit`), Email (`BILLING.send`), Remove (`BILLING.delete`), Create proforma (`PROFORMAS.create`). Presentation only; the server decides.

## 7. Tests

Lean testing (developer decision): backend-api and frontend-ui write pure unit specs with their code; no `test-writer` run; DB and e2e tests go to the combined test pass.

**Unit specs (with the code)**

- `cycle-rules.spec.ts`: status from paid amount (0 → UNPAID, part → PARTIAL, all → PAID); outstanding; overdue against company today; next period (a monthly period from 31 Jan ends 27 Feb, so the next starts 28 Feb; quarterly; yearly); which periods to generate (lead days, end date, cap, missed periods); payment fits (currency, amount ≤ outstanding, Decimal without drift).
- `money-mapping.spec.ts`: an `OnlinePayment` becomes a payment only when PAID, issue null and counting in the mode; test mode flagged; paid day in the company time zone across midnight; a mark maps day, method, reference, actor.
- `activation.service.spec.ts` (mocks): first money on period 1 activates once; second call with `ACTIVE` writes nothing; period 2 money never activates; Won already → no history row.
- `deal-stage.spec.ts` stays green: manual Won refused for every role.
- `deals.service` spec for `winByPaymentWithin`: OPEN → one history row, `closedAt` set; WON → nothing; LOST/archived → nothing.
- `proforma-status.spec.ts`: new row "period PAID → PAID".
- `tax-invoice` DTO and rules: total worked out, number trimmed, future issue date refused, total sent by the client refused (`forbidNonWhitelisted`).
- Guard metadata spec: each new route carries exactly the `@RequirePermission` of 4.1.

**Rolled-back dev DB run (orchestrator, as in features 19 to 21)**

- Guards per built-in role: Super Admin and Admin can record, attach, send, void; Manager and Sales get 200 on `GET /billing-cycles` in scope and 403 on writes; out-of-scope period → 404; Service staff 403 on every billing route. A custom role with `BILLING.create` Own scope on another person's deal's period → 404. Other-company ids → 404.
- Invariants: record more than outstanding → 400; status never sent by the client; the CHECKs and triggers (`payment_guard` refuses update of amount and delete; `tax_invoice_guard`); `Payment_one_live_mark`; cancel setup refused once a payment exists.
- **Exactly one Won row**: record two payments on period 1 at once on two connections → one `DealStageHistory` row to Won; settle the same `OnlinePayment` twice (webhook and timer) → one `Payment`; run the catch-up twice → nothing new.
- **Both orders**: (a) setup, then mark the first proforma paid → period Paid, engagement Active, account Active, deal Won; (b) mark paid (and separately a Stripe test payment) before setup, then save the setup → same result in the setup's transaction; (c) a deal paid before this feature → fixed by the first job run.
- Manual move to Won with no payment → 409, and with a payment → still 409.
- Period generation: monthly engagement started 3 months ago → periods up to 30 days ahead, idempotent on a second run.
- Row counts unchanged after rollback.

**Deferred to the combined test pass**: `test:db` and e2e for billing; every route per built-in role and scope (Own / Team / Company) with real users; webhook against record payment races on two servers; real Stripe test webhook end to end; real SMTP for the tax invoice email; the job on two servers.

**Manual test** (build-plan 22: "manual move to WON with no payment is rejected; first payment produces exactly one WON history row even if recorded twice"):

1. Open a deal in Awaiting Payment with no payment. Try to drag it to Won → "A deal is won when its first payment is recorded".
2. The developer's case: on a deal whose first proforma was paid (Stripe test or Mark as paid) and whose client was set up, restart the server and wait one minute. The client shows **Active**, the deal **Won**, the first period **Paid**. The deal's History shows one move to Won.
3. Setup first: accept a quotation, set up the client, then **Mark as paid** on the proforma → Active and Won at once. **Clear the paid mark** → the period is Not paid again, the client stays Active, the deal stays Won.
4. Payment first: accept, **Mark as paid** on the proforma (the dialog says the client becomes active when set up), then **Set up client** → Active and Won as soon as it is saved. `/billing` shows no waiting payment.
5. Stripe: on a new deal, pay the proforma with the test card, then set up the client → Active; the payment shows "By card (Stripe)" with a Test badge.
6. Part payment: on a period of AED 1,050, **Record payment** AED 500 by bank transfer with a proof PDF → Partly paid, AED 550 still to pay; the proforma page `/p` no longer offers card payment. Try AED 600 → "This is more than the AED 550.00 still to pay". Record AED 550 → Paid.
7. Record the same first payment twice quickly (two tabs) → the deal's History still shows one move to Won.
8. **Attach tax invoice**: a PDF, number INV-001, date, amount before VAT 1,000, VAT 50 → total 1,050 shown, row added. Attach INV-001 again → refused. **Email** it to a billing contact; the deal's activity shows the email. **Remove** it with a reason.
9. A monthly client started two months ago: `/billing` shows its past periods as Overdue and next month's period. A one-time client has one period.
10. `/billing` filters: Overdue, Not paid, Assigned to, Billing Monthly; the strip totals change with the filters.
11. On a later period, **Create proforma** → the proforma is on that period in the sheet.
12. As Sales: `/billing` shows only own deals' periods, no Record or Attach buttons. As Service staff: no Billing in the menu, `/billing` shows Access denied.
13. A deal whose accepted quotation is one-time shows One-time on the deal (Q10), and its value fields cannot be edited.
14. A phone at 390 px: the list scrolls sideways, the sheet and dialogs fit, the date fields are native.

## 8. Work split

1. `db-schema`: migrations 3.1, 3.2 (and 3.3 if Q10 is yes), Prisma schema, dev seed; apply with `migrate deploy`; CHECK and trigger checks in a rolled-back run; `migrate diff` result.
2. Then in parallel, once section 9 is answered (sections 3 to 6 are complete for the recommended answers):
   - `backend-api`: `billing` (payments, activation, cycles, tax invoices, job), `integrations`, the port in `online-payments`, the changes in `proformas`, `deals`, `accounts`, `pipelines`, `quotations` (accept), `clients`, `storage` registry, mail template; the unit specs of section 7.
   - `frontend-ui`: `billingApi.ts` additions, `proformasApi` tag changes, types, `/billing`, navigation, the client Billing tab and the components of 6.3.
3. Orchestrator: the rolled-back DB run of section 7 and a browser pass.
4. `invariant-reviewer` on the diff.
5. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md` (move `BillingCycleTable`, `RecordPaymentDialog`, `AttachTaxInvoiceDialog` from Planned), and the doc corrections below once the developer agrees.

No `test-writer` run (lean testing).

## 9. Open questions

Answered 2026-12-22: all as recommended, and the conflict rows below were added to CLAUDE.md.

### For the developer (plain words, each with a recommended answer)

1. **Does a part payment of the first bill make the company a client?** Recommended: yes. Any money recorded on the first period, even part of it, makes the client Active and the deal Won. The rest shows as "still to pay" on the Billing page.
2. **Do Stripe test payments count?** Recommended: yes, but only while the server runs Stripe test keys, so you can test the whole flow; they carry a "Test" label. Once live keys are set, test payments never count (as today).
3. **What if money arrives before the client is set up?** Decided by your instruction, not a question: it is kept as a waiting payment and lands on the first period the moment the setup is saved, which makes the client Active at once.
4. **How early should the next bill period appear?** Recommended: 30 days before it starts. A monthly client always shows next month; a yearly client shows next year a month before it starts.
5. **If the setup's start date is in the past, are the missed periods billed?** Recommended: yes. They appear as overdue, because the client owes them. (Waiving a period comes later; until then, pick the real start date.)
6. **Should the app make and email proformas for later months by itself?** Recommended: not yet. In this feature each later period has a **Create proforma** button; the automatic version comes with payment reminders (feature 23) so both use the same timing rules.
7. **What happens when a payment was recorded by mistake?** Recommended: **Remove** keeps it crossed out with the reason you give, and the period goes back to unpaid. The client stays Active and the deal stays Won; moving them back is a separate decision for later. Card payments cannot be removed here; refund them in Stripe.
8. **Who may record payments, attach and email tax invoices?** Recommended: Super Admin and Admin by default (the Billing Add, Send and Delete rights), as today for "Mark as paid". You can give these rights to Sales or Managers in Settings > Roles.
9. **Tax invoice amounts.** Recommended: staff type the amount before VAT and the VAT from the Tally invoice; the app works out the total. If it differs from the period's amount, the screen says so but still saves it (Tally may legitimately differ, for example after a discount).
10. **The deal says Monthly but the accepted quotation is one-time.** Recommended: the deal follows the accepted quotation. When a quotation is accepted, the deal's billing (one-time or monthly etc.), currency and price are copied from it, and they cannot be edited while that quotation stays accepted. Deals that already disagree are corrected once by this feature. (The other choice, a warning only, leaves two prices on one deal and reports would add up the wrong one.)
11. **Waiving a period** (the client does not have to pay it). Recommended: not in this feature. Ask for it when you need it.
12. **Proof of payment.** Recommended: optional, one file per payment, PDF, JPEG or PNG up to 10 MB.
13. **Tax invoice email wording.** Recommended: a standard subject and message that staff can change in the send dialog each time; no new settings screen now.
14. **Card payments with a problem** (wrong amount, paid twice, or paid on a lost deal). Recommended: not recorded automatically. The bell already asks someone to check; they record the right amount by hand.
15. **"Companies" and "Clients" look the same in the sidebar.** They are the same companies seen two ways: Companies lists every outside company (prospects included, for sales); Clients lists only companies that were set up for billing (for delivery and billing). Recommended: keep both, and add one short line at the top of each list explaining this ("All companies, including prospects" / "Companies you bill. Prospects are under Companies"). Once this feature is built, a paid client also shows Active on both lists, which removes most of the confusion.

### Conflicts in the docs (need the developer's confirmation; proposed rows for the `CLAUDE.md` table)

| Docs say | This plan uses |
| --- | --- |
| architecture: `payment.recorded` → listeners set Engagement ACTIVE, Account ACTIVE, Deal WON and emit `engagement.activated`, `deal.won`, `billing-cycle.created` | No events: activation runs inside the payment's transaction through `ActivationService`, `AccountsService`, `DealsService` (exactly once, never on rolled-back data); 23 plans reminders from a change feed |
| db-schema `Payment`: `billingCycleId` required, `paidAt` DATE | `billingCycleId` null only while waiting for the setup, `dealId` always; `paidOn`; plus `source`, `currency`, `onlinePaymentId`, `testMode`, void columns |
| plan 20 5.17: 22 drops the five paid-by-hand columns and points Mark as paid at real payments | Columns stay; each mark writes (and its clearing voids) one `PROFORMA_MARK` payment in the same transaction |
| db-schema `Engagement.autoGenerateCycles` (left to 22 by the 2026-12-22 row) | Not added: every active recurring engagement gets its periods until its end date |
| architecture "keep N future cycles", constant `BILLING_CYCLE_HORIZON = 3` | Periods appear `BILLING_CYCLE_LEAD_DAYS = 30` before they start; the constant is replaced |
| architecture: tax invoice records "number/date/amount/VAT" | Staff send subtotal and VAT; the server works out the total (the client never submits totals); the record can be voided (not in db-schema) |
| db-schema `TaxInvoice` has no void; `invoiceNumber` unique per company | `voidedAt` etc.; number unique among live ones, so a corrected upload can reuse it |
| ui-rules: deal and client tabs "Overview, Quotations, Billing, Services, Documents, Timeline" | Client: Overview, Billing, Engagement; deal: no new tab (its Client setup card links to Billing) |
| db-schema `Payment` "optional proof attachment" (an `Attachment` row) | Proof columns on `Payment` itself, stored under `payments/…` as the architecture storage table says |
| plan 20 5.17: `LATER_PERIOD` proformas join by start date alone | Join by start date only when currency and total also match, as the first period does (plan 21 5.5) |

### Not decided here

- No package outside the approved list is needed.
- Progress-tracker Open decisions that touch this feature and stay open: "Exact UAE VAT/tax-invoice rules for invoice timing and content (confirm with the firm's accountants)" — this plan only stores what Tally issued, so it does not block; the combined test pass.
- Plan 20's deferred migration B2 stays deferred; this feature does not depend on it.
