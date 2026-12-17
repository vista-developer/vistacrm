-- Activities on deals, and one home per activity.
ALTER TABLE "Activity" ADD COLUMN "dealId" UUID;
ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Activity_dealId_occurredAt_idx" ON "Activity"("dealId", "occurredAt");

-- One home: the lead (a conversion adds company and contact links to it), else exactly one other record.
ALTER TABLE "Activity"
  DROP CONSTRAINT "Activity_has_link",
  ADD CONSTRAINT "Activity_one_home" CHECK (
    CASE WHEN "leadId" IS NOT NULL THEN "dealId" IS NULL
         ELSE num_nonnulls("accountId", "contactId", "dealId") = 1 END),
  DROP CONSTRAINT "Activity_note_has_body",
  ADD CONSTRAINT "Activity_has_body" CHECK (btrim(coalesce("body", '')) <> ''),
  ADD CONSTRAINT "Activity_subject_type" CHECK ("subject" IS NULL OR "type" IN ('MEETING', 'EMAIL'));
