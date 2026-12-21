# 20 Proforma Invoices

Written 2026-12-21. Part A is built and verified in the working tree (not committed yet). Part B was rewritten on 2026-12-21 after D4, against that code. Where the docs lag, the code is right.

Developer decisions this plan follows:

- **D1 (2026-12-21).** Recurring work is paid one period at a time. Each later month (quarter, year) has its own proforma with its own Stripe link. No Stripe subscriptions.
- **D2 (2026-12-21).** The deal stays in Awaiting Payment when money arrives. Won, engagements, billing cycles and payment records come with 21 and 22.
- **D3.** A first payment is never charged twice, whatever it was paid through.
- **D4 (2026-12-21).** Overrides the payment part of plan 19b and the earlier Part B:
  1. The payment link goes with the **proforma**, not the quotation. The quotation's online link is for reading, accepting and signing only.
  2. When the client accepts and signs **online**, the system creates the first-payment proforma from the accepted quotation and emails it to the client by itself: the PDF with the bank details, and an online link to view it and pay by Stripe.
  3. The quotation's "accepted" page shows a **Pay now** button that opens that proforma's page.
  4. When staff record the acceptance (phone, email, paper, uploaded signed copy), nothing is automatic: staff press Create proforma, then Send.
  5. Later proformas work the same: bank details plus payment link. Card payments become Paid by themselves; an Admin marks bank transfers by hand.
  6. Payments already made through a quotation stay valid and visible.

**Developer answers (2026-12-21)**: Q1 to Q4 as recommended (section 9).

The feature is built as two parts, each with its own migration, manual test and commit:

- **Part A (built)**: the document. Create, edit, number, PDF, send, cancel, mark as paid by hand, settings, bank details.
- **Part B**: the online link and Stripe payment on proformas, the automatic first proforma, and the end of payment on quotations.

## 1. Goal

A client opens the link in the quotation email, signs, and the page says the quotation is accepted. A few seconds later the same page shows **Pay now**, and the client has an email with proforma `PI-2026-0001`: a PDF with the bank details and a **View and pay** button. Both open a page without a login where the client pays on Stripe or copies the bank details. Nobody on the staff had to do anything; if something is missing (email not set up, no contact, no way to pay) the deal owner and the sender get a bell message that says what to do. When staff record the acceptance themselves, or bill a later month, they press **Create proforma** and **Send**, and the client gets the same email and page. Staff see every proforma in one list as Draft, Due, Overdue, Payment processing, Paid or Cancelled; card payments turn Paid by themselves, and an Admin marks a bank transfer as paid.

## 2. Scope

**In, Part A (built)**: `ProformaInvoice`, `ProformaItem`, `ProformaImage`; own number sequence; `/proformas` list and detail; a Proformas tab on the deal; Create proforma on an accepted quotation; draft editing; send, send again, mark as sent, cancel, delete draft; mark as paid by hand and take it back; Settings > Proformas; bank details in Settings > Company; the document heading, "bill to" and payment blocks in the shared renderer.

**In, Part B**

- `ProformaLink`, the public API and the `/p` page; proforma as a payment subject; notices when a payment arrives.
- The automatic first proforma after an online acceptance (`AutoProforma`), with retries and a bell message when it needs a person.
- The next step on the client's accepted quotation page.
- Removing payment from quotations: the switch, the checkout route and the button go; payments already made, and checkouts already open, keep working.

**Out**

- `Engagement`, `BillingCycle`, `Payment`, tax invoice, moving a deal to Won: 21 and 22 (5.17).
- Making or sending later periods' proformas on a schedule: 22 (Q3).
- An automatic proforma after staff record an acceptance (D4.4), or for quotations accepted before this feature.
- Deposits, part payments and splitting one amount over several proformas (Q4).
- Reminders for due and overdue proformas: 23. Overdue here is a badge and a filter.
- Refunds, credit notes, a receipt document. Refunds stay in the Stripe dashboard.
- Versions of a proforma. A wrong sent one is cancelled and a new one is made.
- A template editor for proformas. The look comes from the quotation's template (5.6).
- A setting to switch the automatic proforma off. A signature on a proforma. Export.

## 3. Prisma changes

Hand-written SQL, applied with `prisma migrate deploy`. The schema gets the matching models and the back-relations on `Company`, `User`, `Deal`, `Quotation`, `Service`, `ServicePackage` and `BrandImage`. No new permission: the `PROFORMAS` module and its matrix are already seeded.

### 3.1 Migration A1 (built): `20261222090000_add_proforma_enums`

New values of existing enums cannot be used in the transaction that adds them, so they get their own migration.

```sql
ALTER TYPE "DocumentType" ADD VALUE 'PROFORMA';
ALTER TYPE "AuditEntity" ADD VALUE 'PROFORMA';
```

### 3.2 Migration A2 (built): `20261222090100_add_proforma_invoices`

```sql
CREATE TYPE "ProformaStatus" AS ENUM ('DRAFT', 'SENT', 'CANCELLED');
CREATE TYPE "ProformaPurpose" AS ENUM ('FIRST_PAYMENT', 'LATER_PERIOD');
-- The list of db-schema `Payment.method`. Feature 22 reuses the type.
CREATE TYPE "PaymentMethod" AS ENUM ('BANK_TRANSFER', 'CARD', 'CASH', 'CHEQUE', 'OTHER');

CREATE TABLE "ProformaInvoice" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "quotationId" UUID,
    "number" TEXT NOT NULL,
    "status" "ProformaStatus" NOT NULL DEFAULT 'DRAFT',
    "purpose" "ProformaPurpose" NOT NULL,
    "periodStart" DATE,
    "periodEnd" DATE,
    "currency" CHAR(3) NOT NULL,
    "billingInterval" "BillingInterval" NOT NULL,
    "dueOn" DATE NOT NULL,
    "attentionName" TEXT,
    "note" TEXT,
    "content" JSONB,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discountTotal" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "pdfStorageKey" TEXT,
    "htmlStorageKey" TEXT,
    "createdById" UUID NOT NULL,
    "sendStartedAt" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "sentById" UUID,
    "sentByEmail" BOOLEAN,
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledById" UUID,
    "paidOn" DATE,
    "paidMethod" "PaymentMethod",
    "paidReference" TEXT,
    "paidMarkedById" UUID,
    "paidMarkedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ProformaInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProformaItem" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "proformaId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "serviceId" UUID,
    "packageId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "includes" JSONB,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unitPrice" DECIMAL(14,2) NOT NULL,
    "vatMode" "VatMode" NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    CONSTRAINT "ProformaItem_pkey" PRIMARY KEY ("id")
);

-- The brand images a sent document points at, so they cannot be deleted. Same shape as QuotationImage.
CREATE TABLE "ProformaImage" (
    "companyId" UUID NOT NULL,
    "proformaId" UUID NOT NULL,
    "slot" "BrandImageKind" NOT NULL,
    "brandImageId" UUID NOT NULL,
    CONSTRAINT "ProformaImage_pkey" PRIMARY KEY ("proformaId", "slot")
);

CREATE UNIQUE INDEX "ProformaInvoice_companyId_number_key" ON "ProformaInvoice"("companyId", "number");
CREATE UNIQUE INDEX "ProformaInvoice_pdfStorageKey_key" ON "ProformaInvoice"("pdfStorageKey");
CREATE UNIQUE INDEX "ProformaInvoice_htmlStorageKey_key" ON "ProformaInvoice"("htmlStorageKey");
CREATE INDEX "ProformaInvoice_dealId_createdAt_idx" ON "ProformaInvoice"("dealId", "createdAt");
CREATE INDEX "ProformaInvoice_companyId_status_dueOn_idx" ON "ProformaInvoice"("companyId", "status", "dueOn");
CREATE INDEX "ProformaInvoice_companyId_createdAt_idx" ON "ProformaInvoice"("companyId", "createdAt");
CREATE INDEX "ProformaInvoice_quotationId_idx" ON "ProformaInvoice"("quotationId");
CREATE UNIQUE INDEX "ProformaItem_proformaId_position_key" ON "ProformaItem"("proformaId", "position");
CREATE INDEX "ProformaItem_serviceId_idx" ON "ProformaItem"("serviceId");
CREATE INDEX "ProformaItem_packageId_idx" ON "ProformaItem"("packageId");
CREATE INDEX "ProformaImage_brandImageId_idx" ON "ProformaImage"("brandImageId");

-- One live proforma for the first payment of a deal, and one per later period. Cancelled ones do not count.
CREATE UNIQUE INDEX "ProformaInvoice_one_first" ON "ProformaInvoice"("dealId")
  WHERE "purpose" = 'FIRST_PAYMENT' AND "status" IN ('DRAFT', 'SENT');
CREATE UNIQUE INDEX "ProformaInvoice_one_per_period" ON "ProformaInvoice"("dealId", "periodStart")
  WHERE "purpose" = 'LATER_PERIOD' AND "status" IN ('DRAFT', 'SENT');

ALTER TABLE "ProformaInvoice"
  ADD CONSTRAINT "ProformaInvoice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaInvoice_paidMarkedById_fkey" FOREIGN KEY ("paidMarkedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProformaItem"
  ADD CONSTRAINT "ProformaItem_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaItem_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProformaImage"
  ADD CONSTRAINT "ProformaImage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaImage_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaImage_brandImageId_fkey" FOREIGN KEY ("brandImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Every nullable column is tested with IS [NOT] NULL first, so no CHECK can evaluate to NULL and pass.
ALTER TABLE "ProformaInvoice"
  ADD CONSTRAINT "ProformaInvoice_number" CHECK ("number" ~ '^[A-Z0-9][A-Z0-9/.-]{0,39}$'),
  ADD CONSTRAINT "ProformaInvoice_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "ProformaInvoice_vat_rate" CHECK ("vatRate" >= 0 AND "vatRate" <= 100),
  ADD CONSTRAINT "ProformaInvoice_totals" CHECK (
    "subtotal" >= 0 AND "discountTotal" >= 0 AND "vatAmount" >= 0
    AND "total" = "subtotal" + "vatAmount"),
  ADD CONSTRAINT "ProformaInvoice_period" CHECK (
    ("purpose" = 'FIRST_PAYMENT' AND "periodStart" IS NULL AND "periodEnd" IS NULL)
    OR ("purpose" = 'LATER_PERIOD' AND "billingInterval" <> 'ONE_TIME'
        AND "periodStart" IS NOT NULL AND "periodEnd" IS NOT NULL
        AND "periodEnd" > "periodStart")),
  ADD CONSTRAINT "ProformaInvoice_texts" CHECK (
    ("attentionName" IS NULL OR char_length("attentionName") BETWEEN 1 AND 120)
    AND ("note" IS NULL OR char_length("note") BETWEEN 1 AND 1000)
    AND ("paidReference" IS NULL OR char_length("paidReference") BETWEEN 1 AND 120)),
  ADD CONSTRAINT "ProformaInvoice_content" CHECK (
    "content" IS NULL
    OR (jsonb_typeof("content") = 'object' AND octet_length("content"::text) <= 20000)),
  ADD CONSTRAINT "ProformaInvoice_status_fields" CHECK (
    ("status" = 'DRAFT' AND "sentAt" IS NULL AND "sentById" IS NULL AND "sentByEmail" IS NULL
      AND "pdfStorageKey" IS NULL AND "htmlStorageKey" IS NULL
      AND "cancelledAt" IS NULL AND "cancelledById" IS NULL)
    OR ("status" IN ('SENT', 'CANCELLED') AND "sentAt" IS NOT NULL AND "sentById" IS NOT NULL
      AND "sentByEmail" IS NOT NULL AND "pdfStorageKey" IS NOT NULL AND "htmlStorageKey" IS NOT NULL
      AND "content" IS NOT NULL
      AND (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL))
      AND (("status" = 'CANCELLED') = ("cancelledById" IS NOT NULL)))),
  ADD CONSTRAINT "ProformaInvoice_paid" CHECK (
    ("paidOn" IS NULL AND "paidMethod" IS NULL AND "paidReference" IS NULL
      AND "paidMarkedById" IS NULL AND "paidMarkedAt" IS NULL)
    OR ("status" = 'SENT' AND "paidOn" IS NOT NULL AND "paidMethod" IS NOT NULL
      AND "paidMarkedById" IS NOT NULL AND "paidMarkedAt" IS NOT NULL));

ALTER TABLE "ProformaItem"
  ADD CONSTRAINT "ProformaItem_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "ProformaItem_catalog" CHECK (num_nonnulls("serviceId", "packageId") <= 1),
  ADD CONSTRAINT "ProformaItem_texts" CHECK (
    char_length("name") BETWEEN 1 AND 200
    AND ("description" IS NULL OR char_length("description") <= 1000)),
  ADD CONSTRAINT "ProformaItem_includes" CHECK (
    "includes" IS NULL OR ("packageId" IS NOT NULL AND jsonb_typeof("includes") = 'array')),
  ADD CONSTRAINT "ProformaItem_amounts" CHECK (
    "quantity" > 0 AND "unitPrice" >= 0 AND "discount" >= 0
    AND "vatRate" >= 0 AND "vatRate" <= 100
    AND "netAmount" >= 0 AND "vatAmount" >= 0
    AND "totalAmount" = "netAmount" + "vatAmount");

-- Once sent, only these may change: SENT to CANCELLED with its two fields, the paid fields while
-- SENT, the send lease and updatedAt.
CREATE FUNCTION "proforma_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'proforma % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  -- Fixed from the start: what it is for and whose it is.
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."companyId" IS DISTINCT FROM OLD."companyId"
     OR NEW."dealId" IS DISTINCT FROM OLD."dealId" OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
     OR NEW."number" IS DISTINCT FROM OLD."number" OR NEW."purpose" IS DISTINCT FROM OLD."purpose"
     OR NEW."createdById" IS DISTINCT FROM OLD."createdById" THEN
    RAISE EXCEPTION 'proforma % identity is fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'DRAFT' THEN
    IF NEW."status" = 'CANCELLED' THEN
      RAISE EXCEPTION 'proforma % was never sent', OLD."id" USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."periodStart" IS DISTINCT FROM OLD."periodStart" OR NEW."periodEnd" IS DISTINCT FROM OLD."periodEnd"
     OR NEW."currency" IS DISTINCT FROM OLD."currency" OR NEW."billingInterval" IS DISTINCT FROM OLD."billingInterval"
     OR NEW."dueOn" IS DISTINCT FROM OLD."dueOn" OR NEW."attentionName" IS DISTINCT FROM OLD."attentionName"
     OR NEW."note" IS DISTINCT FROM OLD."note" OR NEW."content" IS DISTINCT FROM OLD."content"
     OR NEW."vatRate" IS DISTINCT FROM OLD."vatRate" OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal"
     OR NEW."discountTotal" IS DISTINCT FROM OLD."discountTotal" OR NEW."vatAmount" IS DISTINCT FROM OLD."vatAmount"
     OR NEW."total" IS DISTINCT FROM OLD."total" OR NEW."pdfStorageKey" IS DISTINCT FROM OLD."pdfStorageKey"
     OR NEW."htmlStorageKey" IS DISTINCT FROM OLD."htmlStorageKey" OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt"
     OR NEW."sentById" IS DISTINCT FROM OLD."sentById" OR NEW."sentByEmail" IS DISTINCT FROM OLD."sentByEmail"
     OR NEW."status" = 'DRAFT' THEN
    RAISE EXCEPTION 'proforma % is sent and fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'CANCELLED' AND (
       NEW."status" IS DISTINCT FROM OLD."status"
    OR NEW."cancelledAt" IS DISTINCT FROM OLD."cancelledAt"
    OR NEW."cancelledById" IS DISTINCT FROM OLD."cancelledById") THEN
    RAISE EXCEPTION 'proforma % is cancelled and fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ProformaInvoice_frozen" BEFORE UPDATE OR DELETE ON "ProformaInvoice"
  FOR EACH ROW EXECUTE FUNCTION "proforma_frozen"();

-- Lines and images: only while the parent is a draft. A NULL status means the parent is being deleted.
CREATE FUNCTION "proforma_child_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s "ProformaStatus";
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status" INTO s FROM "ProformaInvoice" WHERE "id" = OLD."proformaId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'proforma lines and images are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    s := NULL;
    SELECT "status" INTO s FROM "ProformaInvoice" WHERE "id" = NEW."proformaId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'proforma lines and images are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ProformaItem_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "ProformaItem"
  FOR EACH ROW EXECUTE FUNCTION "proforma_child_frozen"();
CREATE TRIGGER "ProformaImage_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "ProformaImage"
  FOR EACH ROW EXECUTE FUNCTION "proforma_child_frozen"();
```

