-- Document requests (plan 25, part B): the request table, the "Sends documents" contact flag, the fifth
-- reminder subject link, the CHECK changes and the default documents schedule. Hand-written.

-- CreateEnum
CREATE TYPE "DocumentRequestCloseReason" AS ENUM ('WORK_MOVED', 'STOPPED', 'REPLACED');

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN "isDocumentsContact" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ReminderEvent" ADD COLUMN "documentRequestId" UUID;

-- CreateTable
CREATE TABLE "DocumentRequest" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "serviceCycleId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "message" TEXT NOT NULL,
    "sendBy" DATE,
    "requestedById" UUID NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactCount" INTEGER NOT NULL,
    "emailStartedAt" TIMESTAMPTZ(3),
    "emailedAt" TIMESTAMPTZ(3),
    "emailError" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" UUID,
    "closeReason" "DocumentRequestCloseReason",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DocumentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentRequest_serviceCycleId_requestedAt_idx" ON "DocumentRequest"("serviceCycleId", "requestedAt");
CREATE INDEX "DocumentRequest_companyId_updatedAt_idx" ON "DocumentRequest"("companyId", "updatedAt");
CREATE INDEX "DocumentRequest_accountId_idx" ON "DocumentRequest"("accountId");
CREATE INDEX "DocumentRequest_requestedById_idx" ON "DocumentRequest"("requestedById");
CREATE INDEX "DocumentRequest_closedById_idx" ON "DocumentRequest"("closedById");
CREATE INDEX "ReminderEvent_documentRequestId_status_idx" ON "ReminderEvent"("documentRequestId", "status");
CREATE INDEX "ReminderEvent_contactId_documentRequestId_idx" ON "ReminderEvent"("contactId", "documentRequestId");

-- AddForeignKey
ALTER TABLE "DocumentRequest" ADD CONSTRAINT "DocumentRequest_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentRequest" ADD CONSTRAINT "DocumentRequest_serviceCycleId_fkey" FOREIGN KEY ("serviceCycleId") REFERENCES "ServiceCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentRequest" ADD CONSTRAINT "DocumentRequest_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentRequest" ADD CONSTRAINT "DocumentRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DocumentRequest" ADD CONSTRAINT "DocumentRequest_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_documentRequestId_fkey" FOREIGN KEY ("documentRequestId") REFERENCES "DocumentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Raw SQL: at most one open request per piece of work.
CREATE UNIQUE INDEX "DocumentRequest_one_open" ON "DocumentRequest"("serviceCycleId") WHERE "closedAt" IS NULL;

-- Raw SQL: request checks. Every branch is NOT NULL-safe (a NULL CHECK passes).
ALTER TABLE "DocumentRequest"
  ADD CONSTRAINT "DocumentRequest_text" CHECK (char_length("message") BETWEEN 1 AND 1000),
  ADD CONSTRAINT "DocumentRequest_closed" CHECK (
    ("closedAt" IS NULL) = ("closeReason" IS NULL)
    AND ("closedById" IS NULL OR "closedAt" IS NOT NULL)),
  ADD CONSTRAINT "DocumentRequest_email" CHECK (
    ("emailedAt" IS NULL OR "emailStartedAt" IS NOT NULL)
    AND "contactCount" BETWEEN 1 AND 10
    AND ("emailError" IS NULL OR "emailedAt" IS NULL));

-- Raw SQL: exactly one subject link, now five.
ALTER TABLE "ReminderEvent" DROP CONSTRAINT "ReminderEvent_one_subject";
ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (
    num_nonnulls("followUpId", "quotationId", "billingCycleId", "serviceCycleId", "documentRequestId") = 1);

-- Raw SQL: rule checks. Day-list timing now also covers DOCUMENT_REQUEST.
ALTER TABLE "ReminderRule"
  DROP CONSTRAINT "ReminderRule_day_list_timing",
  DROP CONSTRAINT "ReminderRule_service_offsets",
  DROP CONSTRAINT "ReminderRule_client_only";
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_day_list_timing" CHECK (
    ("subject" IN ('PAYMENT_DUE', 'PAYMENT_OVERDUE', 'SERVICE_DUE', 'SERVICE_OVERDUE', 'DOCUMENT_REQUEST'))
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
      WHEN "subject" = 'DOCUMENT_REQUEST' THEN
        CASE "timing"
          WHEN 'DAILY' THEN "offsetDays" BETWEEN 1 AND 30
          ELSE 1 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        END
      ELSE true
    END),
  -- A client rule: one role, email only, grouped, and the role matches its subject.
  ADD CONSTRAINT "ReminderRule_client_only" CHECK (
    NOT ("recipientRoles" && ARRAY['CLIENT_BILLING_CONTACTS', 'CLIENT_DOCUMENT_CONTACTS']::"ReminderRecipientRole"[])
    OR (cardinality("recipientRoles") = 1
        AND "channels" = ARRAY['EMAIL']::"ReminderChannel"[]
        AND "grouped"
        AND (("recipientRoles" = ARRAY['CLIENT_BILLING_CONTACTS']::"ReminderRecipientRole"[]
              AND "subject" = 'PAYMENT_DUE')
          OR ("recipientRoles" = ARRAY['CLIENT_DOCUMENT_CONTACTS']::"ReminderRecipientRole"[]
              AND "subject" = 'DOCUMENT_REQUEST')))),
  -- The documents subject is client-only.
  ADD CONSTRAINT "ReminderRule_document_client" CHECK (
    "subject" <> 'DOCUMENT_REQUEST'
    OR "recipientRoles" = ARRAY['CLIENT_DOCUMENT_CONTACTS']::"ReminderRecipientRole"[]);

-- One documents schedule per company.
CREATE UNIQUE INDEX "ReminderRule_one_document_schedule" ON "ReminderRule"("companyId")
  WHERE 'CLIENT_DOCUMENT_CONTACTS' = ANY("recipientRoles");

-- Default documents schedule for every existing company without a rule on the subject. Inserted once,
-- here (a new company gets it from seedReminderRules), so a deleted default stays deleted.
INSERT INTO "ReminderRule"
  ("id", "companyId", "subject", "timing", "offsetDays", "offsetDaysList", "sendTime", "minutesBefore",
   "channels", "recipientRoles", "grouped", "isActive", "version", "plannedVersion", "updatedAt")
SELECT gen_random_uuid(), c."id", 'DOCUMENT_REQUEST'::"ReminderSubject", 'DAYS_AT_TIME'::"ReminderTiming", NULL,
       ARRAY[3, 7, 14], '09:00', NULL, ARRAY['EMAIL']::"ReminderChannel"[],
       ARRAY['CLIENT_DOCUMENT_CONTACTS']::"ReminderRecipientRole"[], true, true, 1, 0, CURRENT_TIMESTAMP
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "ReminderRule" r WHERE r."companyId" = c."id" AND r."subject" = 'DOCUMENT_REQUEST');
