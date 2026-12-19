-- Tightens the freeze triggers from 20261219090000_add_quotations (CREATE OR REPLACE, no table change).
--   1. A line of a non-draft quotation can no longer be moved to another quotation: on UPDATE the
--      parent of the OLD row is checked as well as the parent of the NEW row.
--   2. A non-draft quotation cannot change companyId, createdById or revisedFromId.
--   3. Once ACCEPTED, REJECTED, EXPIRED or SUPERSEDED, decidedAt, decidedById and decisionNote are fixed.
-- Unchanged: SENT -> ACCEPTED | REJECTED | EXPIRED | SUPERSEDED with their own columns, and a
-- DRAFT's lines may still be updated in place.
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
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."discountTotal" IS DISTINCT FROM OLD."discountTotal"
    OR NEW."vatAmount" IS DISTINCT FROM OLD."vatAmount" OR NEW."total" IS DISTINCT FROM OLD."total"
    OR NEW."sentAt" IS DISTINCT FROM OLD."sentAt" OR NEW."sentById" IS DISTINCT FROM OLD."sentById"
    OR NEW."sentByEmail" IS DISTINCT FROM OLD."sentByEmail"
    OR NEW."pdfStorageKey" IS DISTINCT FROM OLD."pdfStorageKey"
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

CREATE OR REPLACE FUNCTION "quotation_item_frozen"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s "QuotationStatus";
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status" INTO s FROM "Quotation" WHERE "id" = OLD."quotationId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation lines are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    s := NULL;
    SELECT "status" INTO s FROM "Quotation" WHERE "id" = NEW."quotationId";
    IF s IS NOT NULL AND s <> 'DRAFT' THEN
      RAISE EXCEPTION 'quotation lines are frozen' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