Notes for `db-schema`:

- The send writes the images in its first step, while the row is still `DRAFT`, so the child trigger lets it through.
- Overlapping later periods with different start dates are refused in the service under the deal lock (5.2). An exclusion constraint would need the `btree_gist` extension; not worth it here.

### 3.3 Migration B1: `20261222150000_add_proforma_links_and_payments`

Additive or loosening only, so a server on the older code keeps working while it is applied. No existing payment, link or quotation status changes, and no `AutoProforma` row is made for quotations accepted earlier.

```sql
-- Not used in this migration (PostgreSQL forbids that in the same transaction).
ALTER TYPE "NotificationKind" ADD VALUE 'PROFORMA_ATTENTION';

-- 1. A proforma may be made and sent by the system: no user acted.
ALTER TABLE "ProformaInvoice" ALTER COLUMN "createdById" DROP NOT NULL;
ALTER TABLE "ProformaInvoice"
  DROP CONSTRAINT "ProformaInvoice_status_fields",
  ADD CONSTRAINT "ProformaInvoice_status_fields" CHECK (
    ("status" = 'DRAFT' AND "sentAt" IS NULL AND "sentById" IS NULL AND "sentByEmail" IS NULL
      AND "pdfStorageKey" IS NULL AND "htmlStorageKey" IS NULL
      AND "cancelledAt" IS NULL AND "cancelledById" IS NULL)
    OR ("status" IN ('SENT', 'CANCELLED') AND "sentAt" IS NOT NULL
      AND "sentByEmail" IS NOT NULL AND "pdfStorageKey" IS NOT NULL AND "htmlStorageKey" IS NOT NULL
      AND "content" IS NOT NULL
      -- Without a sender it was made by the system, whose email is recorded on "AutoProforma".
      AND ("sentById" IS NOT NULL OR ("createdById" IS NULL AND "sentByEmail" IS FALSE))
      AND (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL))
      AND (("status" = 'CANCELLED') = ("cancelledById" IS NOT NULL))));

-- 2. Who a quotation was emailed to. Until now only the audit log knew.
ALTER TABLE "Quotation" ADD COLUMN "sentToContactIds" UUID[] DEFAULT ARRAY[]::UUID[];
-- quotation_frozen lists the columns it protects and does not list this one. Raw SQL leaves
-- "updatedAt" alone, so the reminder change feed sees nothing.
UPDATE "Quotation" q SET "sentToContactIds" = s."ids"
FROM (
  SELECT a."companyId", a."entityId", (array_agg(DISTINCT c."id"::uuid))[1:10] AS "ids"
  FROM "AuditLog" a
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(a."after" -> 'contactIds') = 'array'
         THEN a."after" -> 'contactIds' ELSE '[]'::jsonb END) AS c("id")
  WHERE a."entity" = 'QUOTATION' AND a."action" = 'quotation.sent'
  GROUP BY a."companyId", a."entityId"
) s
WHERE q."id" = s."entityId" AND q."companyId" = s."companyId";
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_sent_to" CHECK (
  "sentToContactIds" IS NOT NULL AND cardinality("sentToContactIds") <= 10
  AND array_position("sentToContactIds", NULL) IS NULL);

-- 3. The online link of a proforma. The token is made from the id and never stored.
CREATE TABLE "ProformaLink" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "proformaId" UUID NOT NULL,
    "allowPayment" BOOLEAN NOT NULL DEFAULT true,
    -- Null: made by the system.
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstOpenedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,
    CONSTRAINT "ProformaLink_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProformaLink_proformaId_idx" ON "ProformaLink"("proformaId");
CREATE INDEX "ProformaLink_companyId_idx" ON "ProformaLink"("companyId");
CREATE INDEX "ProformaLink_createdById_idx" ON "ProformaLink"("createdById");
CREATE INDEX "ProformaLink_revokedById_idx" ON "ProformaLink"("revokedById");
CREATE UNIQUE INDEX "ProformaLink_one_active" ON "ProformaLink"("proformaId") WHERE "revokedAt" IS NULL;
ALTER TABLE "ProformaLink"
  ADD CONSTRAINT "ProformaLink_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  -- Cascade only ever matters for a draft whose first send failed.
  ADD CONSTRAINT "ProformaLink_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_revoked" CHECK (("revokedAt" IS NULL) = ("revokedById" IS NULL));

-- 4. The work an online acceptance leaves behind: make, issue and email the first proforma.
CREATE TYPE "AutoProformaStatus" AS ENUM ('PENDING', 'DONE', 'NEEDS_ATTENTION');
CREATE TYPE "AutoProformaReason" AS ENUM (
  'STAFF', 'ALREADY_PAID', 'ALREADY_SENT', 'ZERO_TOTAL', 'DEAL_CLOSED', 'PAID_BEFORE_EMAIL',
  'ALREADY_DRAFT', 'NO_WAY_TO_PAY', 'NUMBERING', 'MAKE_FAILED',
  'NO_RECIPIENT', 'MAIL_OFF', 'MAIL_FAILED', 'MAIL_UNKNOWN');
CREATE TABLE "AutoProforma" (
    "quotationId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "status" "AutoProformaStatus" NOT NULL DEFAULT 'PENDING',
    "reason" "AutoProformaReason",
    -- The proforma this row made. Null before that, or after staff deleted the draft.
    "proformaId" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMPTZ(3) NOT NULL,
    "leaseId" UUID,
    "leasedUntil" TIMESTAMPTZ(3),
    -- Committed just before the mail server is spoken to. Set without "emailedAt": the outcome is not known.
    "emailStartedAt" TIMESTAMPTZ(3),
    "emailedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AutoProforma_pkey" PRIMARY KEY ("quotationId")
);
CREATE UNIQUE INDEX "AutoProforma_proformaId_key" ON "AutoProforma"("proformaId");
CREATE INDEX "AutoProforma_dealId_idx" ON "AutoProforma"("dealId");
CREATE INDEX "AutoProforma_companyId_idx" ON "AutoProforma"("companyId");
CREATE INDEX "AutoProforma_status_runAfter_idx" ON "AutoProforma"("status", "runAfter");
ALTER TABLE "AutoProforma"
  ADD CONSTRAINT "AutoProforma_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_outcome" CHECK (
    ("status" = 'PENDING' AND "reason" IS NULL)
    OR ("status" = 'DONE' AND "reason" IS NULL AND "emailedAt" IS NOT NULL)
    OR ("status" = 'DONE' AND "reason" IS NOT NULL AND "reason" IN
        ('STAFF', 'ALREADY_PAID', 'ALREADY_SENT', 'ZERO_TOTAL', 'DEAL_CLOSED', 'PAID_BEFORE_EMAIL'))
    OR ("status" = 'NEEDS_ATTENTION' AND "reason" IS NOT NULL AND "reason" IN
        ('ALREADY_DRAFT', 'NO_WAY_TO_PAY', 'NUMBERING', 'MAKE_FAILED', 'NO_RECIPIENT',
         'MAIL_OFF', 'MAIL_FAILED', 'MAIL_UNKNOWN'))),
  ADD CONSTRAINT "AutoProforma_lease" CHECK (
    (("leaseId" IS NULL) = ("leasedUntil" IS NULL))
    AND ("status" = 'PENDING' OR "leaseId" IS NULL)),
  ADD CONSTRAINT "AutoProforma_email" CHECK ("emailedAt" IS NULL OR "emailStartedAt" IS NOT NULL),
  ADD CONSTRAINT "AutoProforma_attempts" CHECK ("attempts" >= 0);

-- 5. A payment attempt belongs to a quotation (made before this feature) or to a proforma.
ALTER TABLE "OnlinePayment" ALTER COLUMN "quotationId" DROP NOT NULL;
ALTER TABLE "OnlinePayment" ADD COLUMN "proformaId" UUID;
ALTER TABLE "OnlinePayment"
  ADD CONSTRAINT "OnlinePayment_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  -- num_nonnulls never returns NULL, so this cannot pass on NULL.
  ADD CONSTRAINT "OnlinePayment_one_subject" CHECK (num_nonnulls("quotationId", "proformaId") = 1);
CREATE INDEX "OnlinePayment_proformaId_createdAt_idx" ON "OnlinePayment"("proformaId", "createdAt");
-- "OnlinePayment_one_running" on ("quotationId", "livemode") stays: NULLs are distinct in a unique
-- index, so proforma rows never collide there. Proformas get their own.
CREATE UNIQUE INDEX "OnlinePayment_one_running_proforma" ON "OnlinePayment"("proformaId", "livemode")
  WHERE "status" IN ('OPEN', 'PROCESSING');

-- As before, with "proformaId" in the fixed list. The trigger itself does not change.
CREATE OR REPLACE FUNCTION "online_payment_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'online payments cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."companyId" IS DISTINCT FROM OLD."companyId"
     OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
     OR NEW."proformaId" IS DISTINCT FROM OLD."proformaId"
     OR NEW."gateway" IS DISTINCT FROM OLD."gateway"
     OR NEW."livemode" IS DISTINCT FROM OLD."livemode"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."currency" IS DISTINCT FROM OLD."currency"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'online payment % identity and amount are fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."providerSessionId" IS NOT NULL AND NEW."providerSessionId" IS DISTINCT FROM OLD."providerSessionId" THEN
    RAISE EXCEPTION 'online payment % provider session is fixed once set', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'PAID' AND (
       NEW."status" IS DISTINCT FROM OLD."status"
    OR NEW."paidAt" IS DISTINCT FROM OLD."paidAt"
    OR NEW."receivedAmount" IS DISTINCT FROM OLD."receivedAmount"
    OR NEW."receivedCurrency" IS DISTINCT FROM OLD."receivedCurrency"
    OR NEW."providerPaymentId" IS DISTINCT FROM OLD."providerPaymentId") THEN
    RAISE EXCEPTION 'online payment % is paid and fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
```

