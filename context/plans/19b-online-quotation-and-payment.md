# 19b Online quotation link, e-signature and Stripe payment

Written 2026-12-21 against the committed tree (`e33f500`, 19a as built). Where the docs lag, the code is right.

Developer decisions this plan follows:

- **D1 (2026-12-21).** Stripe is the payment gateway. A payment link is made and sent with the quotation. This replaces "manual payment link after acceptance" (2026-12-19) and brings "Online payment gateway" into scope.
- **D2 (2026-12-19).** Customer link; typed name plus drawn signature with an audit trail; upload of an offline signed copy when staff accept.

**Developer answers (2026-12-21)**: Q1, Q2, Q3, Q5, Q6 and Q7 as recommended. Q4: "this is where proforma invoice comes. When recurring we can generate a link and send at that time, which will be implemented after this." So:

- The quotation link takes the first period only. Each later period is paid through a proforma invoice with its own payment link, built after 19b (features 20 and 22). No Stripe subscription.
- Part B must let a proforma become a second payment subject without rework: `PaymentSubjectRegistry` is keyed by a subject kind (`QUOTATION` now), and gateway, settle, webhook and timer know nothing about quotations beyond the subject. `OnlinePayment.quotationId` stays required in 19b; feature 20 makes it nullable, adds `proformaId` and a CHECK that exactly one is set. No unused columns or enum values now.
- Feature 20 must refuse a second charge for a first period already paid through the quotation.

The feature is built as two parts, each with its own migration, manual test and commit:

- **Part A**: link, public page, online signature, signed PDF, offline signed copy. No Stripe.
- **Part B**: Stripe payment on top of Part A.

## 1. Goal

Staff send a quotation and the email has a **View, accept and pay** button. The client opens it without a login, reads the quotation, types their name, draws a signature and presses **Accept and sign**. The quotation becomes Accepted, the deal moves to Awaiting Payment, the deal owner sees it in the bell, and both sides can download a signed PDF; the PDF that was sent never changes. The client then presses **Pay now**, pays on Stripe's own page and returns to a page that says Paid once our server has heard it from Stripe. Staff see Paid on the quotation, can copy the link, replace it, turn it off, or turn off online payment when the client pays by bank transfer. When a client signs on paper, staff accept and attach the signed copy. Without Stripe keys everything except payment works and payment is hidden.

## 2. Scope

**In, Part A**: `QuotationLink`, `QuotationSignature`, `QuotationSignedFile`; the public API and `/q` page; link in the send email; Copy link, New link, Turn off link; accept and sign; signed PDF; offline signed copy; `decidedVia`; stage history without a user; bell notification on acceptance; public throttling and page headers.

**In, Part B**: `online-payments` module; `OnlinePayment`; Stripe hosted Checkout; webhook; reconciliation timer; Pay now and payment states on the page; payment list and "Let the client pay online" for staff; test-mode labels; bell notification on payment.

**Out**

- `Engagement`, `BillingCycle`, `Payment`, tax invoice, moving a deal to Won: 21 and 22 (5.9 says what they pick up).
- Subscriptions, saved cards, automatic renewal: decided in 22.
- Deposits and part payments. Refunds and disputes: done in the Stripe dashboard, not shown in the app.
- Declining online, choosing a package online, comments or chat on the page, a client login.
- Checking the signer by email code or SMS. Emailing the signed copy automatically.
- A link or QR code printed in the PDF. The `pay-now` slot of 19a stays empty (5.3).
- Reminders to pay (23). Payment on proformas (20) or billing cycles (22, 23).
- Online links for versions sent before 19a (no stored HTML): the staff page says "Revise it to send an online link".

## 3. Prisma changes

Hand-written SQL, applied with `migrate deploy`. Add the usual back-relations on `Company`, `User` and `Quotation`.

### 3.1 Migration A: `20261221090000_add_quotation_links_and_signatures`

```prisma
enum QuotationDecisionChannel {
  STAFF  // a signed-in person marked it
  ONLINE // the client signed on the public page
}

// NotificationKind gains QUOTATION_ACCEPTED

model Quotation {
  // ...existing
  // Set exactly when decidedAt is. decidedById is set only for STAFF (CHECK).
  decidedVia QuotationDecisionChannel?
  links      QuotationLink[]
  signature  QuotationSignature?
  signedFile QuotationSignedFile?
}

model DealStageHistory {
  // Null: the client moved it by accepting online.
  // Keep the existing relation name and onDelete; only make both fields optional.
  changedById String? @db.Uuid
  changedBy   User?
}

// One row per link. The token is derived from id and LINK_SECRET and is never stored (5.1).
model QuotationLink {
  id            String    @id @default(uuid()) @db.Uuid
  companyId     String    @db.Uuid
  quotationId   String    @db.Uuid
  createdById   String    @db.Uuid
  createdAt     DateTime  @default(now()) @db.Timestamptz(3)
  firstOpenedAt DateTime? @db.Timestamptz(3)
  revokedAt     DateTime? @db.Timestamptz(3)
  revokedById   String?   @db.Uuid

  company   Company   @relation(fields: [companyId], references: [id], onDelete: Restrict)
  // Cascade only ever matters for a draft whose first send failed.
  quotation Quotation @relation(fields: [quotationId], references: [id], onDelete: Cascade)
  createdBy User      @relation("QuotationLinkCreator", fields: [createdById], references: [id], onDelete: Restrict)
  revokedBy User?     @relation("QuotationLinkRevoker", fields: [revokedById], references: [id], onDelete: Restrict)

  @@index([quotationId])
  @@index([companyId])
}

// Append-only except signedPdfStorageKey, which is set once.
model QuotationSignature {
  id                  String   @id @default(uuid()) @db.Uuid
  companyId           String   @db.Uuid
  quotationId         String   @unique @db.Uuid
  linkId              String   @db.Uuid
  signerName          String
  signerJobTitle      String?
  // [[x,y,x,y,...], ...] integers in a 600 x 200 box.
  strokes             Json
  // The exact sentence the client ticked.
  statement           String
  ipAddress           String?
  userAgent           String?
  // SHA-256 of the stored PDF and HTML at the moment of signing.
  pdfSha256           String
  htmlSha256          String
  signedAt            DateTime @db.Timestamptz(3)
  signedPdfStorageKey String?  @unique

  company   Company       @relation(fields: [companyId], references: [id], onDelete: Restrict)
  quotation Quotation     @relation(fields: [quotationId], references: [id], onDelete: Restrict)
  link      QuotationLink @relation(fields: [linkId], references: [id], onDelete: Restrict)

  @@index([companyId])
  @@index([linkId])
}

// The paper copy staff upload for an acceptance they recorded themselves.
model QuotationSignedFile {
  id           String   @id @default(uuid()) @db.Uuid
  companyId    String   @db.Uuid
  quotationId  String   @unique @db.Uuid
  storageKey   String   @unique
  fileName     String
  contentType  String
  byteSize     Int
  uploadedById String   @db.Uuid
  createdAt    DateTime @default(now()) @db.Timestamptz(3)

  company    Company   @relation(fields: [companyId], references: [id], onDelete: Restrict)
  quotation  Quotation @relation(fields: [quotationId], references: [id], onDelete: Restrict)
  uploadedBy User      @relation("QuotationSignedFileUploader", fields: [uploadedById], references: [id], onDelete: Restrict)

  @@index([companyId])
  @@index([uploadedById])
}
```

Raw SQL. A CHECK passes on NULL, so every nullable comparison carries its own `IS NOT NULL`.

