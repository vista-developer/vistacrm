-- Service reminders (plan 25, part A): the service filter on rules, the service-work link on events,
-- the CHECK changes and the four default rules. Hand-written.

-- AlterTable
ALTER TABLE "ReminderRule" ADD COLUMN "serviceIds" UUID[] DEFAULT ARRAY[]::UUID[];
ALTER TABLE "ReminderEvent" ADD COLUMN "serviceCycleId" UUID;

-- CreateIndex
CREATE INDEX "ReminderEvent_serviceCycleId_status_idx" ON "ReminderEvent"("serviceCycleId", "status");

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_serviceCycleId_fkey" FOREIGN KEY ("serviceCycleId") REFERENCES "ServiceCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Raw SQL: exactly one subject link, now four.
ALTER TABLE "ReminderEvent" DROP CONSTRAINT "ReminderEvent_one_subject";
ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (
    num_nonnulls("followUpId", "quotationId", "billingCycleId", "serviceCycleId") = 1);

-- Raw SQL: day-list timing is for the payment and service subjects only (and they must use it).
ALTER TABLE "ReminderRule" DROP CONSTRAINT "ReminderRule_payment_timing";
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_day_list_timing" CHECK (
    ("subject" IN ('PAYMENT_DUE', 'PAYMENT_OVERDUE', 'SERVICE_DUE', 'SERVICE_OVERDUE'))
    = ("timing" IN ('DAYS_AT_TIME', 'DAILY'))),
  ADD CONSTRAINT "ReminderRule_service_offsets" CHECK (
    CASE
      WHEN "subject" = 'SERVICE_DUE' THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" BETWEEN -30 AND 0
          ELSE -30 <= ALL("offsetDaysList") AND 0 >= ALL("offsetDaysList")
        END
      WHEN "subject" = 'SERVICE_OVERDUE' THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" BETWEEN 1 AND 30
          ELSE 1 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        END
      ELSE true
    END),
  -- Explicit IS NOT NULL: a NULL CHECK passes (plan 23, third migration).
  ADD CONSTRAINT "ReminderRule_service_filter" CHECK (
    "serviceIds" IS NOT NULL AND cardinality("serviceIds") <= 20
    AND (cardinality("serviceIds") = 0 OR "subject" IN ('SERVICE_DUE', 'SERVICE_OVERDUE')));

-- Default service rules for every existing company. Inserted once, here (a new company gets them
-- from seedReminderRules), so a deleted default stays deleted.
INSERT INTO "ReminderRule"
  ("id", "companyId", "subject", "timing", "offsetDays", "offsetDaysList", "sendTime", "minutesBefore",
   "channels", "recipientRoles", "grouped", "isActive", "version", "plannedVersion", "updatedAt")
SELECT gen_random_uuid(), c."id", d."subject"::"ReminderSubject", 'DAYS_AT_TIME'::"ReminderTiming", NULL,
       d."days", '08:30', NULL, ARRAY['IN_APP','EMAIL']::"ReminderChannel"[],
       d."roles"::"ReminderRecipientRole"[], true, true, 1, 0, CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (VALUES
  ('SERVICE_DUE',     ARRAY[-7, -3, 0], ARRAY['ASSIGNEE']),
  ('SERVICE_OVERDUE', ARRAY[1, 3, 7],   ARRAY['ASSIGNEE']),
  ('SERVICE_OVERDUE', ARRAY[3],         ARRAY['REPORTING_MANAGER']),
  ('SERVICE_OVERDUE', ARRAY[7],         ARRAY['ADMINS'])
) AS d("subject", "days", "roles")
WHERE NOT EXISTS (
  SELECT 1 FROM "ReminderRule" r WHERE r."companyId" = c."id"
    AND r."subject" IN ('SERVICE_DUE', 'SERVICE_OVERDUE'));
