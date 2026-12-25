-- AlterTable
ALTER TABLE "User" ADD COLUMN "emailSignature" TEXT;

-- CreateTable
CREATE TABLE "UserAvatar" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserAvatar_userId_key" ON "UserAvatar"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "UserAvatar_storageKey_key" ON "UserAvatar"("storageKey");

-- CreateIndex
CREATE INDEX "UserAvatar_companyId_idx" ON "UserAvatar"("companyId");

-- CreateIndex
CREATE INDEX "UserAvatar_createdById_idx" ON "UserAvatar"("createdById");

-- AddForeignKey
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints (not expressible in Prisma)
ALTER TABLE "User" ADD CONSTRAINT "User_email_signature_check"
  CHECK ("emailSignature" IS NULL OR char_length("emailSignature") BETWEEN 1 AND 500);
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_content_type_check"
  CHECK ("contentType" IN ('image/webp', 'image/png'));
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_size_check"
  CHECK ("byteSize" BETWEEN 1 AND 262144);
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_square_check"
  CHECK ("width" = "height" AND "width" BETWEEN 64 AND 1024);
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_sha256_check"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');