```sql
ALTER TABLE "DealStageHistory" ALTER COLUMN "changedById" DROP NOT NULL;

-- Backfill before the trigger is replaced. The old trigger does not compare this column.
ALTER TABLE "Quotation" ADD COLUMN "decidedVia" "QuotationDecisionChannel";
UPDATE "Quotation" SET "decidedVia" = 'STAFF' WHERE "decidedAt" IS NOT NULL;

-- Quotation_status_fields: same text as in 20261219090000, with the line
--   (("decidedAt" IS NULL) = ("decidedById" IS NULL))
-- replaced by:
--   (("decidedAt" IS NULL) = ("decidedVia" IS NULL))
--   AND (("decidedById" IS NOT NULL) = ("decidedVia" IS NOT NULL AND "decidedVia" = 'STAFF'))
--   AND ("decidedVia" IS NULL OR "decidedVia" <> 'ONLINE' OR "status" = 'ACCEPTED')

-- quotation_frozen (CREATE OR REPLACE from 20261219120000): "decidedVia" joins "decidedAt",
-- "decidedById" and "decisionNote" in the list fixed once a version is in an end state.

CREATE UNIQUE INDEX "QuotationLink_one_active" ON "QuotationLink"("quotationId") WHERE "revokedAt" IS NULL;
ALTER TABLE "QuotationLink"
  ADD CONSTRAINT "QuotationLink_revoked" CHECK (("revokedAt" IS NULL) = ("revokedById" IS NULL));

ALTER TABLE "QuotationSignature"
  ADD CONSTRAINT "QuotationSignature_texts" CHECK (
    btrim("signerName") <> '' AND char_length("signerName") <= 120
    AND ("signerJobTitle" IS NULL OR (btrim("signerJobTitle") <> '' AND char_length("signerJobTitle") <= 120))
    AND btrim("statement") <> '' AND char_length("statement") <= 1000
    AND ("ipAddress" IS NULL OR char_length("ipAddress") <= 45)
    AND ("userAgent" IS NULL OR char_length("userAgent") <= 300)),
  ADD CONSTRAINT "QuotationSignature_strokes" CHECK (
    jsonb_typeof("strokes") = 'array' AND octet_length("strokes"::text) <= 60000),
  ADD CONSTRAINT "QuotationSignature_digests" CHECK (
    "pdfSha256" ~ '^[0-9a-f]{64}$' AND "htmlSha256" ~ '^[0-9a-f]{64}$');

ALTER TABLE "QuotationSignedFile"
  ADD CONSTRAINT "QuotationSignedFile_type" CHECK ("contentType" IN ('application/pdf', 'image/png', 'image/jpeg')),
  ADD CONSTRAINT "QuotationSignedFile_size" CHECK ("byteSize" BETWEEN 1 AND 10485760),
  ADD CONSTRAINT "QuotationSignedFile_name" CHECK (btrim("fileName") <> '' AND char_length("fileName") <= 150);

-- quotation_signature_frozen(): BEFORE UPDATE OR DELETE. DELETE raises check_violation. UPDATE raises
-- unless the only change is "signedPdfStorageKey" from NULL to a value.
```

If PostgreSQL refuses the `UPDATE` and the later `ALTER TABLE` in one migration, `db-schema` splits the backfill into its own migration.

### 3.2 Migration B: `20261221150000_add_online_payments`

```prisma
enum PaymentGatewayKind { STRIPE }

enum OnlinePaymentStatus {
  OPEN       // checkout made (or being made), not paid
  PROCESSING // the client finished; the bank has not confirmed yet
  PAID
  FAILED
  EXPIRED
}

enum OnlinePaymentIssue {
  AMOUNT_MISMATCH // amount or currency received is not what we asked for
  DUPLICATE       // another payment for this quotation is already PAID
  DEAL_CLOSED     // the deal was lost, won or archived when the money arrived
}

// NotificationKind gains PAYMENT_RECEIVED

model QuotationLink {
  // Staff switch: off when the client pays by bank transfer.
  allowPayment Boolean @default(true)
}

// One checkout attempt. Not a billing Payment: feature 22 creates those (5.9).
model OnlinePayment {
  id                String              @id @default(uuid()) @db.Uuid
  companyId         String              @db.Uuid
  quotationId       String              @db.Uuid
  gateway           PaymentGatewayKind  @default(STRIPE)
  status            OnlinePaymentStatus @default(OPEN)
  // False: a test payment, no real money.
  livemode          Boolean
  // Copied from Quotation.total under the lock. Never from a request.
  amount            Decimal             @db.Decimal(14, 2)
  currency          String              @db.Char(3)
  expiresAt         DateTime            @db.Timestamptz(3)
  providerSessionId String?             @unique
  // The provider's payment reference, for finding it in the dashboard.
  providerPaymentId String?
  receivedAmount    Decimal?            @db.Decimal(14, 2)
  receivedCurrency  String?             @db.Char(3)
  paidAt            DateTime?           @db.Timestamptz(3)
  issue             OnlinePaymentIssue?
  // Last time the timer asked the provider.
  checkedAt         DateTime?           @db.Timestamptz(3)
  createdAt         DateTime            @default(now()) @db.Timestamptz(3)
  updatedAt         DateTime            @updatedAt @db.Timestamptz(3)

  company   Company   @relation(fields: [companyId], references: [id], onDelete: Restrict)
  quotation Quotation @relation(fields: [quotationId], references: [id], onDelete: Restrict)

  @@index([quotationId, createdAt])
  @@index([companyId, status])
  @@index([status, checkedAt])
}
```

```sql
CREATE UNIQUE INDEX "OnlinePayment_one_running" ON "OnlinePayment"("quotationId", "livemode")
  WHERE "status" IN ('OPEN', 'PROCESSING');
-- No unique index on PAID: a second payment must be recorded and flagged, never refused.
ALTER TABLE "OnlinePayment"
  ADD CONSTRAINT "OnlinePayment_amount" CHECK ("amount" > 0 AND "currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "OnlinePayment_received" CHECK (
    ("receivedAmount" IS NULL) = ("receivedCurrency" IS NULL)
    AND ("receivedAmount" IS NULL OR "receivedAmount" >= 0)
    AND ("receivedCurrency" IS NULL OR "receivedCurrency" ~ '^[A-Z]{3}$')),
  ADD CONSTRAINT "OnlinePayment_paid" CHECK (
    ("status" = 'PAID') = ("paidAt" IS NOT NULL)
    AND ("status" = 'PAID') = ("receivedAmount" IS NOT NULL)
    AND ("issue" IS NULL OR "status" = 'PAID'));
-- online_payment_guard(): BEFORE UPDATE OR DELETE. DELETE raises. id, companyId, quotationId, gateway,
-- livemode, amount, currency and createdAt never change; providerSessionId changes only from NULL;
-- once PAID, status, paidAt, receivedAmount, receivedCurrency and providerPaymentId are fixed.
```

**Seed**: none. `seed-dev-quotations.ts` sets `decidedVia: 'STAFF'` where it sets a decision.

**Permissions**: no new module, no matrix change.

## 4. API contract

### 4.1 Staff routes (`QuotationsController`)

All ids `ParseUUIDPipe` v4; scope on the deal's owner through the existing `scopeWhere` (404 out of scope).

| Method and path | Guard | Body | Returns |
| --- | --- | --- | --- |
| `POST /quotations/:id/send` (change) | `QUOTATIONS, send` | `SendQuotationDto` + `includeLink?`, `allowPayment?` (B) | `QuotationDetail` |
| `POST /quotations/:id/mark-sent` (behaviour only) | `QUOTATIONS, send` | `EmptyBodyDto` | `QuotationDetail`; a link is made |
| `POST /quotations/:id/link` | `QUOTATIONS, send` | `EmptyBodyDto` | `QuotationDetail`; makes a link, or replaces the active one |
| `DELETE /quotations/:id/link` | `QUOTATIONS, send` | none | `QuotationDetail`; idempotent |
| `PATCH /quotations/:id/link` (B) | `QUOTATIONS, send` | `UpdateQuotationLinkDto` | `QuotationDetail` |
| `POST /quotations/:id/signed-copy` | `QUOTATIONS, edit` | multipart, one part `file` | `QuotationDetail` |
| `GET /quotations/:id/signed-copy` | `QUOTATIONS, view` | | file stream (signed PDF or the uploaded file), attachment |

