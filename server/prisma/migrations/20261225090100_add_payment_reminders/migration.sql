-- Payment reminders (plan 23): rule day lists, client-contact and billing-period links on events,
-- the automatic later-period proforma table, and the four default rules.
-- Hand-written. Raw SQL: CHECKs, the one-client-schedule partial index and the rule backfill.

-- AlterTable
ALTER TABLE "ReminderRule" ADD COLUMN "offsetDaysList" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "ReminderEvent"
  ALTER COLUMN "recipientId" DROP NOT NULL,
  ADD COLUMN "contactId" UUID,
  ADD COLUMN "billingCycleId" UUID,
  ADD COLUMN "sendStartedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "AutoPeriodProforma" (
    "billingCycleId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "status" "AutoProformaStatus" NOT NULL DEFAULT 'PENDING',
    "reason" "AutoProformaReason",
    "proformaId" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMPTZ(3) NOT NULL,
    "leaseId" UUID,
    "leasedUntil" TIMESTAMPTZ(3),
    "emailStartedAt" TIMESTAMPTZ(3),
    "emailedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AutoPeriodProforma_pkey" PRIMARY KEY ("billingCycleId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AutoPeriodProforma_proformaId_key" ON "AutoPeriodProforma"("proformaId");
CREATE INDEX "AutoPeriodProforma_dealId_idx" ON "AutoPeriodProforma"("dealId");
CREATE INDEX "AutoPeriodProforma_companyId_idx" ON "AutoPeriodProforma"("companyId");
CREATE INDEX "AutoPeriodProforma_status_runAfter_idx" ON "AutoPeriodProforma"("status", "runAfter");
CREATE INDEX "ReminderEvent_billingCycleId_status_idx" ON "ReminderEvent"("billingCycleId", "status");
CREATE INDEX "ReminderEvent_contactId_billingCycleId_idx" ON "ReminderEvent"("contactId", "billingCycleId");

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "BillingCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoPeriodProforma" ADD CONSTRAINT "AutoPeriodProforma_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "BillingCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutoPeriodProforma" ADD CONSTRAINT "AutoPeriodProforma_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AutoPeriodProforma" ADD CONSTRAINT "AutoPeriodProforma_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AutoPeriodProforma" ADD CONSTRAINT "AutoPeriodProforma_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Raw SQL: rule timing. Every branch states IS NOT NULL (a NULL CHECK passes).
ALTER TABLE "ReminderRule" DROP CONSTRAINT "ReminderRule_timing";
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_timing" CHECK (
    CASE "timing"
      WHEN 'DAY_AT_TIME' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL AND cardinality("offsetDaysList") = 0
      WHEN 'BEFORE_TIME' THEN "offsetDays" IS NULL AND "sendTime" IS NULL
        AND "minutesBefore" IS NOT NULL AND "minutesBefore" BETWEEN 5 AND 1440 AND NOT "grouped"
        AND cardinality("offsetDaysList") = 0
      WHEN 'DAYS_AT_TIME' THEN "offsetDays" IS NULL
        AND cardinality("offsetDaysList") BETWEEN 1 AND 10
        AND -30 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      WHEN 'DAILY' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND cardinality("offsetDaysList") = 0
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      ELSE false
    END);

ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_payment_timing" CHECK (
    ("subject" IN ('PAYMENT_DUE', 'PAYMENT_OVERDUE')) = ("timing" IN ('DAYS_AT_TIME', 'DAILY'))),
  ADD CONSTRAINT "ReminderRule_payment_offsets" CHECK (
    CASE
      WHEN "subject" = 'PAYMENT_DUE' AND 'CLIENT_BILLING_CONTACTS' = ANY("recipientRoles") THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" BETWEEN 0 AND 30
          ELSE 0 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        END
      WHEN "subject" = 'PAYMENT_DUE' THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" <= 0
          ELSE 0 >= ALL("offsetDaysList")
        END
      WHEN "subject" = 'PAYMENT_OVERDUE' THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" BETWEEN 1 AND 30
          ELSE 1 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        END
      ELSE true
    END),
  ADD CONSTRAINT "ReminderRule_client_only" CHECK (
    NOT ('CLIENT_BILLING_CONTACTS' = ANY("recipientRoles"))
    OR (cardinality("recipientRoles") = 1
        AND "channels" = ARRAY['EMAIL']::"ReminderChannel"[]
        AND "subject" = 'PAYMENT_DUE' AND "grouped"));

