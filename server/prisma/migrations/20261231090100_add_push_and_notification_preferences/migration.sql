-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "pushStartedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "inApp" BOOLEAN NOT NULL DEFAULT true,
    "push" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "endpointHash" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "vapidKeyId" TEXT NOT NULL,
    "label" TEXT,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMPTZ(3),
    "lastFailureAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotificationPreference_companyId_idx" ON "NotificationPreference"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_kind_key" ON "NotificationPreference"("userId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpointHash_key" ON "PushSubscription"("endpointHash");

-- CreateIndex
CREATE INDEX "PushSubscription_companyId_userId_idx" ON "PushSubscription"("companyId", "userId");

-- CreateIndex
CREATE INDEX "Notification_createdAt_id_idx" ON "Notification"("createdAt", "id");

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints (not expressible in Prisma)

-- Only lead notices can leave the bell; the rest are reminders or work the person must see.
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_in_app_lockable"
  CHECK ("inApp" OR "kind" = 'LEAD_ASSIGNED');
-- DOCUMENT_REQUEST is client-only, never shown in the app.
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_kind_staff"
  CHECK ("kind" <> 'DOCUMENT_REQUEST');
-- Keeps the table sparse: a row that returns to the defaults is deleted.
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_not_default"
  CHECK (NOT ("inApp" AND "push"));

ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_endpoint_https"
  CHECK ("endpoint" LIKE 'https://%' AND char_length("endpoint") <= 1000);
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_hash_format"
  CHECK ("endpointHash" ~ '^[0-9a-f]{64}$' AND "vapidKeyId" ~ '^[0-9a-f]{16}$');
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_keys_format"
  CHECK ("p256dh" ~ '^[A-Za-z0-9_-]{86,88}={0,2}$' AND "auth" ~ '^[A-Za-z0-9_-]{22,24}={0,2}$');
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_label_length"
  CHECK ("label" IS NULL OR char_length("label") BETWEEN 1 AND 100);
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_failures"
  CHECK ("failureCount" >= 0);