### 4.2 Public routes (`PublicQuotationController`, class-level `@Public()`, `PublicThrottlerGuard`)

The token travels only in the `X-Quotation-Token` header. It is never in a path, query or body, so it cannot reach access logs, `HttpExceptionFilter` logs or a referrer. `configureApp` adds the header to `allowedHeaders`. Every answer carries `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` and `X-Content-Type-Options: nosniff`.

| Method and path | Body | Returns |
| --- | --- | --- |
| `GET /public/quotation` | | `PublicQuotation` |
| `GET /public/quotation/document` | | `{ html: string }` |
| `GET /public/quotation/pdf` | | the PDF as sent |
| `GET /public/quotation/signed-pdf` | | the online-signed PDF; 404 when signed on paper or not signed |
| `POST /public/quotation/accept` | `AcceptQuotationDto` | `PublicQuotation` |
| `POST /public/quotation/checkout` (B) | `EmptyBodyDto` | `{ url: string }` |

### 4.3 Webhook (B, `online-payments/stripe-webhook.controller.ts`)

`POST /webhooks/stripe`, `@Public()`, not throttled, `@HttpCode(200)`, returns `{ received: true }`. It takes `@Req() RawBodyRequest<Request>` and the `Stripe-Signature` header and has no DTO: the signature over the raw bytes is the validation. This is a deliberate exception to "Every POST has a class-validator DTO".

### 4.4 DTOs

- `SendQuotationDto` adds `includeLink?: boolean` and (B) `allowPayment?: boolean`: `@IsOptional() @IsBoolean()`, both default true.
- `UpdateQuotationLinkDto` (B): `allowPayment: boolean`, `@IsBoolean()`.
- `AcceptQuotationDto`:
  - `name`: `@Transform(collapseSpaces) @IsString() @Length(2, 120)`
  - `jobTitle?`: `@IsOptional() @Transform(collapseToNull) @IsString() @MaxLength(120)`
  - `agree`: `@Equals(true, { message: 'Tick the box to accept' })`
  - `strokes`: `@IsArray() @ArrayMinSize(1) @ArrayMaxSize(60)`, then `parseStrokes` in the service: each stroke an even-length array of 2 to 2000 integers, x 0 to 600, y 0 to 200, at most 6000 numbers in total, bounding box at least 40 wide. Otherwise 400 on `strokes`, "Draw your signature". Six thousand numbers stay well under the 100 KB JSON body limit.
- Signed copy: `UPLOAD_OPTIONS` moves from `attachments.controller.ts` to `common/upload-options.ts`; 10 MB; `detectFileType` limited to PDF, PNG and JPEG; `cleanFileName`.

### 4.5 Types (staff types mirrored in `client/src/types/index.ts`)

```ts
type QuotationOnline = {
  /** The version has a stored document and is SENT or ACCEPTED. */
  available: boolean;
  link: {
    /** Null without QUOTATIONS send. */
    url: string | null;
    createdAt: string;
    firstOpenedAt: string | null;
    allowPayment: boolean; // B
  } | null;
  signature: { name: string; jobTitle: string | null; signedAt: string; ipAddress: string | null } | null;
  signedFile: { fileName: string; uploadedBy: { id: string; name: string }; uploadedAt: string } | null;
  gateway: 'OFF' | 'TEST' | 'LIVE'; // B
  payments: QuotationPayment[];     // B, newest first
};

type QuotationPayment = {
  id: string;
  status: 'OPEN' | 'PROCESSING' | 'PAID' | 'FAILED' | 'EXPIRED';
  testMode: boolean;
  amount: string;
  currency: string;
  receivedAmount: string | null;
  receivedCurrency: string | null;
  issue: 'AMOUNT_MISMATCH' | 'DUPLICATE' | 'DEAL_CLOSED' | null;
  reference: string | null; // providerPaymentId
  createdAt: string;
  paidAt: string | null;
};

// QuotationDetail gains
//   online: QuotationOnline; decidedVia: 'STAFF' | 'ONLINE' | null;
//   actions.link: boolean; actions.addSignedCopy: boolean; actions.togglePayment: boolean (B)
// QuotationListItem gains (B)
//   payment: { status: 'PAID' | 'PROCESSING'; testMode: boolean } | null
// QuotationSendOptions gains canLink: boolean and (B) onlinePayment: 'OFF' | 'TEST' | 'LIVE'
// DealStageMove.by becomes UserRef | null (null = the client, online)

type PublicQuotation =
  | { state: 'EXPIRED' | 'REPLACED' | 'CLOSED'; number: string; seller: PublicSeller }
  | {
      state: 'OPEN' | 'ACCEPTED';
      number: string;
      version: number;
      seller: PublicSeller;
      clientName: string;
      validUntil: string;
      currency: string;
      billingInterval: BillingInterval;
      lines: { name: string; description: string | null; quantity: string; total: string }[];
      subtotal: string;
      vatRate: string;
      vatAmount: string;
      total: string;
      /** The document shows a package comparison (5.5). */
      showsPackages: boolean;
      /** The sentence to tick. Null once accepted. */
      statement: string | null;
      acceptedAt: string | null;
      signedBy: string | null;
      canDownloadSigned: boolean;
      payment: PublicPayment; // B
    };
type PublicSeller = { name: string; email: string | null; phone: string | null };
type PublicPayment = {
  /** AFTER_ACCEPT: payment is offered once the quotation is accepted. */
  state: 'OFF' | 'AFTER_ACCEPT' | 'READY' | 'PROCESSING' | 'PAID';
  testMode: boolean;
  paidAt: string | null;
};
```

Names come from the frozen content, not from today's settings. No id of a quotation, deal, account, contact or user is ever in a public answer.

### 4.6 Errors

| Case | Status and message |
| --- | --- |
| Token missing, malformed, wrong, turned off, or for a draft | 404 "This link is not valid. Ask for a new one" (one message for all) |
| Accept when already accepted | 409 "This quotation is already accepted" |
| Accept or pay when expired, replaced or closed | 409 "This quotation can no longer be accepted. Contact us" |
| Checkout: not accepted / already paid / being confirmed / payment off | 409 "Accept the quotation first" / "This quotation is already paid" / "Your payment is being confirmed" / "Online payment is not available. Contact us" |
| Stripe unreachable or refuses | 502 "The payment page could not be opened. Try again in a minute" |
| Too many requests | 429 with `Retry-After` |
| Link on a draft, an ended version, or one with no stored HTML | 409 "Only a sent or accepted quotation can have a link" / "Revise it to send an online link" |
| Signed copy on a version not accepted by staff | 409 "Add a signed copy to an accepted quotation" / "The client signed this online" |
| Signed copy wrong type / too large | 400 "Use a PDF, JPG or PNG file" / 413 |
| Webhook: bad or missing signature / keys not set / our own failure | 400 / 404 / 500 (Stripe retries) |

No public route ever answers 401 or 403, so the client's refresh logic is never triggered.

## 5. Service rules

### 5.1 Link token

`token = base64url(link id, 16 bytes) + "." + base64url(HMAC-SHA256(LINK_SECRET, "quotation-link:v1:" + link id))`.