-- One client schedule per company.
CREATE UNIQUE INDEX "ReminderRule_one_client_schedule" ON "ReminderRule"("companyId")
  WHERE 'CLIENT_BILLING_CONTACTS' = ANY("recipientRoles");

-- Raw SQL: reminder events.
ALTER TABLE "ReminderEvent" DROP CONSTRAINT "ReminderEvent_one_subject";
ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (num_nonnulls("followUpId", "quotationId", "billingCycleId") = 1),
  ADD CONSTRAINT "ReminderEvent_one_recipient" CHECK (num_nonnulls("recipientId", "contactId") = 1),
  ADD CONSTRAINT "ReminderEvent_contact_email" CHECK ("contactId" IS NULL OR "channel" = 'EMAIL'),
  ADD CONSTRAINT "ReminderEvent_send_started" CHECK ("sendStartedAt" IS NULL OR "contactId" IS NOT NULL);

-- Raw SQL: the same CHECKs as "AutoProforma", renamed. AMOUNT_DIFFERS needs attention.
ALTER TABLE "AutoPeriodProforma"
  ADD CONSTRAINT "AutoPeriodProforma_outcome" CHECK (
    ("status" = 'PENDING' AND "reason" IS NULL)
    OR ("status" = 'DONE' AND "reason" IS NULL AND "emailedAt" IS NOT NULL)
    OR ("status" = 'DONE' AND "reason" IS NOT NULL AND "reason" IN
        ('STAFF', 'ALREADY_PAID', 'ALREADY_SENT', 'ZERO_TOTAL', 'DEAL_CLOSED', 'PAID_BEFORE_EMAIL'))
    OR ("status" = 'NEEDS_ATTENTION' AND "reason" IS NOT NULL AND "reason" IN
        ('ALREADY_DRAFT', 'NO_WAY_TO_PAY', 'NUMBERING', 'MAKE_FAILED', 'NO_RECIPIENT',
         'MAIL_OFF', 'MAIL_FAILED', 'MAIL_UNKNOWN', 'AMOUNT_DIFFERS'))),
  ADD CONSTRAINT "AutoPeriodProforma_lease" CHECK (
    (("leaseId" IS NULL) = ("leasedUntil" IS NULL))
    AND ("status" = 'PENDING' OR "leaseId" IS NULL)),
  ADD CONSTRAINT "AutoPeriodProforma_email" CHECK ("emailedAt" IS NULL OR "emailStartedAt" IS NOT NULL),
  ADD CONSTRAINT "AutoPeriodProforma_attempts" CHECK ("attempts" >= 0);

-- Default payment rules for every existing company. Inserted once, here (a new company gets them
-- from seedReminderRules), so a deleted default stays deleted.
INSERT INTO "ReminderRule"
  ("id", "companyId", "subject", "timing", "offsetDays", "offsetDaysList", "sendTime", "minutesBefore",
   "channels", "recipientRoles", "grouped", "isActive", "version", "plannedVersion", "updatedAt")
SELECT gen_random_uuid(), c."id", d."subject"::"ReminderSubject", 'DAYS_AT_TIME'::"ReminderTiming", NULL,
       d."days", d."sendTime", NULL, d."channels"::"ReminderChannel"[], d."roles"::"ReminderRecipientRole"[],
       true, true, 1, 0, CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (VALUES
  ('PAYMENT_DUE',     ARRAY[0, 3, 7], '09:00', ARRAY['EMAIL'],           ARRAY['CLIENT_BILLING_CONTACTS']),
  ('PAYMENT_DUE',     ARRAY[0],       '08:30', ARRAY['IN_APP'],          ARRAY['OWNER']),
  ('PAYMENT_OVERDUE', ARRAY[3],       '08:30', ARRAY['IN_APP','EMAIL'],  ARRAY['OWNER','ADMINS']),
  ('PAYMENT_OVERDUE', ARRAY[7],       '08:30', ARRAY['IN_APP','EMAIL'],  ARRAY['REPORTING_MANAGER'])
) AS d("subject", "days", "sendTime", "channels", "roles")
WHERE NOT EXISTS (
  SELECT 1 FROM "ReminderRule" r WHERE r."companyId" = c."id"
    AND r."subject" IN ('PAYMENT_DUE', 'PAYMENT_OVERDUE'));
