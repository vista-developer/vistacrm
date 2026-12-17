-- Junk needs a reason too. Leads marked junk before reasons existed were "spam, fake details or a wrong number".
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_unqualified_reason";
UPDATE "Lead" SET "unqualifiedReason" = 'INVALID_DETAILS' WHERE "status" = 'JUNK' AND "unqualifiedReason" IS NULL;
ALTER TABLE "Lead"
  ADD CONSTRAINT "Lead_unqualified_reason" CHECK (("status" IN ('UNQUALIFIED', 'JUNK')) = ("unqualifiedReason" IS NOT NULL));
