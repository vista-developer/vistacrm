-- CreateTable
CREATE TABLE "ImportJob" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "entity" "ImportEntity" NOT NULL,
    "format" "ImportFileFormat" NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'PREVIEWED',
    "fileName" VARCHAR(200) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "storageKey" TEXT,
    "columns" JSONB NOT NULL,
    "options" JSONB NOT NULL,
    "delimiter" VARCHAR(1),
    "totalRows" INTEGER NOT NULL,
    "readyRows" INTEGER NOT NULL,
    "duplicateRows" INTEGER NOT NULL,
    "errorRows" INTEGER NOT NULL,
    "processedRows" INTEGER NOT NULL DEFAULT 0,
    "insertedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "errorsTruncated" BOOLEAN NOT NULL DEFAULT false,
    "failure" "ImportFailure",
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMPTZ(3),
    "startedAt" TIMESTAMPTZ(3),
    "finishedAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImportJob_companyId_createdAt_idx" ON "ImportJob"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "ImportJob_companyId_createdById_createdAt_idx" ON "ImportJob"("companyId", "createdById", "createdAt");

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Counts stay consistent: processed = inserted + skipped + failed, ready + duplicate + error = total, at most 5000 rows.
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_counts" CHECK (
  "byteSize" >= 0 AND "totalRows" >= 0 AND "readyRows" >= 0 AND "duplicateRows" >= 0 AND "errorRows" >= 0
  AND "processedRows" >= 0 AND "insertedCount" >= 0 AND "skippedCount" >= 0 AND "failedCount" >= 0
  AND "processedRows" = "insertedCount" + "skippedCount" + "failedCount"
  AND "processedRows" <= "totalRows"
  AND "totalRows" <= 5000
  AND "readyRows" + "duplicateRows" + "errorRows" = "totalRows"
  AND "attempts" >= 0
);

-- A queued or running job still has its file.
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_content" CHECK (
  "status" NOT IN ('QUEUED', 'RUNNING') OR "storageKey" IS NOT NULL
);

-- A failure reason exists exactly when the job failed.
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_failure" CHECK (
  ("status" = 'FAILED') = ("failure" IS NOT NULL)
);

-- finishedAt is set exactly for finished jobs.
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_finished" CHECK (
  ("status" IN ('COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')) = ("finishedAt" IS NOT NULL)
);

-- CSV has a known delimiter; XLSX has none.
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_delimiter" CHECK (
  ("format" = 'CSV' AND "delimiter" IN (',', ';', E'\t')) OR ("format" = 'XLSX' AND "delimiter" IS NULL)
);

-- Partial indexes for the runner and the expiry sweep.
CREATE INDEX "ImportJob_runnable" ON "ImportJob"("leaseUntil") WHERE "status" IN ('QUEUED', 'RUNNING');
CREATE INDEX "ImportJob_previewed" ON "ImportJob"("expiresAt") WHERE "status" = 'PREVIEWED';
