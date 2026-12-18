-- Reminder rules, reminder events and in-app notifications, with the default follow-up rules.
-- CreateEnum
CREATE TYPE "ReminderSubject" AS ENUM ('FOLLOW_UP_DUE');

-- CreateEnum
CREATE TYPE "ReminderTiming" AS ENUM ('DAY_AT_TIME', 'BEFORE_TIME');

-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('IN_APP', 'EMAIL');

-- CreateEnum
CREATE TYPE "ReminderRecipientRole" AS ENUM ('ASSIGNEE', 'REPORTING_MANAGER');

-- CreateEnum
CREATE TYPE "ReminderEventStatus" AS ENUM ('PENDING', 'SENT', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReminderSkipReason" AS ENUM ('SUBJECT_CLOSED', 'STALE', 'RECORD_ARCHIVED', 'RULE_CHANGED', 'RECIPIENT_INACTIVE', 'NO_ACCESS', 'LATE', 'MAIL_OFF');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('FOLLOW_UP_DUE');

-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'REMINDER_RULE';

-- CreateTable
CREATE TABLE "ReminderRule" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "subject" "ReminderSubject" NOT NULL,
    "timing" "ReminderTiming" NOT NULL,
    "offsetDays" INTEGER,
    "sendTime" TEXT,
    "minutesBefore" INTEGER,
    "channels" "ReminderChannel"[],
    "recipientRoles" "ReminderRecipientRole"[],
    "grouped" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "plannedVersion" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReminderRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderEvent" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "ruleId" UUID,
    "ruleVersion" INTEGER NOT NULL,
    "subject" "ReminderSubject" NOT NULL,
    "followUpId" UUID,
    "recipientId" UUID NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "fireAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "ReminderEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL,
    "groupKey" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "skipReason" "ReminderSkipReason",
    "lastError" TEXT,
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReminderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReminderRule_companyId_subject_idx" ON "ReminderRule"("companyId", "subject");

-- CreateIndex
CREATE INDEX "ReminderRule_createdById_idx" ON "ReminderRule"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderEvent_dedupeKey_key" ON "ReminderEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "ReminderEvent_followUpId_status_idx" ON "ReminderEvent"("followUpId", "status");

-- CreateIndex
CREATE INDEX "ReminderEvent_ruleId_status_idx" ON "ReminderEvent"("ruleId", "status");

-- CreateIndex
CREATE INDEX "ReminderEvent_recipientId_createdAt_idx" ON "ReminderEvent"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "ReminderEvent_groupKey_idx" ON "ReminderEvent"("groupKey");

-- CreateIndex
CREATE INDEX "ReminderEvent_companyId_idx" ON "ReminderEvent"("companyId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_companyId_idx" ON "Notification"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");

-- CreateIndex
CREATE INDEX "FollowUp_updatedAt_idx" ON "FollowUp"("updatedAt");

-- AddForeignKey
ALTER TABLE "ReminderRule" ADD CONSTRAINT "ReminderRule_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderRule" ADD CONSTRAINT "ReminderRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "ReminderRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "FollowUp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderEvent" ADD CONSTRAINT "ReminderEvent_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Raw SQL: CHECK constraints and partial indexes Prisma cannot express.
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_timing" CHECK (
    CASE "timing"
      WHEN 'DAY_AT_TIME' THEN "offsetDays" BETWEEN -30 AND 30
        AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "minutesBefore" IS NULL
      ELSE "offsetDays" IS NULL AND "sendTime" IS NULL
        AND "minutesBefore" BETWEEN 5 AND 1440 AND NOT "grouped"
    END),
  ADD CONSTRAINT "ReminderRule_lists" CHECK (
    cardinality("channels") >= 1 AND cardinality("recipientRoles") >= 1),
  ADD CONSTRAINT "ReminderRule_version" CHECK (
    "version" >= 1 AND "plannedVersion" BETWEEN 0 AND "version");

ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (num_nonnulls("followUpId") = 1),
  ADD CONSTRAINT "ReminderEvent_skip" CHECK (("status" = 'SKIPPED') = ("skipReason" IS NOT NULL)),
  ADD CONSTRAINT "ReminderEvent_sent" CHECK (("status" = 'SENT') = ("sentAt" IS NOT NULL)),
  ADD CONSTRAINT "ReminderEvent_attempts" CHECK ("attempts" >= 0);

-- What the dispatcher polls.
CREATE INDEX "ReminderEvent_due" ON "ReminderEvent"("nextAttemptAt") WHERE "status" = 'PENDING';

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_title" CHECK (btrim("title") <> '' AND char_length("title") <= 200),
  ADD CONSTRAINT "Notification_body" CHECK (char_length("body") <= 1000),
  ADD CONSTRAINT "Notification_link" CHECK ("link" IS NULL OR ("link" LIKE '/%' AND "link" NOT LIKE '//%'));

-- The unread count and list.
CREATE INDEX "Notification_unread" ON "Notification"("userId") WHERE "readAt" IS NULL;

-- Default follow-up reminders for every existing company. Inserted once, here only (a company
-- created later gets them from the seed), so a deleted default stays deleted.
INSERT INTO "ReminderRule"
  ("id", "companyId", "subject", "timing", "offsetDays", "sendTime", "minutesBefore",
   "channels", "recipientRoles", "grouped", "isActive", "version", "plannedVersion", "updatedAt")
SELECT gen_random_uuid(), c."id", 'FOLLOW_UP_DUE', d."timing"::"ReminderTiming", d."offsetDays", d."sendTime",
       d."minutesBefore", d."channels"::"ReminderChannel"[], d."roles"::"ReminderRecipientRole"[],
       d."grouped", d."isActive", 1, 0, CURRENT_TIMESTAMP
FROM "Company" c
CROSS JOIN (VALUES
  ('DAY_AT_TIME',  0,    '08:30', NULL::int, ARRAY['IN_APP','EMAIL'], ARRAY['ASSIGNEE'],          true,  true),
  ('BEFORE_TIME',  NULL::int, NULL::text, 15, ARRAY['IN_APP'],      ARRAY['ASSIGNEE'],          false, true),
  ('DAY_AT_TIME',  1,    '08:30', NULL::int, ARRAY['IN_APP','EMAIL'], ARRAY['ASSIGNEE'],          true,  true),
  ('DAY_AT_TIME',  2,    '08:30', NULL::int, ARRAY['IN_APP'],       ARRAY['REPORTING_MANAGER'], true,  false)
) AS d("timing", "offsetDays", "sendTime", "minutesBefore", "channels", "roles", "grouped", "isActive");
