-- Files on service work (plan 24 part B).
-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "serviceCycleId" UUID;

-- CreateIndex
CREATE INDEX "Attachment_serviceCycleId_createdAt_idx" ON "Attachment"("serviceCycleId", "createdAt");

-- AddForeignKey (Restrict: work with a file counts as touched and is never deleted)
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_serviceCycleId_fkey" FOREIGN KEY ("serviceCycleId") REFERENCES "ServiceCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The existing rule, plus: a file on service work has no other link.
ALTER TABLE "Attachment"
  DROP CONSTRAINT "Attachment_one_home",
  ADD CONSTRAINT "Attachment_one_home" CHECK (
    CASE WHEN "serviceCycleId" IS NOT NULL THEN num_nonnulls("leadId", "accountId", "contactId", "dealId") = 0
         WHEN "leadId" IS NOT NULL THEN "dealId" IS NULL
         ELSE num_nonnulls("accountId", "contactId", "dealId") = 1 END);
