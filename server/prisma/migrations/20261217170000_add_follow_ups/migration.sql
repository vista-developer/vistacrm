-- Follow-ups on leads, companies, contacts and deals, with the automatic lead plan.
-- CreateEnum
CREATE TYPE "FollowUpType" AS ENUM ('CALL', 'WHATSAPP', 'EMAIL', 'MEETING', 'OTHER');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('WAITING', 'OPEN', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FollowUpOutcome" AS ENUM ('NO_ANSWER', 'REACHED');

-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'WHATSAPP';

-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'FOLLOW_UP';

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "nextFollowUpAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "type" "FollowUpType" NOT NULL,
    "title" TEXT,
    "assigneeId" UUID NOT NULL,
    "createdById" UUID,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "allDay" BOOLEAN NOT NULL DEFAULT true,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'OPEN',
    "outcome" "FollowUpOutcome",
    "closedAt" TIMESTAMPTZ(3),
    "closedById" UUID,
    "leadId" UUID,
    "accountId" UUID,
    "contactId" UUID,
    "dealId" UUID,
    "convertedFromLeadId" UUID,
    "planId" UUID,
    "planStep" INTEGER,
    "daysOff" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FollowUp_assigneeId_status_dueAt_idx" ON "FollowUp"("assigneeId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_companyId_status_dueAt_idx" ON "FollowUp"("companyId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_leadId_status_dueAt_idx" ON "FollowUp"("leadId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_accountId_status_dueAt_idx" ON "FollowUp"("accountId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_contactId_status_dueAt_idx" ON "FollowUp"("contactId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_dealId_status_dueAt_idx" ON "FollowUp"("dealId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "FollowUp_convertedFromLeadId_idx" ON "FollowUp"("convertedFromLeadId");

-- CreateIndex
CREATE INDEX "FollowUp_createdById_idx" ON "FollowUp"("createdById");

-- CreateIndex
CREATE INDEX "FollowUp_closedById_idx" ON "FollowUp"("closedById");

-- CreateIndex
CREATE UNIQUE INDEX "FollowUp_planId_planStep_key" ON "FollowUp"("planId", "planStep");

-- CreateIndex
CREATE INDEX "Lead_companyId_nextFollowUpAt_idx" ON "Lead"("companyId", "nextFollowUpAt");

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_convertedFromLeadId_fkey" FOREIGN KEY ("convertedFromLeadId") REFERENCES "Lead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Exactly one record, a title for Other, closed fields matching the status, outcome only when done,
-- a conversion link only on a deal, and plan steps only on a lead and by the plan.
ALTER TABLE "FollowUp"
  ADD CONSTRAINT "FollowUp_one_record" CHECK (num_nonnulls("leadId", "accountId", "contactId", "dealId") = 1),
  ADD CONSTRAINT "FollowUp_title" CHECK (
    CASE WHEN "title" IS NULL THEN "type" <> 'OTHER' ELSE btrim("title") <> '' END),
  ADD CONSTRAINT "FollowUp_closed" CHECK (
    num_nonnulls("closedAt", "closedById") = CASE WHEN "status" IN ('OPEN', 'WAITING') THEN 0 ELSE 2 END),
  ADD CONSTRAINT "FollowUp_outcome" CHECK ("outcome" IS NULL OR "status" = 'DONE'),
  ADD CONSTRAINT "FollowUp_converted_from" CHECK ("convertedFromLeadId" IS NULL OR "dealId" IS NOT NULL),
  ADD CONSTRAINT "FollowUp_plan" CHECK (
    CASE WHEN "planId" IS NULL THEN "planStep" IS NULL AND "createdById" IS NOT NULL AND "status" <> 'WAITING'
         ELSE "planStep" IS NOT NULL AND "planStep" >= 1 AND "leadId" IS NOT NULL AND "createdById" IS NULL END);

-- One running plan per lead, and one current step in it.
CREATE UNIQUE INDEX "FollowUp_one_open_step" ON "FollowUp"("leadId") WHERE "planId" IS NOT NULL AND "status" = 'OPEN';
