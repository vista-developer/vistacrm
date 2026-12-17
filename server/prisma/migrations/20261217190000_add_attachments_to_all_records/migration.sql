-- Files on deals, and the clean-up record for stored content.
-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "dealId" UUID;

-- CreateTable
CREATE TABLE "FileCleanup" (
    "storageKey" TEXT NOT NULL,
    "runAfter" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileCleanup_pkey" PRIMARY KEY ("storageKey")
);

-- CreateIndex
CREATE INDEX "FileCleanup_runAfter_idx" ON "FileCleanup"("runAfter");

-- CreateIndex
CREATE INDEX "Attachment_dealId_createdAt_idx" ON "Attachment"("dealId", "createdAt");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A file has one home. A lead's file may also be linked to the records the conversion created,
-- but never to a deal-only home; any other file has exactly one link.
ALTER TABLE "Attachment"
  DROP CONSTRAINT "Attachment_has_link",
  ADD CONSTRAINT "Attachment_one_home" CHECK (
    CASE WHEN "leadId" IS NOT NULL THEN "dealId" IS NULL
         ELSE num_nonnulls("accountId", "contactId", "dealId") = 1 END);
