-- Quotation templates (feature 19a): BrandImage, QuotationTemplate, QuotationImage, the new Quotation
-- columns, then the raw SQL Prisma cannot express (CHECKs, partial unique index, triggers).
-- The two AuditEntity values are added here but not used in this migration.
-- CreateEnum
CREATE TYPE "BrandImageKind" AS ENUM ('LOGO', 'COVER', 'WATERMARK', 'CLIENT_LOGOS', 'FOOTER_STRIP', 'QR_CODE');

-- CreateEnum
CREATE TYPE "QuotationPricingStyle" AS ENUM ('SIMPLE', 'DETAILED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditEntity" ADD VALUE 'QUOTATION_TEMPLATE';
ALTER TYPE "AuditEntity" ADD VALUE 'BRAND_IMAGE';

-- AlterTable
ALTER TABLE "Quotation" ADD COLUMN     "content" JSONB,
ADD COLUMN     "htmlStorageKey" TEXT,
ADD COLUMN     "templateId" UUID;

-- CreateTable
CREATE TABLE "BrandImage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "kind" "BrandImageKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "name" TEXT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationTemplate" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "numberPrefix" TEXT,
    "primaryColor" CHAR(7) NOT NULL,
    "accentColor" CHAR(7) NOT NULL,
    "pricingStyle" "QuotationPricingStyle" NOT NULL DEFAULT 'SIMPLE',
    "content" JSONB NOT NULL,
    "coverImageId" UUID,
    "watermarkImageId" UUID,
    "clientLogosImageId" UUID,
    "footerStripImageId" UUID,
    "qrCodeImageId" UUID,
    "archivedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "QuotationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationImage" (
    "quotationId" UUID NOT NULL,
    "slot" "BrandImageKind" NOT NULL,
    "brandImageId" UUID NOT NULL,
    "companyId" UUID NOT NULL,

    CONSTRAINT "QuotationImage_pkey" PRIMARY KEY ("quotationId","slot")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandImage_storageKey_key" ON "BrandImage"("storageKey");

-- CreateIndex
CREATE INDEX "BrandImage_companyId_kind_createdAt_idx" ON "BrandImage"("companyId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "BrandImage_createdById_idx" ON "BrandImage"("createdById");

-- CreateIndex
CREATE INDEX "QuotationTemplate_companyId_archivedAt_idx" ON "QuotationTemplate"("companyId", "archivedAt");

-- CreateIndex
CREATE INDEX "QuotationTemplate_coverImageId_idx" ON "QuotationTemplate"("coverImageId");

-- CreateIndex
CREATE INDEX "QuotationTemplate_watermarkImageId_idx" ON "QuotationTemplate"("watermarkImageId");

-- CreateIndex
CREATE INDEX "QuotationTemplate_clientLogosImageId_idx" ON "QuotationTemplate"("clientLogosImageId");

-- CreateIndex
CREATE INDEX "QuotationTemplate_footerStripImageId_idx" ON "QuotationTemplate"("footerStripImageId");

-- CreateIndex
CREATE INDEX "QuotationTemplate_qrCodeImageId_idx" ON "QuotationTemplate"("qrCodeImageId");

-- CreateIndex
CREATE INDEX "QuotationTemplate_createdById_idx" ON "QuotationTemplate"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationTemplate_companyId_normalizedName_key" ON "QuotationTemplate"("companyId", "normalizedName");

-- CreateIndex
CREATE INDEX "QuotationImage_brandImageId_idx" ON "QuotationImage"("brandImageId");

-- CreateIndex
CREATE INDEX "QuotationImage_companyId_idx" ON "QuotationImage"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_htmlStorageKey_key" ON "Quotation"("htmlStorageKey");

-- CreateIndex
CREATE INDEX "Quotation_templateId_idx" ON "Quotation"("templateId");

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "QuotationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandImage" ADD CONSTRAINT "BrandImage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandImage" ADD CONSTRAINT "BrandImage_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_coverImageId_fkey" FOREIGN KEY ("coverImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_watermarkImageId_fkey" FOREIGN KEY ("watermarkImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_clientLogosImageId_fkey" FOREIGN KEY ("clientLogosImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_footerStripImageId_fkey" FOREIGN KEY ("footerStripImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationTemplate" ADD CONSTRAINT "QuotationTemplate_qrCodeImageId_fkey" FOREIGN KEY ("qrCodeImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationImage" ADD CONSTRAINT "QuotationImage_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationImage" ADD CONSTRAINT "QuotationImage_brandImageId_fkey" FOREIGN KEY ("brandImageId") REFERENCES "BrandImage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationImage" ADD CONSTRAINT "QuotationImage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Raw SQL: CHECK constraints, partial unique indexes and triggers Prisma cannot express.
ALTER TABLE "BrandImage"
  ADD CONSTRAINT "BrandImage_content_type" CHECK ("contentType" IN ('image/png', 'image/jpeg')),
  ADD CONSTRAINT "BrandImage_size" CHECK ("byteSize" BETWEEN 1 AND 5242880),
  ADD CONSTRAINT "BrandImage_dimensions" CHECK ("width" BETWEEN 1 AND 6000 AND "height" BETWEEN 1 AND 6000),
  ADD CONSTRAINT "BrandImage_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "BrandImage_name" CHECK (btrim("name") <> '' AND char_length("name") <= 120);

ALTER TABLE "QuotationTemplate"
  ADD CONSTRAINT "QuotationTemplate_name" CHECK (btrim("name") <> '' AND char_length("name") <= 100),
  ADD CONSTRAINT "QuotationTemplate_description" CHECK ("description" IS NULL OR char_length("description") <= 300),
  ADD CONSTRAINT "QuotationTemplate_prefix" CHECK ("numberPrefix" IS NULL OR "numberPrefix" ~ '^[A-Z0-9]{1,10}$'),
  ADD CONSTRAINT "QuotationTemplate_colors" CHECK ("primaryColor" ~ '^#[0-9A-F]{6}$' AND "accentColor" ~ '^#[0-9A-F]{6}$'),
  ADD CONSTRAINT "QuotationTemplate_default_active" CHECK (NOT ("isDefault" AND "archivedAt" IS NOT NULL)),
  ADD CONSTRAINT "QuotationTemplate_content" CHECK (
    jsonb_typeof("content") = 'object' AND jsonb_typeof("content"->'sections') = 'array'
    AND octet_length("content"::text) <= 90000);
CREATE UNIQUE INDEX "QuotationTemplate_one_default" ON "QuotationTemplate"("companyId") WHERE "isDefault";

ALTER TABLE "Quotation"
  ADD CONSTRAINT "Quotation_content_shape" CHECK (
    "content" IS NULL OR (jsonb_typeof("content") = 'object' AND octet_length("content"::text) <= 120000)),
  ADD CONSTRAINT "Quotation_content_or_terms" CHECK ("content" IS NULL OR "terms" IS NULL),
  ADD CONSTRAINT "Quotation_html" CHECK (
    "htmlStorageKey" IS NULL OR ("status" <> 'DRAFT' AND "content" IS NOT NULL));

-- Numbers may now contain "/" and "." and be up to 40 characters (VAT/2026/12/203).
ALTER TABLE "Quotation" DROP CONSTRAINT "Quotation_number",
  ADD CONSTRAINT "Quotation_number" CHECK ("number" ~ '^[A-Z0-9][A-Z0-9/.-]{0,39}$');
-- Counters per year ("2026"), per month ("2026-12") or never reset ("").
ALTER TABLE "NumberSequence" DROP CONSTRAINT "NumberSequence_period",
  ADD CONSTRAINT "NumberSequence_period" CHECK ("period" = '' OR "period" ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$');

-- Freeze triggers. quotation_frozen from 20261219100000_tighten_quotation_freeze, with "templateId",
-- "content" and "htmlStorageKey" added to the frozen columns of a non-draft row. They are therefore
-- set only in the DRAFT -> SENT update, as "pdfStorageKey" already is.
CREATE OR REPLACE FUNCTION "quotation_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" <> 'DRAFT' AND (
       NEW."dealId" IS DISTINCT FROM OLD."dealId" OR NEW."number" IS DISTINCT FROM OLD."number"
    OR NEW."companyId" IS DISTINCT FROM OLD."companyId"
    OR NEW."createdById" IS DISTINCT FROM OLD."createdById"
    OR NEW."revisedFromId" IS DISTINCT FROM OLD."revisedFromId"
    OR NEW."version" IS DISTINCT FROM OLD."version" OR NEW."currency" IS DISTINCT FROM OLD."currency"
    OR NEW."billingInterval" IS DISTINCT FROM OLD."billingInterval"
    OR NEW."validUntil" IS DISTINCT FROM OLD."validUntil" OR NEW."attentionName" IS DISTINCT FROM OLD."attentionName"
    OR NEW."terms" IS DISTINCT FROM OLD."terms" OR NEW."vatRate" IS DISTINCT FROM OLD."vatRate"
    OR NEW."templateId" IS DISTINCT FROM OLD."templateId"
    OR NEW."content" IS DISTINCT FROM OLD."content"
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."discountTotal" IS DISTINCT FROM OLD."discountTotal"
    OR NEW."vatAmount" IS DISTINCT FROM OLD."vatAmount" OR NEW."total" IS DISTINCT FROM OLD."total"
    OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt" OR NEW."sentById" IS DISTINCT FROM OLD."sentById"
    OR NEW."sentByEmail" IS DISTINCT FROM OLD."sentByEmail"
    OR NEW."pdfStorageKey" IS DISTINCT FROM OLD."pdfStorageKey"
    OR NEW."htmlStorageKey" IS DISTINCT FROM OLD."htmlStorageKey"
    OR NEW."status" = 'DRAFT'
    OR (OLD."status" <> 'SENT' AND NEW."status" IS DISTINCT FROM OLD."status")
    OR (OLD."status" IN ('ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED') AND (
         NEW."decidedAt" IS DISTINCT FROM OLD."decidedAt"
      OR NEW."decidedById" IS DISTINCT FROM OLD."decidedById"
      OR NEW."decisionNote" IS DISTINCT FROM OLD."decisionNote"))
  ) THEN
    RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- The images of a non-draft quotation never change. Same shape as quotation_item_frozen: the parent
-- of the OLD row and of the NEW row are both checked; a parent that is gone (a draft being deleted,
-- images cascading) finds no row and the change is allowed.
CREATE FUNCTION "quotation_image_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s "QuotationStatus";
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status" INTO s FROM "Quotation" WHERE "id" = OLD."quotationId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation images are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    s := NULL;
    SELECT "status" INTO s FROM "Quotation" WHERE "id" = NEW."quotationId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation images are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "QuotationImage_frozen" BEFORE INSERT OR UPDATE OR DELETE ON "QuotationImage"
  FOR EACH ROW EXECUTE FUNCTION "quotation_image_frozen"();
