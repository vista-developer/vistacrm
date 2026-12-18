-- Service catalog: services, packages, their default prices and the package lines.
-- Hand-written. Raw SQL: CHECK constraints and the partial unique index on Service.code.

-- CreateEnum
CREATE TYPE "VatMode" AS ENUM ('ADDED', 'INCLUDED');

-- AlterEnum (nothing in this file uses the new values)
ALTER TYPE "AuditEntity" ADD VALUE 'SERVICE';
ALTER TYPE "AuditEntity" ADD VALUE 'SERVICE_PACKAGE';

-- CreateTable
CREATE TABLE "Service" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT,
    "defaultFrequency" "BillingInterval" NOT NULL,
    "position" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "archivedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePrice" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "vatMode" "VatMode" NOT NULL DEFAULT 'ADDED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServicePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePackage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "tagline" TEXT,
    "position" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "archivedAt" TIMESTAMPTZ(3),
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServicePackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePackagePrice" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "vatMode" "VatMode" NOT NULL DEFAULT 'ADDED',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServicePackagePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageService" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PackageService_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Service_companyId_archivedAt_position_idx" ON "Service"("companyId", "archivedAt", "position");

-- CreateIndex
CREATE INDEX "Service_createdById_idx" ON "Service"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Service_companyId_normalizedName_key" ON "Service"("companyId", "normalizedName");

-- CreateIndex
CREATE INDEX "ServicePrice_companyId_idx" ON "ServicePrice"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ServicePrice_serviceId_interval_currency_key" ON "ServicePrice"("serviceId", "interval", "currency");

-- CreateIndex
CREATE INDEX "ServicePackage_companyId_archivedAt_position_idx" ON "ServicePackage"("companyId", "archivedAt", "position");

-- CreateIndex
CREATE INDEX "ServicePackage_createdById_idx" ON "ServicePackage"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "ServicePackage_companyId_normalizedName_key" ON "ServicePackage"("companyId", "normalizedName");

-- CreateIndex
CREATE INDEX "ServicePackagePrice_companyId_idx" ON "ServicePackagePrice"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ServicePackagePrice_packageId_interval_currency_key" ON "ServicePackagePrice"("packageId", "interval", "currency");

-- CreateIndex
CREATE INDEX "PackageService_serviceId_idx" ON "PackageService"("serviceId");

-- CreateIndex
CREATE INDEX "PackageService_companyId_idx" ON "PackageService"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "PackageService_packageId_serviceId_key" ON "PackageService"("packageId", "serviceId");

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePrice" ADD CONSTRAINT "ServicePrice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePrice" ADD CONSTRAINT "ServicePrice_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePackage" ADD CONSTRAINT "ServicePackage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePackage" ADD CONSTRAINT "ServicePackage_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePackagePrice" ADD CONSTRAINT "ServicePackagePrice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServicePackagePrice" ADD CONSTRAINT "ServicePackagePrice_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageService" ADD CONSTRAINT "PackageService_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageService" ADD CONSTRAINT "PackageService_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageService" ADD CONSTRAINT "PackageService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints. Every column they test is NOT NULL, or the CHECK tests IS NULL itself,
-- so none of them can evaluate to NULL and slip through.
ALTER TABLE "Service"
  ADD CONSTRAINT "Service_name" CHECK (btrim("name") <> '' AND char_length("name") <= 120),
  ADD CONSTRAINT "Service_normalized_name" CHECK ("normalizedName" = lower("normalizedName")),
  ADD CONSTRAINT "Service_code" CHECK ("code" IS NULL OR "code" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$'),
  ADD CONSTRAINT "Service_description" CHECK ("description" IS NULL OR char_length("description") <= 1000),
  ADD CONSTRAINT "Service_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "Service_version" CHECK ("version" >= 1);

-- Raw SQL: a code is unique per company only when set.
CREATE UNIQUE INDEX "Service_company_code" ON "Service"("companyId", "code") WHERE "code" IS NOT NULL;

ALTER TABLE "ServicePackage"
  ADD CONSTRAINT "ServicePackage_name" CHECK (btrim("name") <> '' AND char_length("name") <= 60),
  ADD CONSTRAINT "ServicePackage_normalized_name" CHECK ("normalizedName" = lower("normalizedName")),
  ADD CONSTRAINT "ServicePackage_tagline" CHECK ("tagline" IS NULL OR char_length("tagline") <= 120),
  ADD CONSTRAINT "ServicePackage_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "ServicePackage_version" CHECK ("version" >= 1);

ALTER TABLE "ServicePrice"
  ADD CONSTRAINT "ServicePrice_amount" CHECK ("amount" >= 0),
  ADD CONSTRAINT "ServicePrice_currency" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "ServicePackagePrice"
  ADD CONSTRAINT "ServicePackagePrice_amount" CHECK ("amount" >= 0),
  ADD CONSTRAINT "ServicePackagePrice_currency" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "PackageService"
  ADD CONSTRAINT "PackageService_note" CHECK ("note" IS NULL OR (btrim("note") <> '' AND char_length("note") <= 120)),
  ADD CONSTRAINT "PackageService_position" CHECK ("position" >= 0);
