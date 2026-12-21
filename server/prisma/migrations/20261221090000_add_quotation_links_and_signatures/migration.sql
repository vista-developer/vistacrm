-- Online quotation links and signatures (feature 19b, plan section 3.1).
-- Hand-written; applied with migrate deploy.

-- CreateEnum
CREATE TYPE "QuotationDecisionChannel" AS ENUM ('STAFF', 'ONLINE');

-- AlterEnum. The new value is not used in this migration (PostgreSQL forbids that in the same transaction).
ALTER TYPE "NotificationKind" ADD VALUE 'QUOTATION_ACCEPTED';

-- A deal moved by the client accepting online has no user behind the stage change.
ALTER TABLE "DealStageHistory" ALTER COLUMN "changedById" DROP NOT NULL;

-- Backfill before the CHECK is replaced. The old quotation_frozen trigger does not compare this column
-- and updatedAt is set by Prisma, not by the database, so the reminder change feed is not disturbed.
ALTER TABLE "Quotation" ADD COLUMN "decidedVia" "QuotationDecisionChannel";
UPDATE "Quotation" SET "decidedVia" = 'STAFF' WHERE "decidedAt" IS NOT NULL;

-- Quotation_status_fields: same text as in 20261219090000, with the decidedAt/decidedById line replaced by
-- the decidedVia rules. Every nullable comparison carries its own IS NOT NULL.
ALTER TABLE "Quotation" DROP CONSTRAINT "Quotation_status_fields",
  ADD CONSTRAINT "Quotation_status_fields" CHECK (
    (("status" = 'DRAFT') = ("sentAt" IS NULL))
    AND (("status" = 'DRAFT') = ("pdfStorageKey" IS NULL))
    AND (("sentAt" IS NULL) = ("sentById" IS NULL) AND ("sentAt" IS NULL) = ("sentByEmail" IS NULL))
    AND (("status" IN ('ACCEPTED', 'REJECTED')) = ("decidedAt" IS NOT NULL))
    AND (("decidedAt" IS NULL) = ("decidedVia" IS NULL))
    AND (("decidedById" IS NOT NULL) = ("decidedVia" IS NOT NULL AND "decidedVia" = 'STAFF'))
    AND ("decidedVia" IS NULL OR "decidedVia" <> 'ONLINE' OR "status" = 'ACCEPTED')
    AND (("status" = 'EXPIRED') = ("expiredAt" IS NOT NULL))
    AND (("status" = 'SUPERSEDED') = ("supersededAt" IS NOT NULL))
    AND ("status" = 'DRAFT' OR "sendStartedAt" IS NULL));

-- quotation_frozen: same text as in 20261219120000, with "decidedVia" added to the columns fixed once a
-- version is in an end state.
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
      OR NEW."decidedVia" IS DISTINCT FROM OLD."decidedVia"
      OR NEW."decidedById" IS DISTINCT FROM OLD."decidedById"
      OR NEW."decisionNote" IS DISTINCT FROM OLD."decisionNote"))
  ) THEN
    RAISE EXCEPTION 'quotation % is not a draft', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- CreateTable
CREATE TABLE "QuotationLink" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstOpenedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,

    CONSTRAINT "QuotationLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationSignature" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "linkId" UUID NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerJobTitle" TEXT,
    "strokes" JSONB NOT NULL,
    "statement" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "pdfSha256" TEXT NOT NULL,
    "htmlSha256" TEXT NOT NULL,
    "signedAt" TIMESTAMPTZ(3) NOT NULL,
    "signedPdfStorageKey" TEXT,

    CONSTRAINT "QuotationSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationSignedFile" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuotationSignedFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuotationLink_quotationId_idx" ON "QuotationLink"("quotationId");

-- CreateIndex
CREATE INDEX "QuotationLink_companyId_idx" ON "QuotationLink"("companyId");

-- CreateIndex
CREATE INDEX "QuotationLink_createdById_idx" ON "QuotationLink"("createdById");

-- CreateIndex
CREATE INDEX "QuotationLink_revokedById_idx" ON "QuotationLink"("revokedById");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationSignature_quotationId_key" ON "QuotationSignature"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationSignature_signedPdfStorageKey_key" ON "QuotationSignature"("signedPdfStorageKey");

-- CreateIndex
CREATE INDEX "QuotationSignature_companyId_idx" ON "QuotationSignature"("companyId");

-- CreateIndex
CREATE INDEX "QuotationSignature_linkId_idx" ON "QuotationSignature"("linkId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationSignedFile_quotationId_key" ON "QuotationSignedFile"("quotationId");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationSignedFile_storageKey_key" ON "QuotationSignedFile"("storageKey");

-- CreateIndex
CREATE INDEX "QuotationSignedFile_companyId_idx" ON "QuotationSignedFile"("companyId");

-- CreateIndex
CREATE INDEX "QuotationSignedFile_uploadedById_idx" ON "QuotationSignedFile"("uploadedById");

-- AddForeignKey
ALTER TABLE "QuotationLink" ADD CONSTRAINT "QuotationLink_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLink" ADD CONSTRAINT "QuotationLink_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLink" ADD CONSTRAINT "QuotationLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLink" ADD CONSTRAINT "QuotationLink_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignature" ADD CONSTRAINT "QuotationSignature_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignature" ADD CONSTRAINT "QuotationSignature_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignature" ADD CONSTRAINT "QuotationSignature_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "QuotationLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignedFile" ADD CONSTRAINT "QuotationSignedFile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignedFile" ADD CONSTRAINT "QuotationSignedFile_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationSignedFile" ADD CONSTRAINT "QuotationSignedFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One active (not revoked) link per quotation.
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

-- A signature is evidence: never deleted, never changed. The only allowed update sets
-- "signedPdfStorageKey" once, from NULL to a value.
CREATE FUNCTION "quotation_signature_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'quotation signatures cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."signedPdfStorageKey" IS NOT NULL
     OR NEW."signedPdfStorageKey" IS NULL
     OR (to_jsonb(NEW) - 'signedPdfStorageKey') IS DISTINCT FROM (to_jsonb(OLD) - 'signedPdfStorageKey') THEN
    RAISE EXCEPTION 'quotation signatures are frozen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "QuotationSignature_frozen" BEFORE UPDATE OR DELETE ON "QuotationSignature"
  FOR EACH ROW EXECUTE FUNCTION "quotation_signature_frozen"();