Notes for `db-schema`:

- `proforma_frozen` needs no change: it already keeps `createdById` and `sentById` fixed, and NULL compares correctly with `IS DISTINCT FROM`.
- In `schema.prisma`: `createdBy` and `createdById` of `ProformaInvoice` become optional; `Quotation.sentToContactIds String[] @default([]) @db.Uuid`; back-relations on `Company`, `User`, `Deal`, `Quotation`, `ProformaInvoice`; `QuotationLink.allowPayment` is removed from the schema now (its column stays until B2 and has a default, so inserts work).
- Contact ids sit in an array without a foreign key on purpose: they are only a hint for one later email, and are looked up again when it is sent. A quotation already blocks the undo of a conversion, so `undoFacts` needs nothing for this column.
- Count before and after on the shared dev database: `OnlinePayment`, `Quotation` and `ProformaInvoice` rows must be the same.

### 3.4 Migration B2: `20261223090000_drop_quotation_allow_payment`

Written and applied last, when every server runs the Part B code and this returns 0: `SELECT count(*) FROM "OnlinePayment" WHERE "quotationId" IS NOT NULL AND "status" = 'OPEN'`. Together with it, the page `/q/return` is deleted (5.14).

```sql
ALTER TABLE "QuotationLink" DROP COLUMN "allowPayment";
```

### 3.5 Settings keys and seed

- `PROFORMAS` setting (built): `{ prefix, numberPattern, sequenceDigits, resetEvery, dueDays, emailSubject, emailMessage }`, defaults `PI`, `{PREFIX}-{YYYY}-{SEQ}`, 4, `YEAR`, 7. The same subject and message are used for the automatic email. Part B adds no key.
- `COMPANY_BANK` setting (built): `{ accountName, bankName, iban, swift: string | null }` or no row. **Not** part of `COMPANY_PROFILE`: the quotation send copies the whole profile into the frozen content, and `readQuotationContent` rejects unknown keys.
- Seed: nothing for Part B.

## 4. API contract

Envelope, guards, `ParseUUIDPipe` and `If-Match` behave as on quotations: 428 without the header, 412 when stale. Fixed paths come before `:id`. "Not in scope" is always 404.

### 4.1 Staff routes, Part A (`ProformasController`, built)

| Method and path | Permission | Body or query | `data` |
| --- | --- | --- | --- |
| `GET /proformas` | PROFORMAS view | `ListProformasDto` | `{ items: ProformaListItem[]; total; page; limit }` |
| `POST /proformas/preview-totals` (200) | PROFORMAS view | `PreviewQuotationTotalsDto` (reused) | `QuotationTotals` shape |
| `GET /deals/:dealId/proformas` | PROFORMAS view | | `DealProformas` |
| `POST /deals/:dealId/proformas` (201) | PROFORMAS create | `CreateProformaDto` | `ProformaDetail` |
| `GET /proformas/:id` | PROFORMAS view | | `ProformaDetail` |
| `PATCH /proformas/:id` | PROFORMAS edit | `UpdateProformaDto`, `If-Match` | `ProformaDetail` |
| `DELETE /proformas/:id` | PROFORMAS delete | `EmptyBodyDto` | `{ id }` |
| `GET /proformas/:id/pdf` | PROFORMAS view | | the file |
| `GET /proformas/:id/send-options` | PROFORMAS send | | `ProformaSendOptions` |
| `POST /proformas/:id/send` (200) | PROFORMAS send | `SendProformaDto`, `If-Match` | `ProformaDetail` |
| `POST /proformas/:id/mark-sent` (200) | PROFORMAS send | `EmptyBodyDto`, `If-Match` | `ProformaDetail` |
| `POST /proformas/:id/cancel` (200) | PROFORMAS edit | `EmptyBodyDto` | `ProformaDetail` |
| `POST /proformas/:id/paid-by-hand` (200) | BILLING create | `MarkProformaPaidDto` | `ProformaDetail` |
| `DELETE /proformas/:id/paid-by-hand` (200) | BILLING create | `EmptyBodyDto` | `ProformaDetail` |
| `GET /settings/proformas`, `PUT /settings/proformas` | PROFORMAS configure | `SaveProformaSettingsDto` | `ProformaSettings` |
| `GET /settings/company-bank`, `PUT /settings/company-bank` | SETTINGS configure | `SaveCompanyBankDto` | `CompanyBank` |

The two paid-by-hand routes also require, in the service, `PROFORMAS` view with the deal owner in the reader's `PROFORMAS` scope.

### 4.2 Staff routes, Part B

| Method and path | Permission | Body | `data` |
| --- | --- | --- | --- |
| `POST /proformas/:id/send` (change) | PROFORMAS send | `SendProformaDto` + `includeLink?`, `allowPayment?`; `If-Match` | `ProformaDetail` |
| `POST /proformas/:id/mark-sent` (behaviour) | PROFORMAS send | unchanged | `ProformaDetail`; a link is made |
| `GET /proformas/:id/send-options` (behaviour) | PROFORMAS send | | `ProformaSendOptions` with real link and payment values |
| `POST /proformas/:id/link` (200) | PROFORMAS send | `EmptyBodyDto` | `ProformaDetail`; makes a link, or replaces the active one |
| `PATCH /proformas/:id/link` | PROFORMAS send | `UpdateProformaLinkDto` | `ProformaDetail` |
| `DELETE /proformas/:id/link` (200) | PROFORMAS send | none | `ProformaDetail`; safe to repeat |

Changed on quotations:

| Method and path | Change |
| --- | --- |
| `PATCH /quotations/:id/link` | **Removed**, with `UpdateQuotationLinkDto` |
| `POST /quotations/:id/send` | `allowPayment` removed from `SendQuotationDto`; `includeLink` stays |
| `GET /quotations/:id/send-options` | `onlinePayment` and `allowPayment` removed |
| `GET /quotations/:id` and every route returning `QuotationDetail` | see 4.6 |
| `POST /quotations/:id/link`, `DELETE /quotations/:id/link` | Stay; they no longer touch payments |

### 4.3 Public routes, Part B

`PublicProformaController`, `@Public()`, `PublicThrottlerGuard`, `publicHeaders` middleware. Token only in the `X-Proforma-Token` header; add it to `allowedHeaders` in `app.setup.ts`. No route takes an id. These routes never answer 401 or 403.

| Method and path | Throttle | Body | `data` |
| --- | --- | --- | --- |
| `GET /public/proforma` | publicRead | | `PublicProforma` |
| `GET /public/proforma/document` | publicRead | | `{ html: string }` |
| `GET /public/proforma/pdf` | publicRead | | the PDF as sent |
| `POST /public/proforma/checkout` (200) | publicCheckout | `EmptyBodyDto` | `{ url: string }`, Stripe's page |

On `PublicQuotationController` (token in `X-Quotation-Token`):

| Method and path | Throttle | Body | `data` |
| --- | --- | --- | --- |
| `GET /public/quotation`, `POST /public/quotation/accept` | as now | as now | `PublicQuotation` with the new `payment` (4.6) |
| `POST /public/quotation/proforma` (200) | publicRead | `EmptyBodyDto` | `{ url: string }`, the address of the proforma's page |
| `POST /public/quotation/checkout` | | | **Removed** |

`POST /public/quotation/proforma` writes nothing. It is a POST and a separate call so the address, which holds a token, is made only on the client's click, is never part of a cached answer, and never sits in a store (5.12).

### 4.4 DTOs

- `ListProformasDto`: `page` int min 1 default 1; `limit` int 1 to 100 default 25; `search?` trimmed, max 100 (number, deal title, company name); `states?` `toList`, each `IsIn(['DRAFT','DUE','OVERDUE','PROCESSING','PAID','CANCELLED'])`; `ownerIds?` `toList`, uuid v4, max 50; `sort?` `IsIn` of `number`, `createdAt`, `dueOn`, `sentAt` with and without `-`, default `-createdAt`.
- `CreateProformaDto`: `purpose` `IsEnum(ProformaPurpose)`; `periodStart?` `YYYY-MM-DD` calendar date, required with `LATER_PERIOD` and refused with `FIRST_PAYMENT`. Nothing else: source, currency, billing interval, lines and amounts come from the server.
- `UpdateProformaDto`, all optional, at least one: `periodStart` calendar date; `dueOn` calendar date; `attentionName` `collapseToNull`, max 120, nullable; `note` `emptyToNull`, max 1000, nullable; `items` array 1 to 50 of `QuotationLineDto` (reused).
- `SendProformaDto`: `contactIds` 1 to 5 unique uuid v4; `subject` trimmed 1 to 200; `message` 1 to 5000; `copyMe?` boolean. **Part B**: `includeLink?` `IsOptional IsBoolean`, default true; `allowPayment?` `IsOptional IsBoolean`, unchanged when omitted.
- `UpdateProformaLinkDto` (B): `allowPayment` `IsBoolean`.
- `MarkProformaPaidDto`: `paidOn` calendar date; `method` `IsEnum(PaymentMethod)`; `reference?` `collapseToNull`, max 120.
- `SaveProformaSettingsDto`: the fields of 3.5 with the same rules as the quotation settings DTO, `dueDays` int 0 to 365, `nextSequence` int 1 to 999999, `updatedAt` the stamp last read or null.
- `SaveCompanyBankDto`: `bank` null (removes it) or `{ accountName 1 to 120, bankName 1 to 120, iban: spaces removed, upper case, 15 to 34, mod-97 check, swift?: 8 or 11 characters [A-Z0-9] }`; `updatedAt` stamp or null.

### 4.5 Proforma types (mirrored in `client/src/types/index.ts`)

Part A shapes stay as built (`proformas.types.ts`). Part B changes, marked:

