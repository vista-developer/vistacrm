-- CreateEnum
CREATE TYPE "LeadSourceKey" AS ENUM ('META_LEAD_ADS');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditEntity" ADD VALUE 'LEAD_SOURCE';
ALTER TYPE "AuditEntity" ADD VALUE 'TAG';

-- CreateTable
CREATE TABLE "LeadSource" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "systemKey" "LeadSourceKey",
    "position" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "LeadSource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeadSource_companyId_position_idx" ON "LeadSource"("companyId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "LeadSource_companyId_normalizedName_key" ON "LeadSource"("companyId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "LeadSource_companyId_systemKey_key" ON "LeadSource"("companyId", "systemKey");

-- AddForeignKey
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSource" ADD CONSTRAINT "LeadSource_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

