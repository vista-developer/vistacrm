
-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "assignPendingSince" TIMESTAMPTZ(3);

-- AlterTable

-- CreateTable
CREATE TABLE "MetaConnection" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "status" "MetaConnectionStatus" NOT NULL,
    "problem" "MetaProblem",
    "problemAt" TIMESTAMPTZ(3),
    "missingPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "facebookUserId" TEXT,
    "facebookUserName" TEXT,
    "userTokenCipher" TEXT,
    "userTokenExpiresAt" TIMESTAMPTZ(3),
    "dataAccessExpiresAt" TIMESTAMPTZ(3),
    "connectedById" UUID,
    "connectedAt" TIMESTAMPTZ(3),
    "fallbackOwnerId" UUID,
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastWebhookAt" TIMESTAMPTZ(3),
    "disconnectedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MetaConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaPage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "connectionId" UUID NOT NULL,
    "metaPageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessId" TEXT,
    "businessName" TEXT,
    "tokenCipher" TEXT,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "isSelected" BOOLEAN NOT NULL DEFAULT false,
    "subscribedAt" TIMESTAMPTZ(3),
    "subscribeError" TEXT,
    "formsRefreshedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MetaPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaLeadForm" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "pageId" UUID NOT NULL,
    "metaFormId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metaStatus" TEXT NOT NULL,
    "locale" TEXT,
    "questions" JSONB NOT NULL,
    "fieldMap" JSONB NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "sourceId" UUID,
    "holdingOwnerId" UUID,
    "enabledAt" TIMESTAMPTZ(3),
    "updatedById" UUID,
    "backfillStatus" "MetaBackfillStatus",
    "backfillSince" TIMESTAMPTZ(3),
    "backfillCursor" TEXT,
    "backfillFound" INTEGER NOT NULL DEFAULT 0,
    "backfillStartedById" UUID,
    "backfillStartedAt" TIMESTAMPTZ(3),
    "backfillFinishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MetaLeadForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaLeadEvent" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "leadgenId" TEXT NOT NULL,
    "metaPageId" TEXT NOT NULL,
    "metaFormId" TEXT NOT NULL,
    "formId" UUID,
    "adId" TEXT,
    "adsetId" TEXT,
    "campaignId" TEXT,
    "platform" TEXT,
    "isOrganic" BOOLEAN,
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "metaCreatedAt" TIMESTAMPTZ(3),
    "via" "MetaEventVia" NOT NULL,
    "status" "MetaEventStatus" NOT NULL DEFAULT 'PENDING',
    "ignoredReason" "MetaIgnoreReason",
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastErrorCode" TEXT,
    "leadId" UUID,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MetaLeadEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaOAuthState" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "stateHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetaOAuthState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetaDataDeletion" (
    "id" UUID NOT NULL,
    "confirmationCode" TEXT NOT NULL,
    "facebookUserId" TEXT NOT NULL,
    "companyId" UUID,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "MetaDataDeletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MetaConnection_companyId_key" ON "MetaConnection"("companyId");

-- CreateIndex
CREATE INDEX "MetaConnection_facebookUserId_idx" ON "MetaConnection"("facebookUserId");

