-- Client services and service cycles (plan 24, part A). Hand-written.
-- Raw SQL: CHECK constraints and the one-off data steps.

-- AlterTable
ALTER TABLE "Service"
  ADD COLUMN "dueMonthsAfter" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "dueDaysAfter" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ClientService"
  ADD COLUMN "dueMonthsAfter" INTEGER,
  ADD COLUMN "dueDaysAfter" INTEGER,
  ADD COLUMN "nextPeriodStart" DATE,
  ADD COLUMN "pausedAt" TIMESTAMPTZ(3),
  ADD COLUMN "endedAt" TIMESTAMPTZ(3),
  ALTER COLUMN "status" SET DEFAULT 'WAITING';

-- CreateTable
CREATE TABLE "ServiceCycle" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "clientServiceId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "assigneeId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE,
    "dueDate" DATE NOT NULL,
    "dueSetByHand" BOOLEAN NOT NULL DEFAULT false,
    "status" "ServiceCycleStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "statusChangedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedOn" DATE,
    "completedById" UUID,
    "skipReason" TEXT,
    "referenceNumber" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ServiceCycle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCycle_clientServiceId_periodStart_key" ON "ServiceCycle"("clientServiceId", "periodStart");
CREATE UNIQUE INDEX "ServiceCycle_clientServiceId_sequence_key" ON "ServiceCycle"("clientServiceId", "sequence");
CREATE INDEX "ServiceCycle_companyId_status_dueDate_idx" ON "ServiceCycle"("companyId", "status", "dueDate");
CREATE INDEX "ServiceCycle_companyId_assigneeId_status_idx" ON "ServiceCycle"("companyId", "assigneeId", "status");
CREATE INDEX "ServiceCycle_companyId_updatedAt_idx" ON "ServiceCycle"("companyId", "updatedAt");
CREATE INDEX "ServiceCycle_accountId_idx" ON "ServiceCycle"("accountId");
CREATE INDEX "ServiceCycle_serviceId_idx" ON "ServiceCycle"("serviceId");
CREATE INDEX "ServiceCycle_completedById_idx" ON "ServiceCycle"("completedById");
CREATE INDEX "ClientService_status_nextPeriodStart_idx" ON "ClientService"("status", "nextPeriodStart");
CREATE INDEX "ClientService_companyId_updatedAt_idx" ON "ClientService"("companyId", "updatedAt");

-- AddForeignKey
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_clientServiceId_fkey" FOREIGN KEY ("clientServiceId") REFERENCES "ClientService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ServiceCycle" ADD CONSTRAINT "ServiceCycle_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints. Each states IS NOT NULL where a NULL would otherwise pass.
ALTER TABLE "Service"
  ADD CONSTRAINT "Service_due_rule" CHECK (
    "dueMonthsAfter" BETWEEN 0 AND 12 AND "dueDaysAfter" BETWEEN 0 AND 365
  );

ALTER TABLE "ClientService"
  ADD CONSTRAINT "ClientService_due_rule" CHECK (
    ("dueMonthsAfter" IS NULL AND "dueDaysAfter" IS NULL)
    OR ("dueMonthsAfter" IS NOT NULL AND "dueDaysAfter" IS NOT NULL
        AND "dueMonthsAfter" BETWEEN 0 AND 12 AND "dueDaysAfter" BETWEEN 0 AND 365)
  );

ALTER TABLE "ServiceCycle"
  ADD CONSTRAINT "ServiceCycle_period" CHECK (
    "sequence" >= 1
    AND ("periodEnd" IS NULL OR "periodEnd" >= "periodStart")
    AND "dueDate" >= "periodStart"
  ),
  ADD CONSTRAINT "ServiceCycle_done" CHECK (
    ("status" = 'DONE') = ("completedOn" IS NOT NULL AND "completedById" IS NOT NULL)
  ),
  ADD CONSTRAINT "ServiceCycle_skipped" CHECK (
    ("status" = 'SKIPPED') = ("skipReason" IS NOT NULL)
  ),
  ADD CONSTRAINT "ServiceCycle_text" CHECK (
    ("skipReason" IS NULL OR char_length("skipReason") <= 500)
    AND ("referenceNumber" IS NULL OR char_length("referenceNumber") <= 100)
    AND ("note" IS NULL OR char_length("note") <= 2000)
  );

-- Data steps (one-off). Counts are reported by the db-schema agent.
-- 1. Services of a set-up that still waits for its first payment.
UPDATE "ClientService" cs SET "status" = 'WAITING'
  FROM "Engagement" e
  WHERE e."id" = cs."engagementId" AND e."status" = 'PENDING' AND cs."status" = 'ACTIVE';
-- 2. Where the next work starts. Existing startDate values are not realigned.
UPDATE "ClientService" SET "nextPeriodStart" = "startDate" WHERE "status" IN ('WAITING', 'ACTIVE');
