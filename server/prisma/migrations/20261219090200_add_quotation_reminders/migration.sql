-- ReminderEvent gets a quotation link; the two default quotation reminder rules for every existing company.
-- Hand-written. Raw SQL: the one-subject CHECK and the rule backfill.

-- AlterTable
ALTER TABLE "ReminderEvent" ADD COLUMN     "quotationId" UUID;

-- CreateIndex
CREATE INDEX "ReminderEvent_quotationId_status_idx" ON "ReminderEvent"("quotationId", "status");

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Raw SQL: a reminder event now links to exactly one of a follow-up or a quotation.
ALTER TABLE "ReminderEvent" DROP CONSTRAINT "ReminderEvent_one_subject";
ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (num_nonnulls("followUpId", "quotationId") = 1);

-- Default quotation reminders for every existing company. Inserted once, here only (a company
-- created later gets them from the seed), so a deleted default stays deleted. A company that
-- already has a rule of a subject (never true on first run) is left alone.
INSERT INTO "ReminderRule"
  ("id", "companyId", "subject", "timing", "offsetDays", "sendTime", "minutesBefore",
   "channels", "recipientRoles", "grouped", "isActive", "version", "plannedVersion", "updatedAt")
SELECT gen_random_uuid(), c."id", d."subject"::"ReminderSubject", 'DAY_AT_TIME'::"ReminderTiming", d."offsetDays", '08:30',
       NULL, ARRAY['IN_APP','EMAIL']::"ReminderChannel"[], ARRAY['OWNER']::"ReminderRecipientRole"[],
       true, true, 1, 0, CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (VALUES
  ('QUOTATION_EXPIRY',      -2),
  ('QUOTATION_NO_RESPONSE',  3)
) AS d("subject", "offsetDays")
WHERE NOT EXISTS (
  SELECT 1 FROM "ReminderRule" r WHERE r."companyId" = c."id" AND r."subject" = d."subject"::"ReminderSubject");
