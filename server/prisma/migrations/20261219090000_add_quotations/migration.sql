-- Quotations: versions of a deal's quotation, their lines and the per-year document number counter.
-- Hand-written, applied with migrate deploy. Raw SQL: CHECKs, the two partial unique indexes and the
-- immutability triggers.

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('QUOTATION');

-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'QUOTATION';

-- CreateTable
CREATE TABLE "NumberSequence" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "type" "DocumentType" NOT NULL,
    "period" TEXT NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NumberSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL,
    "billingInterval" "BillingInterval" NOT NULL,
    "validUntil" DATE NOT NULL,
    "attentionName" TEXT,
    "terms" TEXT,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discountTotal" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "revisedFromId" UUID,
    "createdById" UUID NOT NULL,
    "sendStartedAt" TIMESTAMPTZ(3),
    "sentAt" TIMESTAMPTZ(3),
    "sentById" UUID,
    "sentByEmail" BOOLEAN,
    "pdfStorageKey" TEXT,
    "decidedAt" TIMESTAMPTZ(3),
    "decidedById" UUID,
    "decisionNote" TEXT,
    "expiredAt" TIMESTAMPTZ(3),
    "supersededAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationItem" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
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
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NumberSequence_companyId_type_period_key" ON "NumberSequence"("companyId", "type", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_revisedFromId_key" ON "Quotation"("revisedFromId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_pdfStorageKey_key" ON "Quotation"("pdfStorageKey");

-- CreateIndex
CREATE INDEX "Quotation_companyId_status_validUntil_idx" ON "Quotation"("companyId", "status", "validUntil");

-- CreateIndex
CREATE INDEX "Quotation_companyId_createdAt_idx" ON "Quotation"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "Quotation_updatedAt_idx" ON "Quotation"("updatedAt");

-- CreateIndex
CREATE INDEX "Quotation_createdById_idx" ON "Quotation"("createdById");

-- CreateIndex
CREATE INDEX "Quotation_sentById_idx" ON "Quotation"("sentById");

-- CreateIndex
CREATE INDEX "Quotation_decidedById_idx" ON "Quotation"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_dealId_version_key" ON "Quotation"("dealId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_companyId_number_version_key" ON "Quotation"("companyId", "number", "version");

-- CreateIndex
CREATE INDEX "QuotationItem_serviceId_idx" ON "QuotationItem"("serviceId");

-- CreateIndex
CREATE INDEX "QuotationItem_packageId_idx" ON "QuotationItem"("packageId");

-- CreateIndex
CREATE INDEX "QuotationItem_companyId_idx" ON "QuotationItem"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationItem_quotationId_position_key" ON "QuotationItem"("quotationId", "position");

-- AddForeignKey
ALTER TABLE "NumberSequence" ADD CONSTRAINT "NumberSequence_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_revisedFromId_fkey" FOREIGN KEY ("revisedFromId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationItem" ADD CONSTRAINT "QuotationItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints, partial unique indexes and triggers Prisma cannot express.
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
-- Allowed on a non-draft row: SENT -> ACCEPTED | REJECTED | EXPIRED | SUPERSEDED with their own
-- columns (decided*, expiredAt, supersededAt, decisionNote, updatedAt). Nothing leaves the other end
-- states, nothing returns to DRAFT, and only a DRAFT can be deleted.
CREATE FUNCTION "quotation_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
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
  RETURN NEW;
END $$;
CREATE TRIGGER "Quotation_frozen" BEFORE UPDATE OR DELETE ON "Quotation"
  FOR EACH ROW EXECUTE FUNCTION "quotation_frozen"();

-- Lines of a non-draft quotation never change. When the parent is already gone (a draft deleted,
-- items cascading) the lookup finds no row and the change is allowed.
CREATE FUNCTION "quotation_item_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s "QuotationStatus";
  q uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN q := OLD."quotationId"; ELSE q := NEW."quotationId"; END IF;
  SELECT "status" INTO s FROM "Quotation" WHERE "id" = q;
  IF s IS NOT NULL AND s <> 'DRAFT' THEN
    RAISE EXCEPTION 'quotation lines are frozen' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "QuotationItem_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "QuotationItem"
  FOR EACH ROW EXECUTE FUNCTION "quotation_item_frozen"();
