CREATE TABLE "Engagement" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "billingInterval" "BillingInterval" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "currency" CHAR(3) NOT NULL,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "EngagementStatus" NOT NULL DEFAULT 'PENDING',
    "activatedAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Engagement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BillingCycle" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE,
    "dueDate" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "paidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "BillingCycleStatus" NOT NULL DEFAULT 'UNPAID',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "BillingCycle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ClientService" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "engagementId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "frequency" "BillingInterval" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "assigneeId" UUID,
    "status" "ClientServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ClientService_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ProformaInvoice" ADD COLUMN "billingCycleId" UUID;

CREATE UNIQUE INDEX "Engagement_dealId_key" ON "Engagement"("dealId");
CREATE UNIQUE INDEX "Engagement_quotationId_key" ON "Engagement"("quotationId");
CREATE INDEX "Engagement_companyId_status_idx" ON "Engagement"("companyId", "status");
CREATE INDEX "Engagement_accountId_idx" ON "Engagement"("accountId");
CREATE INDEX "Engagement_createdById_idx" ON "Engagement"("createdById");
CREATE UNIQUE INDEX "BillingCycle_engagementId_periodStart_key" ON "BillingCycle"("engagementId", "periodStart");
CREATE UNIQUE INDEX "BillingCycle_engagementId_sequence_key" ON "BillingCycle"("engagementId", "sequence");
CREATE INDEX "BillingCycle_companyId_status_dueDate_idx" ON "BillingCycle"("companyId", "status", "dueDate");
CREATE UNIQUE INDEX "ClientService_engagementId_serviceId_key" ON "ClientService"("engagementId", "serviceId");
CREATE INDEX "ClientService_companyId_assigneeId_idx" ON "ClientService"("companyId", "assigneeId");
CREATE INDEX "ClientService_accountId_idx" ON "ClientService"("accountId");
CREATE INDEX "ClientService_serviceId_idx" ON "ClientService"("serviceId");
CREATE INDEX "ProformaInvoice_billingCycleId_idx" ON "ProformaInvoice"("billingCycleId");

-- One live proforma per period. Cancelled ones do not count.
CREATE UNIQUE INDEX "ProformaInvoice_one_live_per_cycle" ON "ProformaInvoice"("billingCycleId")
  WHERE "billingCycleId" IS NOT NULL AND "status" <> 'CANCELLED';

ALTER TABLE "Engagement"
  ADD CONSTRAINT "Engagement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Engagement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Engagement_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Engagement_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Engagement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "BillingCycle"
  ADD CONSTRAINT "BillingCycle_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "BillingCycle_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ClientService"
  ADD CONSTRAINT "ClientService_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ClientService_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "Engagement"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ClientService_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ClientService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ClientService_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProformaInvoice"
  ADD CONSTRAINT "ProformaInvoice_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "BillingCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every nullable column is tested with IS [NOT] NULL first, so no CHECK can evaluate to NULL and pass.
ALTER TABLE "Engagement"
  ADD CONSTRAINT "Engagement_amounts" CHECK (
    "netAmount" >= 0 AND "vatAmount" >= 0 AND "amount" = "netAmount" + "vatAmount"
    AND "vatRate" >= 0 AND "vatRate" <= 100),
  ADD CONSTRAINT "Engagement_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Engagement_end" CHECK (
    "endDate" IS NULL OR ("billingInterval" <> 'ONE_TIME' AND "endDate" >= "startDate")),
  ADD CONSTRAINT "Engagement_activated" CHECK ("status" = 'PENDING' OR "activatedAt" IS NOT NULL);

ALTER TABLE "BillingCycle"
  ADD CONSTRAINT "BillingCycle_amounts" CHECK (
    "netAmount" >= 0 AND "vatAmount" >= 0 AND "amount" = "netAmount" + "vatAmount"
    AND "paidAmount" >= 0 AND "paidAmount" <= "amount"),
  ADD CONSTRAINT "BillingCycle_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "BillingCycle_period" CHECK (
    "sequence" >= 1 AND ("periodEnd" IS NULL OR "periodEnd" >= "periodStart"));

ALTER TABLE "ClientService"
  ADD CONSTRAINT "ClientService_dates" CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