- Staff can copy the link again at any time, and a leaked database or backup still opens nothing, because the secret is not in it. Storing a hash (as for reset tokens) would make Copy link impossible; storing the token itself would put working links in every backup.
- `readLinkToken(token)` is pure: length and alphabet check, HMAC with `timingSafeEqual`, then the id. No database query happens for a token that fails.
- **New link** revokes the active row and inserts a new one in one transaction. **Turn off** revokes it. The old URL answers 404 at once.
- URL: `${CLIENT_URL}/q#token=<token>`. The fragment is not sent to any server or in a referrer (the reset-password page already works this way). The page reads it once and strips it from the address bar.
- `LINK_SECRET`: at least 32 characters, required in production. Elsewhere, when unset, it is derived from `JWT_ACCESS_SECRET` with HKDF and the label `quotation-link`. Changing it ends every link.

### 5.2 Pieces and where they live

| Piece | Module | Job |
| --- | --- | --- |
| `link-token.ts` | `quotations/online/` | Pure: make and read tokens |
| `public-state.ts` | `quotations/online/` | Pure: `publicState(facts, today, now)` and the customer wording |
| `signature-strokes.ts` | `quotations/online/` | Pure: `parseStrokes`, `strokesPath` (SVG path from integers only) |
| `QuotationLinksService` | `quotations/online/` | `ensureWithin(tx, ...)`, replace, revoke, `urlOf`, `resolve(token)` |
| `PublicQuotationService`, `PublicQuotationController` | `quotations/online/` | Public reads, accept, checkout |
| `SignedCopyService` | `quotations/online/` | Signed PDF on first request; the offline upload |
| `quotation-decision.ts` | `quotations/` | `acceptWithin(tx, { row, facts, by })`, shared by staff `decide` and the online accept. `lockSeries` splits into the scoped version and `lockSeriesById(tx, companyId, id)` |
| `signed-block.ts`, `public-styles.ts` | `document-html/` | Signature block as `SafeHtml`; extra screen CSS |
| `PublicThrottlerGuard` | `common/guards/` | 5.10 |
| `online-payments/` (B) | new module | `PaymentGateway` interface and token `PAYMENT_GATEWAY`; `StripeGateway` (the only file importing `stripe`); `OnlinePaymentsService`; webhook controller; `OnlinePaymentReconcileService`; `PaymentSubjectRegistry`; pure `settle-payment.ts` and `minor-units.ts` |

Import direction: `quotations → online-payments → audit, prisma`. The payments module never reads quotation tables. `QuotationsService` registers a `PaymentSubject` in `onModuleInit`, the pattern of `ReminderRegistry` and `StoredContentRegistry`:

```ts
type PaymentSubject = {
  /** Locks the deal, the quotation rows, then the active link. Null when gone. */
  lock(tx, companyId: string, quotationId: string): Promise<{
    payable: boolean; dealOpen: boolean; amount: Prisma.Decimal; currency: string; label: string;
  } | null>;
  /** In the settling transaction, once, when a payment becomes PAID. */
  paid(tx, payment: PaidPayment): Promise<void>;
};
```

`payable` here covers what quotations know (status, deal, link, `allowPayment`); the payments module adds gateway, currency, minimum and existing payment rows.

### 5.3 What the client sees

`publicState`, first match wins:

| State | When |
| --- | --- |
| 404 | link revoked, or the quotation is `DRAFT` (a send in progress or failed) |
| `REPLACED` | `SUPERSEDED`: "A newer version was sent. Use the link in the latest email" |
| `EXPIRED` | `EXPIRED`, or `SENT` with `validUntil` before today in company time (the hourly job may be late) |
| `CLOSED` | `REJECTED`; `SENT` while the deal is archived, not open, or another version is accepted; `ACCEPTED` more than `QUOTATION_LINK_DAYS_AFTER_ACCEPT = 90` days ago |
| `ACCEPTED` | `ACCEPTED` |
| `OPEN` | `SENT` otherwise |

- For `REPLACED`, `EXPIRED` and `CLOSED` only the number and the seller's contact details are returned; document, PDF and checkout answer 409.
- **Document**: the stored HTML, `publicScreenStyles()` added as a second `<style>` before `</head>`, then `inlineAssets` with brand images as data URIs. Fonts are left out (the resolver returns null and the rule is dropped) to keep the download small on a phone. The stored file is never changed or rendered again.
- **The document carries no link or button.** The renderer forbids links and scripts, and the PDF is frozen while links can be replaced. Accept and Pay are on our page around the document; the `pay-now` slot stays empty.
- `firstOpenedAt` is set once by a conditional update on `GET /public/quotation`. Staff opening the link also counts, so the label is "First opened". Email scanners that do not run scripts do not count.

### 5.4 Link lifecycle

- **Send** with `includeLink` (default): step A (`claimWithin`) calls `ensureWithin`, so the URL exists before the email. The link answers 404 until step B marks the version `SENT`; a failed send leaves a link on a draft, still 404, reused by the next try. Resend reuses the active link, or makes one when none is active.
- **Mark as sent** makes a link too, so staff can paste it into WhatsApp.
- `quotationEmail(subject, message, link?)` adds a button and the plain URL below the staff message, also in the text part. Label: "View and accept" (A); "View, accept and pay" (B) when payment is on, `allowPayment` is set and the total can be paid online.
- `actions.link`: `QUOTATIONS.send`, `SENT` or `ACCEPTED`, `htmlStorageKey` present, deal not archived.
- A new version still in draft does not close the sent one: the client can accept v1 until v2 is sent. Staff who do not want that turn off the link.

### 5.5 Accept and sign

1. Resolve the token. Read the stored PDF and HTML and compute both SHA-256 values with no transaction open. A missing file: 500, nothing changes.
2. Load the people to notify (5.8), outside the transaction.
3. One transaction, retried once on deadlock: `lockForQuotationWrite` (deal), quotation rows by version, then the link row `FOR SHARE` (still active). `assertCanDecide(facts, 'ACCEPTED', today)`; its errors become the 4.6 customer messages, because the internal ones mention the deal.
4. `acceptWithin`: `ACCEPTED`, `decidedAt`, `decidedVia: 'ONLINE'`, `decidedById: null`; insert `QuotationSignature`; `deals.moveToAwaitingPayment(tx, companyId, null, dealId)`; audit; notifications.

- `moveToAwaitingPayment` takes `actorId: string | null`. The history row and the audit row then have no user. Naming the deal owner there would claim they did something they did not.
- **Two people signing at once**: the locks put them in a row; the second gets 409 and the page reloads as Accepted.
- **Staff marking accepted by hand** uses the same `acceptWithin` with `by: { via: 'STAFF', userId }`. The client then sees Accepted and can pay, without signing.
- **Statement** (server-built, stored as shown): "I accept quotation {number} (version {version}) from {seller} for {total}{period}, including its terms, on behalf of {client}, and I am allowed to do so."
- **What is accepted is the lines and the total.** As built, a Packages and plans section is information only: `quotationTotals` adds up the lines, and no package choice is stored. With `showsPackages` the page adds "You are accepting the items and total listed here. For a different package, contact us before you accept." Staff then revise with the chosen package (Q5).
- IP comes from `req.ip`, so `TRUST_PROXY_HOPS` must be right in production. User agent: control characters removed, cut to 300. Neither enters a log or an audit payload.

### 5.6 Signed copies