```ts
type ProformaState = 'DRAFT' | 'DUE' | 'OVERDUE' | 'PROCESSING' | 'PAID' | 'CANCELLED';

// ProformaListItem: unchanged shape. `paidOn` is also filled for a card payment (company day).

type ProformaDetail = ProformaListItem & {
  // ...as built, except:
  createdBy: { id: string; name: string } | null;          // B: null = made by the system
  sentBy: { id: string; name: string } | null;             // B: also null on a sent one the system issued
  sentByEmail: boolean | null;                             // B: true too when the automatic email went out
  /** B: how the automatic first proforma went. Null when a person made it. */
  automatic: AutoProformaView | null;
  /** B: `sending` is also true while the automatic job holds this proforma. */
  sending: boolean;
  actions: { /* as built; link and togglePayment now real */ };
  online: {                                                // B: real values
    gateway: 'OFF' | 'TEST' | 'LIVE';
    link: { url: string | null; createdAt: string; firstOpenedAt: string | null; allowPayment: boolean } | null;
    /** False: the amount or currency can't be taken online, whatever the switch says. */
    canPayAmount: boolean;
    payments: DocumentPayment[];                           // newest first; the built QuotationPayment, renamed
  };
};

type AutoProformaView = {
  status: 'PENDING' | 'DONE' | 'NEEDS_ATTENTION';
  /** Staff words for `reason` (5.8). Null while pending and when all went well. */
  message: string | null;
  emailedAt: string | null;
};

type ProformaSendOptions = {
  mailConfigured: boolean; contacts: SendContact[]; defaultContactIds: string[];
  canLink: boolean;
  /** OFF also when this amount or currency can't be taken online. */
  onlinePayment: 'OFF' | 'TEST' | 'LIVE';
  allowPayment: boolean;
  subject: string; message: string; senderEmail: string;
};

type PublicProforma =
  | {
      state: 'OPEN'; number: string; seller: PublicSeller; clientName: string;
      issuedOn: string; dueOn: string; overdue: boolean;    // YYYY-MM-DD
      periodText: string | null;                            // "First month", "1 Jan 2027 to 31 Jan 2027"; null for one-time work
      currency: string; subtotal: string; vatAmount: string; total: string; vatRate: string;
      lines: { name: string; description: string | null; quantity: string; total: string }[];
      /** As frozen in the document. Null: none printed. */
      bank: { accountName: string; bankName: string; iban: string; swift: string | null } | null;
      payment: { state: 'OFF' | 'READY' | 'PROCESSING' | 'PAID'; testMode: boolean; paidOn: string | null };
    }
  | { state: 'CANCELLED' | 'CLOSED'; number: string; seller: PublicSeller };
```

`payment.paidOn` is a company day, for card payments and for a mark made by hand alike. The client is never told how or by whom it was marked.

### 4.6 Quotation types that change

```ts
type QuotationSendOptions = /* as built */ minus onlinePayment, allowPayment;

type QuotationOnline = {
  available: boolean;
  link: { url: string | null; createdAt: string; firstOpenedAt: string | null } | null;   // allowPayment removed
  signature: ...; signedFile: ...;                                                        // unchanged
  /** Payments taken through the quotation before this feature. Newest first; usually empty. */
  payments: DocumentPayment[];
  // gateway removed
};
// QuotationActions: togglePayment removed.

type QuotationDetail = /* as built */ & {
  /** Only while ACCEPTED, else null. */
  firstPayment: {
    /** The live (draft or sent) first-payment proforma of the deal, whatever it was made from. */
    proforma: {
      id: string | null;                                    // null without PROFORMAS view in scope
      number: string; state: ProformaState; testMode: boolean;
    } | null;
    /** The automatic job of this quotation. Null: none (staff accepted, or accepted before this feature). */
    automatic: AutoProformaView | null;
  } | null;
};

/** `PublicQuotation.payment`, on OPEN and ACCEPTED. Replaces the old PublicPayment. */
type PublicNextStep =
  | { state: 'NONE' }                                       // nothing to pay, or the deal is closed
  | { state: 'AFTER_ACCEPT' }                               // OPEN with a total above zero
  | { state: 'PREPARING' }                                  // the automatic proforma is on its way
  | { state: 'READY'; number: string; dueOn: string; canPayOnline: boolean; testMode: boolean }
  | { state: 'CONTACT' }                                    // accepted, but there is nothing to open
  | { state: 'PROCESSING'; testMode: boolean }
  | { state: 'PAID'; testMode: boolean; paidOn: string | null };
```

`QuotationListItem.payment` (the Paid badge) keeps showing only payments made through the quotation itself. The Proformas list is the place to see who paid.

### 4.7 Errors

| Status | When |
| --- | --- |
| 400 | DTO errors; `periodStart` missing or not allowed for the purpose; a catalog item that can't be picked (`items`); `paidOn` in the future or before 2000 |
| 403 | No permission; picking a catalog item without CATALOG view; the source quotation is outside the reader's QUOTATIONS scope: "You can't see this deal's quotation" |
| 404 | Not found, other company or out of scope. Public: one message for every bad link, "This link is not valid. Ask for a new one" |
| 409 on create | "Unarchive the deal first"; "This deal is lost"; "This deal has a quotation that is not accepted yet. Record the answer first"; "The first payment was already received through {number}"; "The first payment is being confirmed through {number}"; "This deal already has a proforma for the first payment ({number})"; "A proforma already covers these dates ({number})"; "This is one-time work, so there is no later period"; B: "The proforma for this quotation is being made right now. Wait a minute and reload" |
| 409 on change | "Sent proformas can't be changed. Cancel it and make a new one"; "This proforma is being sent. Try again in a minute" (B: also while the automatic job holds it); "The lines are the ones the client accepted and can't be changed" |
| 409 on send | the deal messages above; "This proforma is cancelled"; "This proforma is already paid"; "Choose a due date from today"; "The total is zero" |
| 409 on cancel, mark paid | "This proforma is already paid"; "Clear the paid mark first"; "A payment is being confirmed. Try again in a few minutes"; B: "The client has the payment page open and it could not be closed. Try again in a minute" |
| 409 on link (B) | "Send the proforma first"; "Make a link first" (switch without a link); "This proforma is cancelled"; "Unarchive the deal first" |
| 409 on checkout (B) | "This proforma is already paid"; "Your payment is being confirmed"; "Online payment is not available. Contact us"; "This is being changed right now. Try again" |
| 409 on `POST /public/quotation/proforma` (B) | "The proforma invoice is not ready yet. Try again in a minute" |
| 409 on settings | The stamp is stale |
| 412, 428 | `If-Match` stale, missing |
| 422 | The PDF is over 15 MB |
| 429 | Public limits, with `Retry-After` |
| 502, 503 | The mail server refused; mail is not set up. Checkout: 502 when Stripe can't be reached |

## 5. Service rules

### 5.1 Pieces

**Part A, as built**: `server/src/proformas/` with `ProformasController`, `ProformasService` (reads, create, update, delete, cancel, paid by hand), `ProformaSendService`, `ProformaViewService`, `ProformaDocumentService`, and the pure files `proforma-status.ts`, `proforma-period.ts`, `proforma-content.ts`, `proforma-document.ts`, `proforma-rows.ts`, `proforma-lock.ts`. Shared pieces live in `server/src/sales-documents/`. `QuotationsModule` exports the read-only `QuotationSourceService`. `ProformasModule` imports `QuotationsModule`; **quotations never import proformas**.

**Part B adds**

| Piece | Job |
| --- | --- |
| `sales-documents/first-proforma.registry.ts` | A port, in the pattern of `CatalogUsageRegistry`. The quotations module calls it; the proformas module registers the one handler in `onModuleInit`. With no handler registered, every call does nothing or returns null, and accepting still works |
| `sales-documents/online.tokens.ts` | `LINK_SECRET`, moved from `quotations/online/` |
| `proformas/proforma-maker.service.ts` | The part of create that has no user in it (5.4), moved out of `ProformasService` |
| `proformas/auto-proforma.service.ts` | The job: claim, run, retry, timer (5.8) |
| `proformas/auto-proforma-rules.ts` | Pure: next retry, reason to words, mail outcome, recipients (5.8) |
| `proformas/online/proforma-links.service.ts` | Links (5.12) |
| `proformas/online/public-proforma.controller.ts`, `.service.ts`, `public-proforma-state.ts` | The `/p` API |
| `proformas/online/proforma-payment.subject.ts` | Proforma as a payment subject (5.10) |

```ts
type FirstProformaHandler = {
  /** In the accepting transaction, after the acceptance is written: one insert, nothing else. */
  requestWithin(tx, input: { companyId: string; dealId: string; quotationId: string }): Promise<void>;
  /** After the commit. The caller does not await it. Never throws. */
  kick(quotationId: string): void;
  /** What the client's accepted page offers (5.9). */
  publicStep(input: { companyId; dealId; quotationId; total: Prisma.Decimal; dealOpen: boolean }): Promise<PublicNextStep>;
  /** The address of the proforma's page, or null when there is none to open. */
  publicUrl(input: { companyId; dealId; quotationId }): Promise<string | null>;
  /** The staff block on the quotation page. */
  staffView(user: AuthUser, input: { dealId; quotationId; dealOwnerId }): Promise<QuotationDetail['firstPayment']>;
};
```

- `QuotationSourceService.forDeal` loses `payment` (5.10 replaces it) and gains `sentById` and `sentToContactIds`.
- `ContactsService.emailsFor(companyId, accountId, ids)` is new: `{ id, name, email }` of the contacts in `ids` that still belong to that company record, are not archived and have an email, in the order of `ids`. No user scope, because the system acts; it is never reachable from a route with ids chosen by a caller.
- `ProformasModule` also imports `UsersModule`, `NotificationsModule` and `OnlinePaymentsModule` where it does not yet, provides `CLIENT_URL`, `LINK_SECRET` and `PublicThrottlerGuard` as `QuotationsModule` does, and applies `publicHeaders` to `PublicProformaController`.

### 5.2 What a proforma is for (built)

`purpose` decides which period it charges:

- **First payment** (`FIRST_PAYMENT`): the first money for the work. For one-time work the whole amount; for recurring work the first month, quarter or year. It has no dates, because the service start is not known until onboarding (21). The document says "First month" (quarter, year) or nothing for one-time work.
- **A later period** (`LATER_PERIOD`): only for recurring work. Staff give the first day. The server works out the last day: start plus 1, 3 or 12 calendar months, moved back to the last day of a short month, minus one day. 1 Jan gives 31 Jan; 31 Jan gives 27 Feb.

Under the deal lock:

- One live (`DRAFT` or `SENT`) first-payment proforma per deal, backed by a unique index.
- Later periods of one deal may not overlap a live one. `periodStart <= other.periodEnd AND periodEnd >= other.periodStart` is a 409 naming the other. The unique index on the start date backs the exact case.
- `suggestedStart` is the day after the latest live later period, else null and staff choose. When the first payment has arrived, the dialog says on which day. It does not block a date: a client may pay the first month late.
- The purpose never changes after creation. `periodStart` can change while it is a draft.

### 5.3 Who acts

A person, or the system after an online acceptance. Internal methods that need no permission take `ProformaActor = { companyId: string; timezone: string; userId: string | null }`; every staff route keeps `AuthUser`, its guard and its scope check. `ProformaDocumentService.viewOf`, `liveDetails` and `render` use only the company and the time zone, so they change to `ProformaActor`.

For the system, `createdById`, `sentById` and `ProformaLink.createdById` are null and audit rows have a null actor, as an online acceptance already has. No user's permission is borrowed. A staff route always writes its user.

### 5.4 Create

In one transaction: `DealsService.lockForQuotation(tx, user, dealId, PROFORMAS)`, then the checks, then the rows.

