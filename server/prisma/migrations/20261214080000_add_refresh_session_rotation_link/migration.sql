-- AlterTable
ALTER TABLE "RefreshSession" ADD COLUMN     "replacedById" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "RefreshSession_replacedById_key" ON "RefreshSession"("replacedById");

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_replacedById_fkey" FOREIGN KEY ("replacedById") REFERENCES "RefreshSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Raw SQL (not expressible in Prisma): rotation-link integrity.
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_not_self_replaced_check"
  CHECK ("replacedById" IS NULL OR "replacedById" <> "id");
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_replaced_implies_revoked_check"
  CHECK ("replacedById" IS NULL OR "revokedAt" IS NOT NULL);