-- CreateIndex
CREATE INDEX "MetaPage_connectionId_idx" ON "MetaPage"("connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaPage_companyId_metaPageId_key" ON "MetaPage"("companyId", "metaPageId");

-- CreateIndex
CREATE INDEX "MetaLeadForm_pageId_idx" ON "MetaLeadForm"("pageId");

-- CreateIndex
CREATE INDEX "MetaLeadForm_sourceId_idx" ON "MetaLeadForm"("sourceId");

-- CreateIndex
CREATE INDEX "MetaLeadForm_holdingOwnerId_idx" ON "MetaLeadForm"("holdingOwnerId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaLeadForm_companyId_metaFormId_key" ON "MetaLeadForm"("companyId", "metaFormId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaLeadEvent_leadgenId_key" ON "MetaLeadEvent"("leadgenId");

-- CreateIndex
CREATE INDEX "MetaLeadEvent_companyId_receivedAt_idx" ON "MetaLeadEvent"("companyId", "receivedAt");

-- CreateIndex
CREATE INDEX "MetaLeadEvent_formId_receivedAt_idx" ON "MetaLeadEvent"("formId", "receivedAt");

-- CreateIndex
CREATE INDEX "MetaLeadEvent_leadId_idx" ON "MetaLeadEvent"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "MetaOAuthState_stateHash_key" ON "MetaOAuthState"("stateHash");

-- CreateIndex
CREATE INDEX "MetaOAuthState_expiresAt_idx" ON "MetaOAuthState"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MetaDataDeletion_confirmationCode_key" ON "MetaDataDeletion"("confirmationCode");

-- AddForeignKey
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_fallbackOwnerId_fkey" FOREIGN KEY ("fallbackOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaPage" ADD CONSTRAINT "MetaPage_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaPage" ADD CONSTRAINT "MetaPage_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "MetaConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "MetaPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "LeadSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_holdingOwnerId_fkey" FOREIGN KEY ("holdingOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_backfillStartedById_fkey" FOREIGN KEY ("backfillStartedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_formId_fkey" FOREIGN KEY ("formId") REFERENCES "MetaLeadForm"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaOAuthState" ADD CONSTRAINT "MetaOAuthState_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetaOAuthState" ADD CONSTRAINT "MetaOAuthState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A lead may wait for assigning only if it arrived automatically.
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_assign_pending_needs_intake" CHECK (
  "assignPendingSince" IS NULL OR "intakeKey" IS NOT NULL
);
CREATE INDEX "Lead_assign_pending" ON "Lead"("companyId", "assignPendingSince") WHERE "assignPendingSince" IS NOT NULL;

-- A switched-on Page belongs to exactly one company, so the webhook can route by page_id.
CREATE UNIQUE INDEX "MetaPage_one_company_per_selected_page" ON "MetaPage"("metaPageId") WHERE "isSelected";
-- The intake timer's queue.
CREATE INDEX "MetaLeadEvent_due" ON "MetaLeadEvent"("nextAttemptAt") WHERE "status" = 'PENDING';
CREATE INDEX "MetaLeadForm_backfill_running" ON "MetaLeadForm"("backfillStartedAt") WHERE "backfillStatus" = 'RUNNING';

ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_tokens_by_status" CHECK (
  ("status" = 'DISCONNECTED' AND "userTokenCipher" IS NULL)
  OR ("status" <> 'DISCONNECTED' AND "userTokenCipher" IS NOT NULL)
);
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_problem_by_status" CHECK (
  ("status" = 'NEEDS_RECONNECT') = ("problem" IS NOT NULL)
);
ALTER TABLE "MetaConnection" ADD CONSTRAINT "MetaConnection_missing_permissions_max" CHECK (cardinality("missingPermissions") <= 10);
ALTER TABLE "MetaPage" ADD CONSTRAINT "MetaPage_selected_needs_available" CHECK (NOT "isSelected" OR "available");
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_questions_shape" CHECK (
  jsonb_typeof("questions") = 'array' AND jsonb_array_length("questions") <= 50
);
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_field_map_shape" CHECK (
  jsonb_typeof("fieldMap") = 'array' AND jsonb_array_length("fieldMap") <= 50
);
ALTER TABLE "MetaLeadForm" ADD CONSTRAINT "MetaLeadForm_backfill_counts" CHECK ("backfillFound" >= 0);
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_ignored_reason" CHECK (
  ("status" = 'IGNORED') = ("ignoredReason" IS NOT NULL)
);
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_done_has_processed_at" CHECK (
  "status" <> 'DONE' OR "processedAt" IS NOT NULL
);
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_error_code_length" CHECK (
  "lastErrorCode" IS NULL OR char_length("lastErrorCode") <= 64
);
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_attempts" CHECK ("attempts" >= 0);
ALTER TABLE "MetaLeadEvent" ADD CONSTRAINT "MetaLeadEvent_platform" CHECK (
  "platform" IS NULL OR "platform" IN ('fb', 'ig')
);