1. The deal is not archived and not LOST. OPEN and WON are both allowed, because later periods are billed after the deal is won.
2. Source: an accepted quotation if there is one, and the reader must have it in `QUOTATIONS` scope. A quotation still waiting for an answer is a 409. With no quotation, or only rejected or expired ones, the source is the deal.
3. Currency and billing interval come from the source and can't be edited.
4. Lines. From a quotation: a copy of its lines. From a deal: one line from `firstLines`.
5. **First payment from an accepted quotation: lines, VAT rate and totals are copied exactly and stay locked (Q1)**, so the client is asked for exactly what they accepted. All other proformas have editable lines, and totals are worked out with today's VAT rate.
6. First payment: refused when it already arrived or is being confirmed, on any document or by hand (`firstPaymentState`, 5.10).
7. `dueOn` = company today + `dueDays`. `attentionName` from the quotation.
8. The number is taken last, up to 5 attempts past numbers that exist, at most 40 characters. A deleted draft leaves a gap; numbers are never reused.

**Part B**: steps 3, 4, 5, 7 and 8, the inserted rows and the audit row move to `ProformaMakerService.makeWithin(tx, actor, input)`, which returns the new id. The staff route keeps its permission, scope and message rules around it. Staff creating a first payment takes over a waiting automatic job (5.8).

### 5.5 Edit, delete, send, send again, mark as sent

- Edit: drafts only, no active send lease, `If-Match`. `items` replaces the whole list; 409 when `linesLocked`. Totals are recalculated on every save.
- Delete: drafts only. Lines, images, and a link left by a failed send go with it.
- Send has three steps with a 5-minute lease: **claim** (transaction: locks, checks, freeze the content), **outside** (render, store, email), **settle** (transaction: `SENT`, keys, activity, audit). A failed email undoes the claim and removes the files.
- **Send again** emails the stored PDF, changes nothing in the document and is refused once paid or cancelled. An overdue proforma can be sent again.
- **Mark as sent** makes and stores the PDF without an email.
- Placeholders: `{number}`, `{company}`, `{name}`, `{period}`, `{dueDate}`, `{sender}`.

**Part B**

- `includeLink` (default true) ensures an active link in the claim step, with `allowPayment` when given. Mark as sent makes one too, so staff can copy it. The email button says **View and pay** when the switch is on and `canPay(total, currency)`, else **View proforma**; without a link there is no button. The link answers 404 until the row is `SENT`.
- `send-options`: `canLink` true; `onlinePayment` is the gateway mode, or `OFF` when this amount can't be taken online; `allowPayment` from the newest link of this proforma, default true. For a first payment from a quotation, `defaultContactIds` are the contacts the quotation was sent to that the reader may see, else the primary contact.
- A first payment is checked with `firstPaymentState` in the claim step, in place of `assertFirstNotPaid`.
- Claim, render-and-store and settle become one internal path, `issue(actor, id, { email: null | ... })`. Mark as sent and the automatic job (5.8) both use it with `email: null`. There is no second copy of these steps.

### 5.6 The document (built)

The theme colours, pricing style, watermark, footer strip and QR code come from the accepted quotation's own template copy, else from the company's default template; the logo is the company's current one. No cover, no signature slot. A draft reads all of this fresh and prints `DRAFT`; the claim step freezes it in `content` with the seller, client, bank details and date, and writes the `ProformaImage` rows. Quotation HTML stays byte-identical (`quotation-html-pinned.spec.ts`). "Tax invoice" appears only in "This is not a tax invoice".

Part B changes nothing in the document. No link or QR code to the page is printed, because a printed address can't be turned off. The public page takes the bank details from this frozen copy, so page and PDF never differ.

### 5.7 Status people see

`proformaState(facts, today)`, pure, as built:

| Stored | Condition | State |
| --- | --- | --- |
| `CANCELLED` | | CANCELLED |
| `DRAFT` | | DRAFT |
| `SENT` | marked paid by hand, a counting PAID payment of its own, or (first payment) an earlier one on its quotation | PAID |
| `SENT` | a counting PROCESSING payment, same places | PROCESSING |
| `SENT` | `dueOn` before company today | OVERDUE |
| `SENT` | otherwise | DUE |

None of this is stored, so no timer is needed. **Part B** fills `paidOnline` and `processingOnline`: `ProformaViewService.moneyFor` reads the proformas' own rows next to the quotations' rows (two queries for a whole page), `stateWhere` gets the same condition on `ProformaInvoice.onlinePayments`, and `paidOn` is the company day of `paidAt` for a card payment. `paidThrough` keeps saying "Paid through quotation {number}" for old payments.

**The due date is a request, not a lock.** An overdue proforma can still be paid until its link ends (5.12). A due date that passes while the client is on the Stripe page changes nothing.

### 5.8 The automatic first proforma

**What is atomic with the acceptance**: one `INSERT` into `AutoProforma` (`skipDuplicates`), the last statement of the accepting transaction in `PublicQuotationService.acceptWithinLocks`, only when `acceptWithin` returned true. `runAfter` = now + 60 seconds. It takes no number, reads no setting and checks nothing, so nothing about a proforma can refuse or slow an acceptance. If the acceptance commits, the work is recorded; if it rolls back, there is none. A staff acceptance (`PATCH /quotations/:id/status`) never inserts one.

After the commit the service calls `kick(quotationId)` without waiting and answers the client at once with `payment.state = 'PREPARING'`.

**The job** (`AutoProformaService`): a plain `unref`'d timer in the pattern of `OnlinePaymentReconcileService` and the reminder dispatcher (first run after 20 s, then every 60 s, one run at a time, at most 5 rows, not in tests). A kick runs the same code for one row at once and ignores `runAfter`; the timer only takes rows whose `runAfter` has passed. So the server that took the acceptance normally does the work, which matters because stored files are per server in development.

*Claim*, one short transaction: rows with `status = 'PENDING'`, no lease or an expired one, `runAfter <= now()`, ordered by `runAfter`, `LIMIT 5 FOR UPDATE SKIP LOCKED`; then a new `leaseId`, `leasedUntil` = now + 10 minutes, `attempts + 1`. Every later write of the job requires its own `leaseId` still to be on the row; a worker that lost it stops and removes its files. A row claimed with 5 attempts already used ends as `MAKE_FAILED` or `MAIL_FAILED`, so a crash can't loop.

Then the steps. Each one looks at what is stored, so a restart continues where it stopped:

| Step | Runs when | What happens |
| --- | --- | --- |
| 1. Make | `proformaId` is null | Transaction, locks of 5.13. Checks in this order: deal archived or lost → `DEAL_CLOSED`; total zero → `ZERO_TOTAL`; first payment received or being confirmed → `ALREADY_PAID`; a live first-payment proforma exists → `ALREADY_SENT` or `ALREADY_DRAFT`. Otherwise `makeWithin` with the system actor, and `proformaId` is set in the same transaction |
| 2. Issue | the proforma is `DRAFT` | No bank details **and** the amount can't be paid online → `NO_WAY_TO_PAY`, the draft stays. Else the `issue` path of 5.5 without an email: claim (moves a passed due date to today + `dueDays`, makes the link with payment on), render and store outside, settle to `SENT` with `sentById` null and `sentByEmail` false. **From here the client can pay on the page, whatever happens to the email** |
| 3. Email | the proforma is `SENT` | `emailStartedAt` already set → `MAIL_UNKNOWN`. Read the stored PDF and the recipients first. Transaction: locks; paid or being confirmed → `PAID_BEFORE_EMAIL`; mail not set up → `MAIL_OFF`; nobody to send to → `NO_RECIPIENT`; else set `emailStartedAt` and push `leasedUntil` 10 minutes ahead. Commit. Send. Transaction: `emailedAt`, `DONE`, audit `proforma.sent` |

`attempts` goes back to 0 when a step completes, so each step has its own five tries.