- **Online**: made on the first request for it. Read the stored HTML, `fillSlots(html, { signature: signedBlock(...) })`, `PdfService.printHtml` with all assets and fonts, no transaction open. Store under `documents/{companyId}/quotation/{id}/signed/{uuid}.pdf` with `cleanup.expect`, then in one transaction set `signedPdfStorageKey` where it is null and `settleWithin`. If another request won, `settleFailedUpload` removes ours and the winner's file is served. Later requests stream the stored file. A 503 from the renderer means "Try again in a minute"; the acceptance stands.
- `signedBlock`: name, job title, date and time in company time with its zone, IP address, signature id, the SHA-256 of the PDF as sent, the statement, and the drawing as an inline `<svg viewBox="0 0 600 200">` whose path is built from validated integers. It is made only with the `html` tag. It starts with `<style>.signature .sig-grid{display:none}</style>`, so the blank paper lines disappear from the signed copy. If the Acceptance section is off, the slot at the end of the document is used, as 19a planned.
- `pdfStorageKey` and `htmlStorageKey` stay frozen by the existing trigger: the sent PDF never changes.
- **Offline**: the Accept dialog accepts first, then uploads. If the upload fails, the quotation is still accepted and the file can be added from the page. Only for `decidedVia = STAFF`. One file; a new upload replaces it (`dueNowWithin` on the old key) and is audited with `replaced: true`. Same upload steps as attachments: `expect`, save, transaction with `settleWithin`, `settleFailedUpload` on failure.
- `StoredContentRegistry`: the `quotations` check also covers `signedPdfStorageKey` and `QuotationSignedFile.storageKey`. Without this the clean-up job could delete signed copies.

### 5.7 Payment (B)

**The emailed link is our page, not a Stripe Payment Link.**

| | Stripe Payment Link in the email | Our page, Checkout Session on click (picked) |
| --- | --- | --- |
| Lifetime | Long-lived, no expiry parameter found; must be switched off through the API on every revise, reject, expiry or bank transfer | Made when the client clicks, ends by itself after 60 minutes |
| Price | Fixed when the link is made | Read from the stored total under a lock, every time |
| Old email after a revision | Could still take money if the switch-off call failed | Shows "A newer version was sent"; nothing can be paid |
| Seeing and signing the quotation | Not possible | Same page |

**Payment only after acceptance (Q1).** This removes most races. As built, `ACCEPTED` is an end state: it cannot be revised, replaced, expired or rejected, and its total is frozen. A payment for an old version, or while staff revise, reject or expire it, therefore cannot start.

`payable` = `ACCEPTED` within the 90 days of 5.3, deal open and not archived, link active with `allowPayment`, gateway on, currency in `ONLINE_PAYMENT_MINIMUM`, total at or above the minimum, and no `PROCESSING` or `PAID` row in the current mode. One full payment of the stored total. For monthly, quarterly or yearly quotations that is the first period (the stored total is one period); the button says "Pay AED 2,100.00 for the first month".

**Start** (`OnlinePaymentsService.start(companyId, quotationId)`; the request carries nothing but the token):

1. Transaction: `subject.lock`, then this quotation's payment rows `FOR UPDATE`. Not payable: 409. An `OPEN` row is reused; otherwise insert one with the locked amount and currency, the gateway's mode and `expiresAt = now + 60 min`.
2. No transaction open. Row without a session: `gateway.createSession` with idempotency key = row id, `client_reference_id` = row id, metadata `{ onlinePaymentId }` only, `mode: payment`, one line with the server amount in minor units and the name "Quotation {number} v{version}", `expires_at` from the row, return URLs `${CLIENT_URL}/q/return?result=done` and `?result=cancelled`. No client name, email or token goes to Stripe from us.
3. Save `providerSessionId` where it is null. If another request saved a different one, expire ours and use theirs.
4. Reused row with a session: ask Stripe. Still open with more than 2 minutes left: return its URL. Complete or expired: settle it and go back to step 1 once. About to end: expire it, settle, step 1.
5. A row without a session older than 5 minutes (a crash between steps): `FAILED`, then step 1. Its URL was never given to anyone.
6. A Stripe error: the new row becomes `FAILED`, 502. The log has the error type and code and our row id only.

So at most one checkout that a client was sent to can be open per quotation, and a new one is made only after Stripe confirmed the old one is finished. **Two payers at once** land on the same Stripe page. The Stripe URL is never stored or logged.

**Settle** (`settlePayment(row, session, context)`, pure; used by the webhook and the timer, never by the browser):

| Stripe says | Result |
| --- | --- |
| Row unknown, or live/test mode differs from the row | Ignore, 200, log ids. `stripe trigger` test events end here |
| Complete and `payment_status` is not `unpaid` | `PAID` with `paidAt`, received amount, payment reference. `issue` = `DUPLICATE` if another row in this mode is `PAID`, else `AMOUNT_MISMATCH` if amount or currency differ, else `DEAL_CLOSED` if the deal is not open. Then `subject.paid` |
| Complete and `unpaid` | `PROCESSING` |
| `checkout.session.async_payment_failed` | `FAILED` |
| Expired | `EXPIRED` |
| Anything for a row already `PAID` | Nothing |

`EXPIRED` and `FAILED` may still become `PAID`: a late or out-of-order event about real money always wins, and `PAID` never goes back. An older `PROCESSING` event never moves a `FAILED` row back. The lookup is by `client_reference_id` (our row id), then `providerSessionId`. Because the row lock and this table make every step repeatable, duplicate events need no event table.

