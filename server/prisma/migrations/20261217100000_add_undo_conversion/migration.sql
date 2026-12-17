-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "conversionCreatedAccount" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "conversionCreatedContact" BOOLEAN NOT NULL DEFAULT false;



-- a. The not-converted branch also requires both created flags to be false. Everything else is as before.
ALTER TABLE "Lead"
  DROP CONSTRAINT "Lead_conversion_targets",
  ADD CONSTRAINT "Lead_conversion_targets" CHECK (
    ("status" = 'CONVERTED' AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId") = 3)
    OR ("status" <> 'CONVERTED'
      AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId", "convertedDealId") = 0
      AND NOT "conversionCreatedAccount" AND NOT "conversionCreatedContact"));

-- b. Backfill: AuditLog rows are never updated, so xmin is the inserting transaction. A record counts as created
-- by the conversion only when its created row shares that transaction with lead.converted (same actor, record,
-- at most 4 rows in the transaction, within 30 seconds). Anything not proven stays false (never deleted).
WITH conv AS (
  SELECT DISTINCT ON (c."entityId") c."entityId" AS lead_id, c."companyId", c."actorId",
         c."createdAt", c."after", c.xmin::text AS tx
  FROM "AuditLog" c WHERE c."action" = 'lead.converted'
  ORDER BY c."entityId", c."createdAt" DESC
), own AS (
  SELECT conv.* FROM conv
  WHERE (SELECT count(*) FROM "AuditLog" x WHERE x.xmin::text = conv.tx) <= 4
)
UPDATE "Lead" l SET
  "conversionCreatedAccount" = coalesce(own."after"->>'accountId' = l."convertedAccountId"::text, false) AND EXISTS (
    SELECT 1 FROM "AuditLog" a WHERE a."action" = 'account.created'
      AND a."entityId" = l."convertedAccountId" AND a."companyId" = l."companyId"
      AND a."actorId" = own."actorId" AND a.xmin::text = own.tx
      AND a."createdAt" BETWEEN own."createdAt" - interval '30 seconds' AND own."createdAt" + interval '1 second'),
  "conversionCreatedContact" = coalesce(own."after"->>'contactId' = l."convertedContactId"::text, false) AND EXISTS (
    SELECT 1 FROM "AuditLog" a WHERE a."action" = 'contact.created'
      AND a."entityId" = l."convertedContactId" AND a."companyId" = l."companyId"
      AND a."actorId" = own."actorId" AND a.xmin::text = own.tx
      AND a."createdAt" BETWEEN own."createdAt" - interval '30 seconds' AND own."createdAt" + interval '1 second')
FROM own
WHERE l."id" = own.lead_id AND l."companyId" = own."companyId" AND l."status" = 'CONVERTED';

-- c. DealStageHistory stays append-only. The only DELETE allowed is for the one deal named by the
-- transaction-local setting vista.deleting_deal_id (set_config(..., true)); UPDATE and TRUNCATE stay refused.
CREATE OR REPLACE FUNCTION "deal_stage_history_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Nested on purpose: OLD does not exist for TRUNCATE.
  IF TG_OP = 'DELETE' THEN
    IF current_setting('vista.deleting_deal_id', true) = OLD."dealId"::text THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'DealStageHistory is append-only';
END;
$$;
