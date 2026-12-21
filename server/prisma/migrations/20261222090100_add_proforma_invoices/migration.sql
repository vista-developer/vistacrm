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