**Webhook**: `NestFactory.create(AppModule, { rawBody: true })` (present in the installed Nest 11.2.12) keeps the raw bytes beside the parsed body; body parsing of every other route is unchanged. `test/helpers/app.ts` passes the same option. Verify, map the event to a session, settle in one short transaction with the lock order of 5.8, answer 200. No email and no PDF in this path. Handled events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`; others answer 200.

**A missed webhook**: `OnlinePaymentReconcileService`, a plain `unref`'d timer (first run 60 s, then every 5 minutes, one run at a time, not in tests, not without keys, stopped in `onModuleDestroy`). It takes up to 50 rows by oldest `checkedAt`: `OPEN` older than 5 minutes, `PROCESSING` checked over an hour ago, in the current mode. It asks Stripe for each session and settles it. A `PROCESSING` row older than 14 days becomes `FAILED`. Running on two servers is safe because settle is repeatable.

**The return page only displays.** `/q/return` changes nothing. The status comes from `GET /public/quotation`, polled every 3 seconds for one minute.

**Turning payment off** (`allowPayment: false`), turning off the link or replacing it: after the commit, an open checkout is expired at Stripe and settled. If that call fails it ends by itself within 60 minutes. A `PROCESSING` or `PAID` payment stays as it is.

**Test and live mode.** The mode comes from the key prefix. Test payments show "Test" everywhere and never count as paid once live keys are set: every rule and query filters on the current mode. At boot, a live key outside production is refused.

**Minor units**: `Prisma.Decimal` times 10 to the currency's decimals; must be a whole number. `ONLINE_PAYMENT_MINIMUM = { AED: '2.00', USD: <read from Stripe's docs at build> }`; other currencies hide payment. Our own list only has currencies with 0 or 2 decimals, but Stripe's special cases are not checked, so none are enabled.

**Check at build in the installed SDK types and Stripe docs, not yet confirmed**: the Node signature function and its error class; every `payment_status` value; `price_data` on Checkout Sessions; idempotency keys; session `status`, `url`, retrieve and expire calls; that a session can be completed only once; whether Adaptive Pricing changes `amount_total` and `currency`; the API version pinned by the SDK; how the SDK loads in this CommonJS build; whether the restricted key's write permission also covers reading sessions; the USD minimum. `restrictions.completed_sessions.limit` and three- or zero-decimal currencies are not needed here. If a check fails, stop and report it; do not work around it. Record the answers in `library-docs.md`.

### 5.8 Locks, notifications, audit

**Lock order everywhere**: deal, quotation rows by version, link row, payment rows. The webhook first reads the row without a lock to find its quotation, then locks in this order.

**Notifications**: in the app only, to the deal owner and, if different, the person who sent the quotation. Each is loaded with `UsersService.recipientFor` and must be active, have `QUOTATIONS` view and the deal owner in scope. `NotificationsService.create` gets an optional `db` argument, so the row is written in the same transaction.

| Kind | Title | Dedupe key |
| --- | --- | --- |
| `QUOTATION_ACCEPTED` | "{number} v{version} was accepted online" | `quotation-accepted:{quotationId}` |
| `PAYMENT_RECEIVED` | "{number} v{version} was paid online", with "Test: " in front in test mode, or "Check a payment for {number}" with an issue | `online-payment:{onlinePaymentId}` |

Link: `/quotations/{id}`. The body has the deal title and amount, never the signer's details.

**Audit**, all on `AuditEntity.QUOTATION`, added to `AUDIT_FIELD_ALLOW_LIST`. The key filter drops any key containing `pass`, `hash`, `token`, `secret`, `link` or `url`, so none is used as a payload key.

| Action | Actor | `after` |
| --- | --- | --- |
| `quotation.accepted` (change) | user or null | `note`, `via` |
| `quotation.link_created`, `quotation.link_replaced`, `quotation.link_turned_off` | user | none |
| `quotation.signed_copy_added` | user | `kind`, `replaced` |
| `quotation.payment_switched` (B) | user | `allowPayment` |
| `quotation.payment_received` (B) | null | `amount`, `currency`, `receivedAmount`, `receivedCurrency`, `testMode`, `issue` |

### 5.9 The deal, and what 21 and 22 pick up

- **The deal stays in Awaiting Payment when money arrives (Q2).** As built a Won deal can never move again, and 21 starts onboarding from an accepted quotation on an open deal. Moving to Won now would skip the engagement and the first billing cycle.
- A manual move to Won is still refused. No code in this feature sets a WON stage.
- Moving a paid deal to Lost or archiving it stays allowed (after a refund, for example). The payment stays on the quotation.
- Undo of a conversion already refuses a deal with any quotation. Only drafts can be deleted, and payments exist only on accepted versions, so `undoFacts` needs no change.
- Bank transfer stays possible: staff turn off online payment, and record the money in 22.
- **For 22**: rows that are `PAID`, live and without an `issue` become a `Payment` (method `CARD`, through a unique nullable `Payment.onlinePaymentId`) on the first billing cycle, also for money that arrived before 22 existed, and that payment moves the deal to Won. Rows with an `issue` wait for a person. `OnlinePaymentsService.paidFor(tx, quotationId)` is added then, not now.

### 5.10 Public surface

- **Throttling**, per IP, in the existing global `ThrottlerModule`: `publicRead` 60 per minute, `publicAccept` 10 per 10 minutes, `publicCheckout` 10 per 10 minutes. `ThrottlerGuard` applies every named limit unless skipped, so new names would also hit the auth routes. Both guards therefore override `onModuleInit` and keep only their own names (`public*`, or everything else); routes use `@SkipThrottle` for the rest.
- **CSRF**: the public routes ignore cookies and need a custom header, which a foreign form cannot send and which CORS allows only from `CLIENT_URL`.
- **Page headers** from `next.config.ts` `headers()` for `/q` and `/q/:path*`: `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and CSP `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' <API origin>; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` (plus `'unsafe-eval'` in dev). The installed Next 16.5.1 guide says a nonce does not work with partial prerendering, which this app uses, so `script-src` needs `'unsafe-inline'`. The compensation: this page never uses `dangerouslySetInnerHTML`, and the document sits in a frame that cannot run scripts.
- **Document frame**: `<iframe sandbox="" srcDoc={html}>`. The empty sandbox blocks scripts, forms, navigation and access to our page; the document's own CSP meta tag applies as well.
- **Logs**: link id, quotation id, row id and reason codes. Never a token, URL, name, IP, Stripe body or key.

### 5.11 Invariants that apply (architecture.md)

- A deal reaches WON only through its first recorded payment; manual moves are rejected (5.9).
- Only one quotation version per deal can be `ACCEPTED`; sent and accepted versions are immutable.
- Totals are computed server-side with `Decimal`; the client never submits totals. The checkout request has no body fields.
- Every service method that touches owned records takes the current user and applies company and permission scope. Exception: public and webhook methods have no user. They are bound to the one quotation of a verified token or a verified Stripe event and never accept an id.
- Every stage change writes `DealStageHistory`; `DealStageHistory` and `AuditLog` are append-only. The user may now be null.
- Files stream only after permission and scope checks on the parent record, and stored content is written or removed only with a `FileCleanup` row to settle it.
- External calls are wrapped so one failure never crashes a whole request. Stripe and Chromium count as external and are never called inside a transaction.
- Modules talk through domain events or provider interfaces and never reach into each other's tables.
- Notification fan-out is idempotent through `(userId, dedupeKey)`.

No domain events are emitted. The quotation reminders already skip a version that is no longer `SENT`.

### 5.12 Constants, environment, dependency

`common/constants.ts`: `QUOTATION_LINK_DAYS_AFTER_ACCEPT = 90`, `SIGNER_NAME_MAX = 120`, `SIGNER_JOB_TITLE_MAX = 120`, `SIGNATURE_STROKES_MAX = 60`, `SIGNATURE_NUMBERS_MAX = 6000`, `SIGNATURE_WIDTH = 600`, `SIGNATURE_HEIGHT = 200`, `SIGNED_COPY_MAX_BYTES = 10 MB`, the `PUBLIC_*` limits, `ONLINE_PAYMENT_MINIMUM`, `ONLINE_PAYMENT_SESSION_MS`, `ONLINE_PAYMENT_RECONCILE_*`, `ONLINE_PAYMENT_PROCESSING_MAX_DAYS = 14`.

`common/config/env.ts`, problems name the variable and never its value:

| Variable | Rule |
| --- | --- |
| `LINK_SECRET` | 32+ characters; required in production |
| `STRIPE_SECRET_KEY` | Optional. Starts with `sk_` or `rk_`, then `test_` or `live_`. A live key needs `NODE_ENV=production` |
| `STRIPE_WEBHOOK_SECRET` | Optional; set together with the key |

Neither Stripe value set: `gateway` is `OFF`, payment is hidden, the webhook answers 404. Startup logs "online payment: off", "test" or "live".

**Dependency (B)**: `stripe` 23.4.0 (needs Node 20 or later; we run 24). It is **not yet on the approved list**: the orchestrator adds it to `code-standards.md` before `npm i`. Nothing new in `client`: no Stripe.js, because the client is redirected, and no signature library.

## 6. Frontend contract

Paths are `client/src/...`. No shadcn component to install. No raw colours, no `dark:`, no inline styles, `components/ui` untouched.

### 6.1 RTK Query

`store/api/quotationsApi.ts`:

| Endpoint | Invalidates |
| --- | --- |
| `sendQuotation`, `markQuotationSent` (body fields only) | as today |
| `createQuotationLink`, `turnOffQuotationLink`, `updateQuotationLink` (B) | the id, `DEAL-<dealId>`, `SEND-<id>` |
| `uploadSignedCopy({ id, dealId, file })`, with the `attachmentsApi` upload and progress pattern | the id, `DEAL-<dealId>` |
| `openSignedCopy(id)`: mutation with `fileResponseHandler`, returns an object URL | none |

`getQuotation` is called with `refetchOnFocus` for versions that are not drafts, so an online acceptance shows when staff come back to the tab.

`store/api/publicQuotationApi.ts` (injected into `baseApi`; every call sets `X-Quotation-Token`; `TAG_TYPES` gains `PublicQuotation`):

| Endpoint | Tags |
| --- | --- |
| `getPublicQuotation(token)` | provides `PublicQuotation` |
| `getPublicQuotationDocument(token)`, `keepUnusedDataFor: 0` | none |
| `acceptPublicQuotation({ token, body })` | invalidates `PublicQuotation`, also on 409 |
| `startPublicCheckout(token)` (B), mutation returning `{ url }` | invalidates `PublicQuotation` on error |
| `openPublicPdf`, `openPublicSignedPdf`, mutations with `fileResponseHandler` | none |

### 6.2 Public pages (`app/(public)/`, outside `(protected)`, no `PermissionGate`)

- `layout.tsx`: plain page, `main`, no app navigation. Metadata: title "Quotation" (no number or client name), `robots: { index: false, follow: false }`, `referrer: "no-referrer"`.
- `q/page.tsx` renders `PublicQuotationView` (client). Reading the token: fragment first, else `sessionStorage["quotation-token"]`; save it there, strip the fragment. Storage may be blocked: the page still works until it is left.
- `q/return/page.tsx` renders `PaymentReturn` (B). With a token in `sessionStorage`: `router.replace("/q?result=done")`. Without one (payment opened in another browser): "Thank you. If you paid, we will confirm it shortly. You can close this page or open the link in your email again." It never says "Paid".

`components/public-quotation/`:

- `PublicQuotationView`: seller name; quotation number as `h1`; "For {client}"; valid until; `PublicQuotationSummary` (lines, subtotal, VAT, total with the period words); then the next step: `AcceptQuotationForm`, `PayPanel` (B) or a finished message; then `QuotationDocumentFrame` and **Download PDF**. Mobile first, one column up to `max-w-4xl`.
- `QuotationDocumentFrame`: the sandboxed iframe (`title="Quotation document"`, `h-[75vh] w-full`). Below `md` it starts closed behind **View full quotation**, and the document loads only when opened. `publicScreenStyles` lets the A4 page fit a phone: full width, smaller side padding, cover details without the photo, package columns stacked, tables that scroll sideways.
- `AcceptQuotationForm`: Full name, Job title (optional), `SignaturePad`, the statement with a `Checkbox`, **Accept and sign**. When payment follows, a line says "You can pay online after signing."
- `SignaturePad`: a canvas with pointer events and `touch-none`, drawing the same strokes it sends in 600 x 200 units, **Clear**, a visible label, `aria-describedby` errors. It thins points so a normal signature stays under the limits. A drawing cannot be made with a keyboard, so a muted line gives the other way: "Can't draw here? Download the PDF, sign it and email it to {seller email}."
- `PayPanel` (B): **Pay AED 2,100.00** (with "for the first month" and so on), "You pay on Stripe's secure page. We never see your card details.", "Prefer a bank transfer? Contact {seller}". After the click: "Opening the payment page…" and `window.location.assign(url)` for an `https:` URL only. `PROCESSING`: "Your payment is being confirmed." `PAID`: "Paid on {date}". Test mode: an `Alert` "Test payment. No money is taken."
- After `?result=done`: "Checking your payment…" while polling, then Paid; after a minute "This can take a few minutes. You can close this page." `?result=cancelled`: "Nothing was paid. You can try again."
- States: loading skeleton; invalid link; `EXPIRED`, `REPLACED` and `CLOSED` with the seller's email and phone; 429 with the waiting time; error with Retry. After acceptance: "Accepted on {date} by {name}" and **Download signed copy** when `canDownloadSigned`.

### 6.3 Staff screens

- `SendQuotationDialog`: under Message, a `Switch` **Include the online link** (on; hidden without `canLink`) with the hint "The email gets a button to view and accept the quotation". B: a `Switch` **Let the client pay online** (on), shown only when the link is included and online payment is not `OFF`; a `Badge` "Test mode" when it is `TEST`.
- `QuotationOnlineSection` (new), a section in the `QuotationDetailView` surface between the header and the lines, for `SENT` and `ACCEPTED`:
  - **Copy link** (outline button, toast "Link copied"); a menu with **Make a new link** and **Turn off link**, each confirmed in a dialog ("The old link stops working"); "First opened {time}" or "Not opened yet". No active link: **Create link**.
  - Signature: "Signed online by {name}, {job title}, {date}" and "IP address {ip}", or the uploaded file with who and when; **Download signed copy**; **Add signed copy** or **Replace** when `actions.addSignedCopy`.
  - B: `Switch` **Client can pay online**; `OnlinePaymentList`: one row per attempt with status text and icon, amount, date, `Badge` "Test", the payment reference with a copy button, and an `Alert` for an issue ("Two payments arrived for this quotation. Check them in Stripe."). Muted line: "Refunds are made in the Stripe dashboard and don't show here." Attempts that ended without payment sit behind "Show earlier attempts".
- `DecideQuotationDialog`: Accept gains an optional **Signed copy** file field (PDF, JPG or PNG up to 10 MB) with progress. If only the upload fails: "The quotation is accepted, but the file was not saved", with Retry.
- `QuotationReadOnly` Status list: "Accepted: Online by the client, {date}" when `decidedVia` is `ONLINE`; it must no longer assume a decision has a user. `DealStageHistory`: "Moved by the client, online" when `by` is null.
- B: a "Paid" or "Payment processing" `Badge` with an icon beside the status in `QuotationTable`, `DealQuotationsTab` and the page header; "Test" is added in test mode.
- `useQuotationActions` gains `copyLink`, `replaceLink`, `turnOffLink`, `downloadSigned`; no second action set.
- Buttons follow the server `actions`. The page's existing `PermissionGate module="QUOTATIONS" action="view"` is unchanged.

## 7. Tests

Lean testing (developer decision): pure unit specs, one rolled-back run by the orchestrator, then the developer's manual test.

**Unit specs, Part A**

- `link-token.spec.ts`: round trip; a changed id, a changed signature, another secret, too long or empty: null.
- `public-state.spec.ts`: every row of 5.3, including `SENT` past its date before the job ran, and day 90 and 91.
- `signature-strokes.spec.ts`: limits, odd lengths, decimals, strings, `NaN`, out of the box, too small; the path has digits, spaces, `M` and `L` only.
- `signed-block.spec.ts`: hostile name and job title are escaped; no script, link or URL; blank lines hidden; works with the Acceptance section off.
- `env.spec.ts`, `audit.spec.ts` (new actions pass the format and lose no key to the filter), `quotation.dto.spec.ts`.
- `quotation-decision.spec.ts`: staff and online acceptance write the right columns; `moveToAwaitingPayment` gets null for online.
- The two throttler guards keep only their own limits.

**Unit specs, Part B**

- `settle-payment.spec.ts`: every row of the settle table; late `PAID` after `EXPIRED` and `FAILED`; nothing after `PAID`; each issue; mode mismatch; unknown row.
- `minor-units.spec.ts`: 2.00, 0.01, 12500.50, a large total; other currencies refused.
- `online-payments.service.spec.ts` with a fake gateway: amount from the lock, reuse of an open session, stale rows, a Stripe failure, two starts at once.
- `stripe-webhook.controller.spec.ts`: raw bytes reach the gateway; bad signature 400; no keys 404; failure 500.

**Rolled back on the dev DB (orchestrator)**: every CHECK, partial unique index and trigger, including the NULL cases of `decidedVia`; an online acceptance end to end; the second acceptance refused; one active link; a deleted draft takes its link; a second running payment refused; a second `PAID` row accepted; the clean-up check keeps both kinds of signed copy.

**Guards and scope** (contract for the combined test pass): link routes with `send`: Super Admin, Admin company, Manager team, Sales own; Service staff 403; out of scope 404. Signed copy: `edit` to add, `view` to download. `online.link.url` is null without `send`. A token opens only its own version.

**Manual, Part A**: send to yourself; open the link in a private window and on a phone (390 px); sign; check the bell, Accepted, Awaiting Payment, "Moved by the client, online"; download both PDFs and see that the sent one is unchanged; replace the link (the old one fails); revise and send v2 (the v1 link says replaced); accept another one by hand with a scanned file; look at an expired one.

**Manual, Part B**: no keys (no payment anywhere); test keys; pay with a Stripe test card; cancel and pay again; two windows at once give one payment; stop the webhook listener, pay, and see Paid within about 10 minutes; turn off online payment while the checkout is open; the deal stays in Awaiting Payment and a manual move to Won is still refused.

### Local webhook test

1. Install the Stripe CLI and run `stripe login` (test mode).
2. `stripe listen --forward-to localhost:4000/webhooks/stripe`. It prints a signing secret.
3. The developer puts the test key and that secret into the server's environment file and restarts. Agents never open that file.
4. Pay from the page with a test card. `stripe trigger checkout.session.completed` only proves the route answers: its session is not ours, so it is ignored.

Check the CLI commands against its own help at build.

### What the developer sets up in Stripe

1. An activated Stripe account that can charge AED, with the bank account and business details filled in. Testing needs only test keys.
2. Payment methods in the dashboard: cards and wallets. Leave out methods that confirm days later.
3. Branding (name, logo) and, if wanted, receipt emails from Stripe. Adaptive Pricing off until the build check is done.
4. For live: a restricted key with write access to Checkout Sessions (`checkout_session_write`); `payment_links_write` is not needed.
5. A live webhook endpoint `https://<API address>/webhooks/stripe` with the three events of 5.7, and its signing secret.
6. Go-live: `LINK_SECRET` set, `TRUST_PROXY_HOPS` correct (otherwise all clients share one rate limit and signatures store the wrong IP), HTTPS on both addresses, and the firm's lawyer happy with the acceptance sentence.

## 8. Work split

**Part A**

1. `db-schema`: migration A, client, dev seed change.
2. In parallel, against sections 3 to 6:
   - `backend-api`: env and constants; pure files with specs; `lockSeriesById` and `acceptWithin`; `actorId: null` through deals and stage history; links service and send changes; public service, controller, throttling; signed copies; notifications and audit.
   - `frontend-ui`: types; `publicQuotationApi`; `/q` and its components; `next.config.ts` headers; send dialog, online section, accept dialog, status and stage history texts.
3. Checks, rolled-back run, one `invariant-reviewer` pass (tokens, public answers, escaping, freeze, clean-up registry, null actors), manual test, commit. **Stop for the developer.**

**Part B**

1. Orchestrator: `stripe` on the approved list. `db-schema`: migration B.
2. In parallel:
   - `backend-api`: install and answer the build checks of 5.7 **first**; gateway, service, settle, webhook with `rawBody`, timer; payment fields on staff and public answers; the send switch; `PATCH` link.
   - `frontend-ui`: `PayPanel`, `PaymentReturn`, polling, switches, `OnlinePaymentList`, badges. Works against the types without Stripe keys.
3. Checks, rolled-back run, one reviewer pass (money, lock order, no Stripe call in a transaction, nothing sensitive logged, no WON), manual test with the Stripe CLI, commit.

`test-writer` is not run separately; specs come with the code. `docs-keeper` updates `build-plan.md`, `progress-tracker.md` and `ui-registry.md` after each part; the orchestrator updates the other context docs and `CLAUDE.md` for the conflicts below.

## 9. Open questions

### Questions for the developer (all answered 2026-12-21, see the top)

1. **Should the client sign before they can pay?** Recommended: yes. The email button opens the quotation, the client signs, then Pay now appears on the same page. Every payment then belongs to an agreed price, and nobody can pay an old version.
2. **When the online payment arrives, should the deal become Won right away?** Recommended: no, not yet. It stays in Awaiting Payment and shows Paid. Won comes with the billing features (21 and 22), which will also pick up payments already received. A Won deal cannot be moved back today, and it would skip onboarding.
3. **Build it in two steps?** Recommended: yes. First the link, page and signature; you test it; then Stripe. Stripe needs the page to exist.
4. **For monthly, quarterly and yearly quotations, what does the client pay online?** Recommended: the first period only, with no automatic renewal. **Answered: later periods are paid through proforma invoices with their own link (after 19b).**
5. **When a quotation shows several packages, how does the client choose?** Recommended: they contact you, and you revise the quotation with the chosen package. Today the total comes from the quotation's lines, not from the package table. Choosing online would be a separate feature.
6. **Full payment only, or also a deposit?** Recommended: full amount only for now.
7. **Which currencies can be paid online?** Recommended: AED and USD. Quotations in other currencies can still be signed, without a Pay button.

### Picked here, not blocking

- The link opens our page; Stripe is opened from there (5.7). The link is in the email and behind Copy link, not in the PDF.
- One link per version, for anyone who has it. It works until the quotation ends, and for 90 days after acceptance.
- The signature is stored as drawn lines, not an image: nothing to scan or decode, and it prints sharply.
- The client cannot decline online; they reply to the email.
- The deal owner and the sender are told in the app, not by email.
- The signed PDF is made the first time someone downloads it.
- Refunds are made in Stripe and do not show in the app.
- Card fees are paid by the firm; nothing is added to the total.
- A test payment stays visible with a "Test" label but does not count once live keys are in use.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| `build-plan.md` 19b and `CLAUDE.md`: manual payment link after acceptance | Stripe, link sent with the quotation (developer, 2026-12-21) |
| project-overview: online payment gateway out of scope; payments are manual | Gateway in scope for quotations. Matching to billing cycles stays in 22 |
| project-overview: e-signature out of scope | In scope since 2026-12-19; the document was not updated |
| architecture: accepting emits `quotation.accepted` and a listener moves the deal; accept is a staff action | `acceptWithin` in the same transaction, for staff and for the client |
| architecture: first payment gives Won, engagement and account active | True from 22; an online payment before that does not change the deal (Q2) |
| architecture and schema: stage changes and decisions have a user | The user can be null when the client acts; `decidedVia` says who |
| plan 19a 5.13 and scope: 19b fills the `pay-now` slot | It stays empty: links can be replaced, the stored document cannot |
| architecture: every POST has a DTO, every service method takes the current user | Exceptions for the webhook and the public routes (4.3, 5.11) |
| architecture repo tree, stack table and storage table | Add `online-payments/`, Stripe, `documents/…/signed/` |
| `code-standards.md`: `stripe` not approved; environment table lacks the new variables and still lacks the Chromium ones from 19a; tag list lacks `PublicQuotation` | Add them |
| `library-docs.md` has no Stripe section | Add it from the build checks of 5.7 |
| `progress-tracker.md`: the font files and `OFL.txt` are missing | All three are in `server/assets/fonts/`; close the item |
| `build-plan.md`: 19a is still `[~]`, with its DB tests and manual test open | 19b builds on 19a's stored HTML. Finish the 19a test first, or accept the risk |

Proposed rows for the `CLAUDE.md` table (this agent does not edit it):

| Docs say | Use |
| --- | --- |
| Manual payment link after acceptance; online payment gateway out of scope | Plan 19b: Stripe hosted Checkout from our quotation page, link sent with the quotation (developer decision, 2026-12-21) |
| `DealStageHistory.changedById` and a quotation's decider are always a user | Plan 19b: null when the client accepts online; `Quotation.decidedVia` is `STAFF` or `ONLINE` |