**Retries.** A failure that may pass (renderer busy, storage, database, a mail server that can't be reached or says "try later") sets `runAfter` to 1, 5, 15, then 60 minutes ahead and frees the lease. The fifth failure ends as `MAKE_FAILED` or `MAIL_FAILED`. Not retried: a number that can't be made (`NUMBERING`), a PDF over 15 MB (`MAKE_FAILED`), a permanent refusal by the mail server (`MAIL_FAILED`).

**Never sent twice.** Two workers can't both send: only one can set `emailStartedAt` under the lock with a valid lease. A crash after that point leaves `emailStartedAt` without `emailedAt`; the next run does not send again but ends as `MAIL_UNKNOWN` and asks a person. So the automatic email goes out at most once, and an unclear case is shown, not hidden.

`mailOutcome(error)`, pure, decides after a throw:

- `REFUSED`: `permanent === true` or a 5xx `responseCode`.
- `NOT_SENT`: any other `responseCode`; a `timeoutType` of connect, greeting or upgrade; or a connection-refused, DNS, sign-in, TLS or bad-envelope code, in `code` or `originalCode`. Clears `emailStartedAt` and retries.
- `UNKNOWN`: everything else, a connection closed in the middle included. nodemailer 10 reports the command `CONN` for a connection that closed at any point, so `command` alone must not be trusted. Check the exact names in the installed `errors.d.ts`.

**To whom**: the contacts the quotation was emailed to, all its sends together. `Quotation.sentToContactIds` is written in the settle step of the quotation send: the new contacts first, then the earlier ones, at most 10. They are looked up again with `emailsFor` when the email goes out, so a changed address is used and an archived contact is skipped. When none is left, or the quotation was only marked as sent, the deal's primary contact. When that one has no email either, `NO_RECIPIENT`.

**The email**: subject and message of Settings > Proformas with the same placeholders, line breaks removed from the subject, the PDF attached, the button of 5.5. `{name}` is the primary contact if among the recipients, else the first recipient. `{sender}` and reply-to are the person who sent the quotation if still active, else the deal owner if active, else the company's name and email from the company profile. Nobody is in copy.

**No timeline entry**: an `Activity` needs an author. The proforma, its audit row and the quotation page keep the record.

**When staff step in.** A staff write on this proforma, or staff creating the first payment themselves, takes the job over in its own transaction:

- Active lease → 409 "This proforma is being sent. Try again in a minute" (on create, the message of 4.7).
- `PENDING` without a lease → `DONE`, `STAFF`. Any write does this, an edit too, so the job never sends something a person is working on.
- `NEEDS_ATTENTION` → `DONE`, `STAFF` on create, send, mark as sent, cancel, paid by hand and delete. An edit does not end it.

There is no retry route: Send, Send again and Create proforma are the retry.

**What staff see and are told**

| Reason | Bell | Words on the quotation and proforma page |
| --- | --- | --- |
| none, `DONE` | no | "Sent to the client automatically on {date}" |
| `PAID_BEFORE_EMAIL` | no | "The client paid before the email went out, so none was sent" |
| `STAFF`, `ZERO_TOTAL`, `DEAL_CLOSED`, `ALREADY_PAID` | no | nothing extra |
| `ALREADY_SENT` | yes | "A proforma for the first payment was already sent. Check that its amount is still right" |
| `ALREADY_DRAFT` | yes | "A draft proforma was made before the client accepted. Delete it, then create the proforma again" |
| `NO_WAY_TO_PAY` | yes | "The proforma was not sent: there are no bank details, and online payment is not available. Add the bank details in Settings > Company, then send it" |
| `NUMBERING` | yes | "The proforma number could not be made. Check the numbering in Settings > Proformas, then create the proforma" |
| `MAKE_FAILED` | yes | With a draft: "The PDF could not be made. Send the proforma yourself". Without: "The proforma could not be made. Create it yourself" |
| `NO_RECIPIENT` | yes | "No contact has an email address. Add one, then send the proforma again" |
| `MAIL_OFF` | yes | "Email is not set up, so the client got no email. Send them the PDF or the link yourself" |
| `MAIL_FAILED` | yes | "The email could not be delivered. Check the contact's address, then send the proforma again" |
| `MAIL_UNKNOWN` | yes | "The email may not have arrived. Ask the client, or send the proforma again" |

An amount outside Stripe's limits, or a currency that can't be paid online, is no problem when bank details exist: the proforma goes out with "View proforma" and the page shows the bank details. One-time work is the same flow with the whole amount.

**Bell**: kind `PROFORMA_ATTENTION`, title "Proforma for {quotation number} needs you", body the words above, link `/proformas/{id}` when one exists, else `/quotations/{id}`, dedupe key `auto-proforma:{quotationId}`. Written in the transaction that sets the reason. Recipients: the deal owner and the sender of the quotation, each active, with `PROFORMAS` view and the deal owner in their scope, read with `UsersService.recipientFor`. When all goes well there is no bell, because "accepted online" was just said.

Logs carry the quotation id, proforma id and reason only; never an address, a name or a URL.

### 5.9 The client's accepted quotation page

`publicStep`, first match wins:

1. Not accepted: `AFTER_ACCEPT` with a total above zero, else `NONE`.
2. The first payment is paid (any document, or by hand) → `PAID`; being confirmed → `PROCESSING`.
3. Total zero, or the deal archived or lost → `NONE`.
4. A `SENT` first-payment proforma made **from this quotation**, with an active link inside its window → `READY`. `canPayOnline` = the link's switch and `canPay`.
5. A `PENDING` job → `PREPARING`.
6. Otherwise `CONTACT`: staff accepted and have not sent one yet, the job needs a person, or the link is off.

It does not matter who made the proforma: after a staff acceptance the button appears as soon as staff send one. A proforma that was sent before the quotation existed is not offered here, because its amount may differ; it stays payable from its own link, and staff are told (`ALREADY_SENT`).

`publicUrl` works only in case 4 and never makes a link. Holding the quotation link is enough: it already shows the same amount to the same person. The 90 days of `/q` after acceptance stay.

### 5.10 Payments: two kinds of subject, one that can start

`SubjectKind` becomes `'QUOTATION' | 'PROFORMA'`. Only a proforma can start a payment.

| Where | Change |
| --- | --- |
| `online-payments.types.ts` | `PaymentRow.quotationId` nullable, `proformaId` added. `LockedSubject` gains `dealId: string`, `firstPayment: boolean`, `settledByHand: boolean`. `PaymentSubject` gains `firstPayment(db, companyId, dealId): Promise<{ id: string; number: string; paidByHandOn: string \| null }[]>` |
| `payment-subject.registry.ts` | `all(): [SubjectKind, PaymentSubject][]` |
| `online-payments.service.ts` | `subjectOf(row)` and `whereSubject(subject)`, with exhaustive switches, replace the hard-coded `'QUOTATION'` and `quotationId` in `PAYMENT_ROW`, `rowsFor(companyId, kind, ids)`, `reserve`, `saveSession`, `expireGone`, `settleWithin`, `closeOpen` and `lockRows` |
| `payment-views.ts` | `publicPayment` loses `accepted` and `AFTER_ACCEPT`: `OFF`, `READY`, `PROCESSING`, `PAID` |
| `settle-payment.ts`, `stripe.gateway.ts`, webhook, reconcile timer, `minor-units.ts` | No rule changes; they only see the new row shape |

**The first-payment group.** Everything that can hold the first payment of a deal: its accepted quotation (old payments) and all its first-payment proformas, cancelled ones included. When `locked.firstPayment` is true the service asks every registered subject for its members and works on all their payment rows. A `LATER_PERIOD` proforma is its own group of one.

- `reserve` refuses when any member is `PAID`, `PROCESSING` or paid by hand.
- An `OPEN` checkout on another member (an old quotation checkout, at most an hour old) is closed at Stripe and settled first, then the start goes round again, three passes at most. One with no session yet and younger than `ONLINE_PAYMENT_STALE_MS` is a 409 "This is being changed right now. Try again".
- `lockRows` takes the rows of the whole group by `createdAt, id`.
- `settleWithin` counts a `PAID` row on any member in the same mode, or a paid-by-hand mark, as already paid. Money that still slips through is recorded and flagged `DUPLICATE`, never lost.
- `firstPaymentState(db, companyId, dealId)` returns `{ state: 'NONE' | 'PROCESSING' | 'PAID'; number: string | null; paidAt: Date | null; paidByHandOn: string | null; testMode: boolean }`. Create, send, the job, `/q`, `/p` and `listForDeal` all read it. It replaces `QuotationSource.payment`, `assertFirstNotPaid` and `assertFirstNotPaidElsewhere`.
- `closeFirstPayment(companyId, dealId)` does `closeOpen` for every member. `closeOpen` also ends a row without a session that is past the stale limit.

**`ProformaPaymentSubject`**

- `lock`: `payable` = status `SENT`, not paid by hand, deal not archived and not LOST, exactly one active link with `allowPayment`, inside the link window. `dealOpen` = not archived and not LOST, so a won deal is fine. Label "Proforma invoice {number}", return path `/p/return`, paid message "This proforma is already paid".
- `paid`: audit `proforma.payment_received` with a null actor, and `PAYMENT_RECEIVED` notices to the deal owner and the sender (the quotation's sender when the system sent it), each active, with `PROFORMAS` view and the deal owner in scope. Title "{number} was paid online", "Test: " in front in test mode, "Check a payment for {number}" with an issue; dedupe key `online-payment:{id}`; link `/proformas/{id}`. It never moves the deal (D2) and never touches the paid-by-hand columns.

**`QuotationPaymentSubject` only settles now.** `payable` is always false, and its link lock and 90-day rule go. It keeps `lock` (amount, `dealOpen`, lock order), `paid` and `firstPayment`. That is what lets a checkout that was open when this feature arrived still be recorded, with its notice. A checkout caught between its row and its session at the switch is closed by the existing refused-while-opening path.

### 5.11 Cancel, paid by hand, and money that is already moving

- **Cancel** is for a sent proforma on any deal that is not archived, a lost one included. It is final and frees the period; the number stays used. The link is left as it is and shows "cancelled".
- **Paid by hand (Q2)** records the day, how and a reference, on a sent unpaid proforma, also on lost and archived deals. It moves no deal. `BILLING` create: Super Admin and Admin by default. "Clear the paid mark" takes a mistake back and makes the proforma payable again.
- **A card payment blocks both.** With a counting `PAID` or `PROCESSING` payment in the group, cancel and paid by hand are a 409. A card payment can't be cleared.
- **An open Stripe page.** Both first close the checkout at Stripe and settle what Stripe says (`closeFirstPayment` for a first payment, `closeOpen` for a later one), and only then start their transaction. Under the locks they check again: `PAID` or `PROCESSING` → the 409 above; an `OPEN` row in the current mode → 409 "The client has the payment page open and it could not be closed. Try again in a minute". A checkout that starts in between is therefore seen, and money can't arrive on a cancelled proforma.
- **Switching payment off, turning the link off or replacing it** closes an open checkout after the commit. If Stripe can't be reached, the checkout ends by itself within the hour, and a payment that arrives is recorded normally.
- **The deal is lost or archived** while the client pays: the money is recorded with the issue `DEAL_CLOSED`, and the bell asks a person to check.
- **Test payments** never count once live keys are set; the rule stays in `counts()`, `paidWhere()` and `processingWhere()`.

### 5.12 The link

- Token as for quotations: `makeLinkToken(linkId, LINK_SECRET, PROFORMA_LINK_LABEL)` (built and tested). It is worked out when needed and never stored, logged or audited. A quotation token fails the signature check on the proforma route before any database read, and the other way round. Separate table, header and browser storage key.
- Address: `{CLIENT_URL}/p#token=...`. The part after `#` never reaches a server, a log or a referrer.
- It appears in three places only: the email, the staff detail (with `PROFORMAS` send), and the answer to the client's click on Pay now. The web app makes that call with `track: false` and goes straight to the address, so it sits in no store.
- One active link per proforma. A new one ends the old. `allowPayment` carries over to a new link; that code moves here from `QuotationLinksService`, which loses it.
- Staff can make, replace, switch or turn off a link while the proforma is `SENT` and the deal is not archived.
- It opens while the proforma is `SENT` or `CANCELLED`, until 180 days after the due date (`PROFORMA_LINK_DAYS_AFTER_DUE`).
- `firstOpenedAt` is written once by `GET /public/proforma`, as on quotations.

`publicProformaState`, pure: link revoked, `DRAFT` or window over → null (404); `CANCELLED` → `CANCELLED`; deal archived or lost with nothing paid or being confirmed → `CLOSED`; else `OPEN`. Ended answers carry the number and our contact details only. The document and the PDF are readable only in `OPEN`. `payment.state` in `OPEN`: `PAID`, then `PROCESSING`, then `READY` when the switch is on and `canPay`, else `OFF`.

### 5.13 Locks and order

Everywhere: **deal** (`FOR NO KEY UPDATE`), then **quotation rows** by version, then **proforma rows** by `createdAt, id`, then the **link** row, then **payment rows** by `createdAt, id`, then the **`AutoProforma`** row. A transaction takes only what it needs, in this order; none needs both kinds of link. The accepting transaction takes deal, quotation rows and quotation link and then inserts the job row, which fits. The job's claim takes only its own row with `SKIP LOCKED` and waits for nothing.

Every write to a quotation, a proforma or a payment starts with the deal, so the deal lock makes the group reads safe. One retry after a deadlock. No render, storage, email or Stripe call inside a transaction.

### 5.14 The end of payment on quotations

| Today | After Part B |
| --- | --- |
| `allowPayment` on the link, `PATCH .../link`, "Client can pay online", the payment choice in the send dialog | Code removed; the column goes in B2 |
| `POST /public/quotation/checkout`, `PublicQuotationService.checkout`, the pay panel on `/q` | Removed. A tab left open gets a 404 from the old button and shows the new step after a reload |
| Email button "View, accept and pay" | Always "View and accept"; `LINK_LABEL_PAY` and its flag removed |
| Closing a checkout when a quotation link is replaced or turned off | Removed |
| `togglePayment`, `gateway` in `QuotationOnline`, `onlinePayment` and `allowPayment` in the send options | Removed |
| A checkout open or being confirmed at the switch | Still settles through the webhook and the timer. An open one ends within an hour |
| A payment already made | Still shown on the quotation, in its badge, and as "Paid through quotation" on a proforma. It blocks another first payment |
| Accepted earlier and unpaid | Nothing happens by itself. `/q` says "We will send you the payment details" until staff create and send a proforma, then shows Pay now |
| Sent earlier, accepted online later | The new flow, with recipients from the backfill of 3.3. The old email's button still says "pay", but its link opens the new page |
| `/q/return` | Stays for checkouts that were open at the switch and goes back to `/q`; deleted together with B2 |

### 5.15 Invariants, audit, events

- "A proforma invoice is never a tax invoice: it has its own sequence and carries the proforma label." The automatic one uses the same sequence and document.
- "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals." Checkout requests carry nothing.
- "A deal reaches WON only through its first recorded payment; manual moves to WON are rejected while no payment exists." Nothing here sets a stage. A card payment or a paid-by-hand mark is not a recorded payment until 22.
- "Every service method that touches owned records takes the current user and applies company + permission scope". Staff routes: `ownerScope()` on the deal's owner for `PROFORMAS`. The job and the public routes have no user: they work on the one quotation or link they were given, always with its `companyId`.
- "Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`". Built for proformas; an `AutoProforma` row exists only with a quotation, which already blocks the undo.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." `FirstProformaRegistry` and `PaymentSubjectRegistry`. Only the proformas module reads or writes `AutoProforma`.
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`."
- "Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it." The job uses the built path.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."

**Domain events**: none. An in-memory event would be lost in a crash; the row written with the acceptance is not. `payment.recorded` comes with 22.

**Audit**, on `AuditEntity.PROFORMA`, added to the action types, the entity map and `AUDIT_FIELD_ALLOW_LIST`. Payload keys must not contain `link`, `url`, `token`, `hash`, `secret` or `pass`.

| Action | Payload |
| --- | --- |
| Part A actions (built) | unchanged; the actor is null when the system acts |
| `proforma.sent` (change) | as built plus `automatic: boolean`. The job writes it with a null actor at step 2 (`byEmail: false`) and at step 3 (`byEmail: true`, `contactIds`) |
| `proforma.link_created`, `proforma.link_replaced`, `proforma.link_turned_off` (B) | none |
| `proforma.payment_switched` (B) | `allowPayment` |
| `proforma.payment_received` (B, null actor) | as `quotation.payment_received` |

`quotation.payment_switched` stays in the types and the allow list because old rows exist; nothing writes it any more.

### 5.16 Constants

Built: `PROFORMA_LINK_DAYS_AFTER_DUE = 180`, `PROFORMA_TOKEN_HEADER = 'x-proforma-token'`, `PROFORMA_NOTE_MAX = 1000`, `PROFORMA_CONTENT_MAX_BYTES = 20_000`. New: `AUTO_PROFORMA_KICK_GRACE_MS = 60_000`, `AUTO_PROFORMA_LEASE_MS = 600_000`, `AUTO_PROFORMA_FIRST_RUN_MS = 20_000`, `AUTO_PROFORMA_INTERVAL_MS = 60_000`, `AUTO_PROFORMA_BATCH = 5`, `AUTO_PROFORMA_MAX_ATTEMPTS = 5`, `AUTO_PROFORMA_RETRY_MINUTES = [1, 5, 15, 60]`, `QUOTATION_SENT_TO_MAX = 10`. No new dependency and no new environment variable; `bullmq` stays unused.

### 5.17 What 21 and 22 pick up

No column for later is added now. In its own migration, 22 adds a nullable `ProformaInvoice.billingCycleId` with a unique index, and links what exists:

- `FIRST_PAYMENT` belongs to the first cycle of the deal's engagement.
- `LATER_PERIOD` belongs to the cycle of that engagement with the same start date. The unique index on live start dates makes that one to one. When staff picked a start that matches no cycle, a person chooses.
- `billingCycleId` is not in the freeze trigger's list, so it can be filled in on sent rows without touching the trigger.
- Money: a `PAID`, live `OnlinePayment` without an `issue` becomes a `Payment` (`CARD`, unique `onlinePaymentId`), whether its subject is a proforma or, for old ones, a quotation. A paid-by-hand mark becomes a `Payment` with the same method, day, reference and user; 22 then points "Mark as paid" at real payments and drops the five columns. The first of these moves the deal to Won.
- Automatic later proformas (Q3) can use `makeWithin` and `issue` with the system actor. `AutoProforma` is keyed by quotation, so 22 brings its own schedule row.

## 6. Frontend contract

Paths are under `client/src/`. **(A)** is built; **(B)** is new or changes.

### 6.1 RTK Query

`store/api/proformasApi.ts`; tag type `Proforma`; `Setting` ids `PROFORMAS` and `COMPANY_BANK`.

| Endpoint | providesTags / invalidatesTags |
| --- | --- |
| `listProformas`, `listDealProformas(dealId)`, `getProforma(id)`, `proformaSendOptions(id)` (A) | `LIST` and each id; `DEAL-{dealId}` and each id; the id; `SEND-{id}` |
| `createProforma` (A) | `LIST`, `DEAL-{dealId}`, `Setting PROFORMAS`, `Service LIST`, `ServicePackage LIST` |
| `updateProforma`, `deleteProforma` (A) | id, `LIST`, `DEAL-{dealId}`, `Service LIST`, `ServicePackage LIST`; nothing on error |
| `sendProforma`, `markProformaSent` (A) | id, `SEND-{id}`, `LIST`, `DEAL-{dealId}`, `Activity DEALS:{dealId}`, `Notification`; on error only the id. `sendProforma` takes `includeLink` and `allowPayment` (B) |
| `cancelProforma`, `markProformaPaid`, `clearProformaPaid` (A) | id, `LIST`, `DEAL-{dealId}` |
| All mutations above (B) | also the source `Quotation` id when there is one, because its first-payment block changes |
| `createProformaLink`, `updateProformaLink({ id, allowPayment })`, `turnOffProformaLink` (B) | id, `SEND-{id}`, `DEAL-{dealId}`, source `Quotation` id |
| `openProformaPdf` (A) | mutation returning an object URL, `track: false` |
| the four settings endpoints (A) | their `Setting` id; nothing on error |

`store/api/publicProformaApi.ts` (B), built like `publicQuotationApi`, new tag type `PublicProforma` id `CURRENT`, header `X-Proforma-Token` from the token store:

| Endpoint | Tags |
| --- | --- |
| `getPublicProforma` | provides `CURRENT` |
| `getPublicProformaDocument` | provides `CURRENT` |
| `startPublicProformaCheckout` | invalidates `CURRENT` on error; called with `track: false` |
| `openPublicProformaPdf` | mutation returning an object URL, `track: false` |

Quotation slices (B): remove `updateQuotationLink` and `startPublicCheckout`. Add `openPublicProforma` to `publicQuotationApi` (`POST /public/quotation/proforma`), always called with `{ track: false }`; on error it invalidates `PublicQuotation CURRENT`.

`types/index.ts` follows 4.5 and 4.6: `QuotationPayment` becomes `DocumentPayment`, `PublicPayment` becomes `PublicNextStep`, `togglePayment` and the quotation `gateway` go.

### 6.2 Shared components

Part A (built): `LineItemsTable`, `AddServiceCombobox`, `PackagePickerDialog`, `PaymentStatusBadge`, `FilePreviewDialog` reused; `QuotationTotals` with `showPeriod`; `components/documents/SendDocumentForm`; `NumberingFields`.

Part B:

- `lib/link-token.ts`: `createLinkTokenStore(storageKey)`. `lib/quotation-token.ts` becomes a wrapper and keeps its exports; `lib/proforma-token.ts` is the second one.
- `PayPanel`, `PaymentReturn` and `usePaymentCheck` move to `components/public-proforma/`, because only proformas are paid. `/q/return` keeps working for old checkouts: it shows "Your payment is being confirmed" and a "Back to the quotation" button, and starts nothing.
- `QuotationDocumentFrame`, `PublicNotice` and `SellerContact` take their texts as props and are used by both pages.
- `OnlinePaymentList` and `PAYMENT_ISSUE_TEXT` in `lib/payments.ts` get the document word ("quotation" or "proforma").

No shadcn component to install.

### 6.3 Staff pages

- **`/proformas`** (A): `ListPageLayout`, dense, full width. Columns: Number, Status, Company and deal, For, Total, Due, Sent, Owner. Filters: Status, Owner. No Add button; the empty state says a proforma starts from a deal. Sidebar item "Proformas" after Quotations, `PROFORMAS` view.
- **`/proformas/[id]`** (A, `ProformaDetailView`): header, one primary button (Send or Send again), View and Download, the menu, `ProformaEditor` for a draft, read-only when sent. Part B adds, in this order under the header:
  - One line from `automatic`: "Being sent to the client…" while `PENDING`; an alert with `message` when `NEEDS_ATTENTION`; a muted line otherwise. With `createdBy` null the Status list says "Created automatically after the client accepted online".
  - `ProformaOnlineSection` for a sent one: "Online link" with Copy (primary of the section), New link and Turn off; "Opened by the client on {date}" or "Not opened yet"; the switch **Client can pay online** with a "Test mode" tag; when `canPayAmount` is false the switch is off and disabled with "This amount can't be paid online". Below it `OnlinePaymentList`, only when there are payments.
  - It polls every 5 seconds while `sending` or `automatic.status` is `PENDING`, at most 2 minutes.
- **Deal page** (A): the Proformas tab, `CreateProformaButton`.
- **Quotation page** (B, `QuotationDetailView`):
  - Accepted: a "Proforma" block from `firstPayment`: number as a link with `ProformaStatusBadge` (plain text when `id` is null), "Being prepared…" while the job is `PENDING`, or the alert with `message`. The block takes `automatic` into account only until the first payment is paid.
  - **Create proforma** is the primary button when `actions` allow it, the quotation is accepted and there is no live first proforma and no `PENDING` job. Otherwise it is not on this page; later months start from the deal's tab.
  - Polls every 5 seconds while `PENDING`, at most 2 minutes.
  - `QuotationOnlineSection` loses the payment switch and the "Test mode" tag. "Payments made through this quotation" lists old payments and shows only when there are some.
- **Send quotation** (B): no payment choice. Link hint: "The client can read, accept and sign online. After that they get the proforma invoice automatically."
- **Settings > Proformas** (A): numbering, days to pay, email text. Part B adds one line at the email text: "Also used when a proforma is sent automatically after a client accepts online."
- **Settings > Company** (A): the "Bank details" card.

`ProformaStatusBadge` (A): solid, white text, icon and label. No new token.

### 6.4 Dialogs

- **Create proforma**, **Mark as paid**, **Cancel proforma** (A), unchanged.
- **Send proforma** (B): the shared form with `withLink`. "Add the online link" is on. When `onlinePayment` is not `OFF`: "Let the client pay online", on. Hints: with payment "The client can view the proforma and pay by card", without "The client can view the proforma and the bank details". The notice "The client will not see how to pay" shows when there are no bank details and online payment is off or switched off.
- **Turn off link** and **New link** (B): the confirm texts of quotations with "proforma". Both say an open payment page is closed.

### 6.5 The accepted quotation page `/q` (B)

`ProformaStep` in `components/public-quotation/` sits inside the green "accepted" banner, where the pay panel was:

| `payment.state` | Shown |
| --- | --- |
| `AFTER_ACCEPT` (before signing) | In the accept form: "After you accept, we send you a proforma invoice with the payment details." |
| `PREPARING` | Spinner, "Your proforma invoice is being prepared." The page asks again every 3 seconds for up to 60 seconds, then: "This takes a little longer. We will send it to you by email." with a **Check again** button |
| `READY`, `canPayOnline` | "Proforma invoice {number}, due {date}" and the primary button **Pay now**; "Test mode" tag when it applies |
| `READY`, not `canPayOnline` | The same line and the primary button **View payment details** |
| `CONTACT` | "We will send you the payment details." and the seller's contact |
| `PROCESSING` | "Your payment is being confirmed." |
| `PAID` | "Paid. Thank you." with the date |
| `NONE` | Nothing |

The button calls `openPublicProforma`, accepts the address only when it is the same origin with the path `/p`, and goes there with `window.location.assign`. A 409 shows its message and refreshes the page. Polling stops when the tab is hidden and asks once when it is shown again.

The signing request ends as soon as the acceptance is stored; nothing on the page waits for the proforma.

### 6.6 The proforma page `/p` (B)

`app/(public)/p/page.tsx` and `p/return/page.tsx`, components in `components/public-proforma/`. No login, no `PermissionGate`. Title "Proforma invoice" with no number or name, not indexed (the shared layout title "Quotation" moves to the `/q` pages). `next.config.ts` gives `/p` and `/p/:path*` the same headers as `/q`.

`PublicProformaView`, one column, phone first at 360 px, the width of `/q` on larger screens:

1. Header: seller logo or name, "Proforma invoice {number}", for whom, period, "Due {date}" (in the overdue colour with "Overdue" when late), **the total**, Download PDF as an icon button with a label.
2. `PayPanel`: `READY` one full-width primary button **Pay {currency} {total}** and "You pay on a secure Stripe page"; `PROCESSING` "Your payment is being confirmed. You can close this page"; `PAID` a green line with the date and nothing to press; `OFF` nothing.
3. `BankDetails`, when `bank` is not null and it is not paid: "Pay by bank transfer" with account name, bank, IBAN with **Copy**, SWIFT, and "Use {number} as the reference" with Copy. With payment `OFF` this is the main block, in the place of the pay panel. While `PROCESSING` it is hidden, so nobody pays twice. With neither: "Contact us to pay" and the seller's contact.
4. Summary: lines, subtotal, VAT, total.
5. The document in the sandboxed frame, closed at first on a phone behind "Show the document".
6. Contact.

States: skeleton; bad link ("This link can't be opened. Ask us for a new one"); cancelled ("This proforma invoice was cancelled. Please don't pay it" with contact); closed; error with Try again. `/p/return` reads the token from the store, asks every 3 seconds for up to 60 seconds, then shows Paid or "being confirmed" and goes back to `/p`. A cancelled Stripe page returns to `/p` with Pay still there.

### 6.7 States and access

Lists, tab and detail have skeleton, empty and error states with Retry (A). Buttons follow the server's `actions`; `PermissionGate` wraps the sidebar item, the deal tab, Create, and the "Proforma" block's link. The server decides.

## 7. Tests

Lean, as agreed: pure unit specs and a manual test. No database test suites; scope and constraint tests join the combined pass listed in `progress-tracker.md`.

**Unit specs, Part A (built)**: periods, states and actions, the two link-token labels, settings, IBAN, separate number sequences, renderer (quotation HTML byte-identical; the proforma has its title and notice, no signature slot, escaped bank fields).

**Unit specs, Part B**

- `auto-proforma-rules`: the next retry time for attempts 1 to 5; every reason has words and the right bell flag; `mailOutcome` for a refused address (550), "try later" (451), connection refused, DNS, sign-in, connect timeout, a connection closed in the middle (`UNKNOWN`) and a plain `Error` (`UNKNOWN`); recipients: archived skipped, order kept, fallback to the primary contact, none; `{name}` and `{sender}` choice.
- `auto-proforma.service` with fakes: runs make, issue and email in order; starts again at the right step after a crash; `emailStartedAt` without `emailedAt` never sends and ends `MAIL_UNKNOWN`; a lost lease stops the run; mail off and no recipient leave a sent proforma; no bank details and no online payment leave a draft; bank details with an amount outside Stripe's limits still send.
- `publicStep`: every row of 5.9, the order included; a proforma made before the quotation is not offered.
- `public-proforma-state`: active, revoked, day 180 and 181, draft, cancelled, lost, lost but paid.
- `proforma-status`: own card payment paid and being confirmed, overdue beaten by both, test payments once live, actions for `link` and `togglePayment`.
- `online-payments.service`: a quotation never starts a payment; an open quotation checkout still settles, with its notice; a first-payment proforma is refused when the quotation or another first-payment proforma is paid, being confirmed or paid by hand; another member's open checkout is closed first; `DUPLICATE` across members and after a paid-by-hand mark; a later period ignores the group.
- `public-quotation.service`: accepting online inserts one job; a failing `kick` does not fail the acceptance; with no handler registered it still accepts; the answer carries no address or token.
- Existing quotation, renderer and payment specs stay green; specs of the removed payment switch and quotation checkout are deleted.

**Manual test, Part A**

1. Settings > Company: enter bank details. Settings > Proformas: check the next number.
2. Accepted monthly quotation: Create proforma, First payment. Lines are locked and the total equals the quotation's. View the draft PDF: DRAFT mark, "Proforma invoice", "This is not a tax invoice", no cover.
3. Send it. The email has the PDF; the quotation's number sequence did not move; the deal timeline shows the email.
4. Create another first payment: refused, naming the first.
5. A later month from 1 Feb: change a line, send. Another from 15 Feb: refused.
6. Mark as paid by bank transfer, then clear it. As a Sales user the button is not there.
7. Cancel it. The same month can be made again with a new number.
8. As Sales, open a colleague's proforma by its address: not found. A deal with a proforma can't be undone back to a lead.

**Manual test, Part B** (Stripe test keys, `stripe listen` as in plan 19b)

1. **The main path.** Send a quotation by email. Its email and page say nothing about paying now. Accept and sign in a private window: "accepted" shows at once, then "being prepared", then **Pay now**. One email arrives with the PDF, the bank details and **View and pay**. Pay with 4242: `/p`, `/q`, the proforma list and the quotation page all say Paid (Test), the bell rings, the deal does not move.
2. **Staff acceptance.** Mark another quotation as accepted by phone: no proforma appears and `/q` says "We will send you the payment details". Create proforma, Send. `/q` now shows Pay now.
3. **Mail off.** Remove the SMTP settings, restart, accept online: Pay now still works on `/q`, the bell and the quotation page say the client got no email. Put the settings back and press Send again: the message goes away.
4. **No way to pay.** No bank details and no Stripe keys: a draft stays, the bell says what to do. With bank details and no Stripe keys: it is sent, the button says "View payment details" and `/p` shows the bank details first.
5. **Crash.** Stop the server right after accepting, start it again: the proforma is made and sent once, at the latest about 12 minutes later (a job cut off in the middle is picked up when its 10-minute lease ends).
6. **Already there.** Make a draft first-payment proforma on the deal, then send and accept a quotation: no second proforma, and the message says to delete the draft.
7. **Later month.** Send one with the link and pay it. Send another with "Let the client pay online" off: only bank details.
8. **Open Stripe page.** Leave it open and cancel the proforma: the Stripe page has ended and `/p` says cancelled. The same with Mark as paid: `/p` says Paid.
9. **Paid by card.** Cancel and Mark as paid are not offered.
10. **Old payment.** The quotation paid during 19b still shows its payment and badge, and a new first payment for that deal is refused.
11. **Links.** Turn the link off: `/p` can't be opened and `/q` says "We will send you the payment details". A quotation token pasted after `/p#token=` can't be opened.
12. **Phone.** `/q` and `/p` at 360 px: no sideways scroll, Pay is visible without searching, IBAN copy works.

## 8. Work split

**Part A**: done. Commit it before Part B starts, so that the two parts can be reviewed apart.

**Part B**, after the developer has seen Part A

1. `db-schema`: migration B1 (3.3) and the schema. B2 is written later, in step 5.
2. In parallel, against sections 4 to 6:
   - `backend-api`, in this order, with all specs green after each: (a) `online-payments` with two kinds and the first-payment group; (b) `issue` and `makeWithin` with `ProformaActor`; (c) proforma links, public API and subject; (d) `sentToContactIds`, the port, the job and the accepting transaction; (e) removing payment from quotations. (e) comes last, so `/q` never loses payment before the new way works.
   - `frontend-ui`: types and slices, `/p`, the `/q` step, staff screens, then the removals.
3. `test-writer`: the specs of section 7. One `invariant-reviewer` pass over locks, the group rules, the public surface and what is logged or audited.
4. Manual test with the developer, commit.
5. `db-schema` and `frontend-ui`: migration B2 and deleting `/q/return`, once the count in 3.4 is 0. `docs-keeper` closes the feature and corrects the texts listed in section 9.

**Rollout**

- Part A does not go live without Part B: without it a client could be asked for the first payment twice, once on `/q` and once by proforma.
- B1 only adds and loosens, so the 19b server keeps working while it is applied. Going back to older code is safe only until the first automatic proforma or the first proforma payment exists.
- The dev database is shared. Two servers on it are safe, because of the lease, but each has its own storage folder: a proforma made by one server has its PDF there only.

## 9. Open questions

### Open questions for the developer

None. D4 answers what was open.

### Answered (2026-12-21)

1. **May staff change the amount of the first proforma after the client accepts?** No. It asks for exactly what the client accepted. Later months can be changed freely.
2. **Can staff mark a proforma as paid by bank transfer now, before billing is built?** Yes: day, how and a reference, for Admins unless others are given the right. Billing (22) turns these marks into payment records.
3. **Are later months made and sent by hand for now?** Yes, until 21 and 22.
4. **Part payments?** Not in this feature; one proforma asks for the whole amount of the job or the month.
5. **Does the payment link go with the quotation or the proforma?** With the proforma, sent automatically after an online acceptance (D4). This replaces the earlier plan in which both links could take the first payment.

### Needed from the developer, not a question

- Bank details: account name, bank, IBAN, SWIFT, typed in on the Settings page. Until then an automatic proforma shows only the online payment.

### Picked here

Part A

- Number `PI-2026-0001`, restarting every year, changeable in Settings. 7 days to pay, also in Settings.
- No cover page; the quotation's logo, colours, header, footer and watermark. Title "Proforma invoice", notice "This is not a tax invoice".
- Three stored statuses. Due, Overdue and Paid are worked out, so nothing can go stale.
- No versions: cancel and make a new one.
- A quotation that is waiting for an answer blocks a proforma on that deal. Won deals can have proformas; lost and archived ones can't get new ones.
- Marking as paid needs the Billing "create" permission, because feature 22 guards payments the same way. Cancelling needs Proformas "edit".
- Bank details are their own setting, changed only with Settings "configure" (Super Admin by default).
- Overlapping months are refused by the server, not by the database. A period that starts on the 31st ends the day before the last day of the next month.

Part B

- Accepting only writes a note "make the proforma"; the proforma is made seconds later, so signing is never slowed or refused by it.
- The page and Pay now work as soon as the PDF is made, also when the email fails.
- The automatic email goes out at most once. When it is not certain that it arrived, a person is asked instead of sending it again.
- It goes to the people the quotation was emailed to, else the deal's primary contact, in the name of the person who sent the quotation.
- It is recorded as made by the system, not by a person. No entry on the deal timeline.
- The bell rings only when a person is needed, for the deal owner and the sender.
- When a first proforma already exists, no second one is made; staff are told.
- With neither bank details nor online payment, nothing is sent; a draft waits for staff.
- Quotations accepted before this feature get no automatic proforma.
- Payment on quotations stops for new payments at once. Payments already open or made are kept.
- The proforma link works until 180 days after the due date; an overdue one can still be paid.
- The address of the page is not printed in the PDF.

### Text that this plan replaces

Not edited here. `docs-keeper` corrects the context docs when Part B is done; plan 19b stays as the record of what was built, with a note at the top.

| Where | What no longer holds |
| --- | --- |
| Plan 19b: decision D1 and the answers at the top, sections 1 and 2 | The quotation link pays the first period |
| Plan 19b 3.2 | `OnlinePayment.quotationId` is required (now exactly one of quotation and proforma); `QuotationLink.allowPayment` |
| Plan 19b 4.1, 4.2, 4.4, 4.5, 4.6 | `PATCH /quotations/:id/link`, `allowPayment`, `POST /public/quotation/checkout`, `PublicPayment`, the checkout errors |
| Plan 19b 5.3, 5.4, 5.7, 5.8, 5.9 | Pay step on `/q`, checkouts closed with the quotation link, a quotation as payable subject, "whichever is paid first" |
| Plan 19b 6.1 to 6.3 and the payment part of its manual test | `startPublicCheckout`, `updateQuotationLink`, the pay panel, "Client can pay online" on quotations |
| `build-plan.md`, feature 19b (line 151) and 20 (line 157) | "the payment link goes out with the quotation"; the proforma as a second way to pay the first period |
| `project-overview.md` lines 23 to 26 and 170 | Proforma only optional; "Paying an accepted quotation online" |
| `architecture.md` lines 22, 201, 202 | "Paying accepted quotations"; `POST /public/quotation/checkout`; `POST /quotations/:id/proforma` |
| `code-standards.md` line 229, `library-docs.md` line 64 onward | "Checkout for online quotation payments" |
| `progress-tracker.md` lines 43 and 65 | The quotation's link pays the first billing period |
| `ui-registry.md`, PaymentStatusBadge, OnlinePaymentList, PayPanel and usePaymentCheck | Files, texts and place of use |
| `CLAUDE.md`, row "E-signature on quotations" | "manual payment link after acceptance" |

### Conflicts in the docs

None blocks the build. Proposed rows for the table in `CLAUDE.md`, for the developer or orchestrator to add:

| Docs say | Use |
| --- | --- |
| Plan 19b, build-plan 19b: the payment link goes with the quotation | Plan 20 D4: it goes with the proforma, which is made and sent automatically after an online acceptance. Quotations take no new payments (developer decision, 2026-12-21) |
| db-schema `ProformaInvoice` has `billingCycleId` and status `CONVERTED` | Plan 20: neither now. `purpose` and `periodStart`/`periodEnd` say what it charges; 22 adds `billingCycleId` and links existing rows |
| architecture: `POST /quotations/:id/proforma` | Plan 20: `POST /deals/:dealId/proformas`; the server uses the deal's accepted quotation as the source |
| db-schema / project-overview: bank details in `COMPANY_PROFILE` | Plan 20: own setting `COMPANY_BANK`, edited in Settings > Company |
| db-schema `DOCUMENT_NUMBERING` setting | Numbering lives in the `QUOTATIONS` and `PROFORMAS` settings |
| architecture: proformas are listed under `/billing`, templates under `/settings/templates` | Plan 20: `/proformas`; no proforma templates, the look follows the quotation template |
| Plan 19b: `OnlinePayment.quotationId` is required | Plan 20: exactly one of `quotationId` and `proformaId` |
