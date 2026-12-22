-- Not used in this migration (PostgreSQL forbids that in the same transaction).
ALTER TYPE "NotificationKind" ADD VALUE 'PROFORMA_ATTENTION';

-- 1. A proforma may be made and sent by the system: no user acted.
ALTER TABLE "ProformaInvoice" ALTER COLUMN "createdById" DROP NOT NULL;
ALTER TABLE "ProformaInvoice"
  DROP CONSTRAINT "ProformaInvoice_status_fields",
  ADD CONSTRAINT "ProformaInvoice_status_fields" CHECK (
    ("status" = 'DRAFT' AND "sentAt" IS NULL AND "sentById" IS NULL AND "sentByEmail" IS NULL
      AND "pdfStorageKey" IS NULL AND "htmlStorageKey" IS NULL
      AND "cancelledAt" IS NULL AND "cancelledById" IS NULL)
    OR ("status" IN ('SENT', 'CANCELLED') AND "sentAt" IS NOT NULL
      AND "sentByEmail" IS NOT NULL AND "pdfStorageKey" IS NOT NULL AND "htmlStorageKey" IS NOT NULL
      AND "content" IS NOT NULL
      -- Without a sender it was made by the system, whose email is recorded on "AutoProforma".
      AND ("sentById" IS NOT NULL OR ("createdById" IS NULL AND "sentByEmail" IS FALSE))
      AND (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL))
      AND (("status" = 'CANCELLED') = ("cancelledById" IS NOT NULL))));

-- 2. Who a quotation was emailed to. Until now only the audit log knew.
ALTER TABLE "Quotation" ADD COLUMN "sentToContactIds" UUID[] DEFAULT ARRAY[]::UUID[];
-- quotation_frozen lists the columns it protects and does not list this one. Raw SQL leaves
-- "updatedAt" alone, so the reminder change feed sees nothing.
UPDATE "Quotation" q SET "sentToContactIds" = s."ids"
FROM (
  SELECT a."companyId", a."entityId", (array_agg(DISTINCT c."id"::uuid))[1:10] AS "ids"
  FROM "AuditLog" a
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(a."after" -> 'contactIds') = 'array'
         THEN a."after" -> 'contactIds' ELSE '[]'::jsonb END) AS c("id")
  WHERE a."entity" = 'QUOTATION' AND a."action" = 'quotation.sent'
  GROUP BY a."companyId", a."entityId"
) s
WHERE q."id" = s."entityId" AND q."companyId" = s."companyId";
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_sent_to" CHECK (
  "sentToContactIds" IS NOT NULL AND cardinality("sentToContactIds") <= 10
  AND array_position("sentToContactIds", NULL) IS NULL);

-- 3. The online link of a proforma. The token is made from the id and never stored.
CREATE TABLE "ProformaLink" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "proformaId" UUID NOT NULL,
    "allowPayment" BOOLEAN NOT NULL DEFAULT true,
    -- Null: made by the system.
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstOpenedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "revokedById" UUID,
    CONSTRAINT "ProformaLink_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProformaLink_proformaId_idx" ON "ProformaLink"("proformaId");
CREATE INDEX "ProformaLink_companyId_idx" ON "ProformaLink"("companyId");
CREATE INDEX "ProformaLink_createdById_idx" ON "ProformaLink"("createdById");
CREATE INDEX "ProformaLink_revokedById_idx" ON "ProformaLink"("revokedById");
CREATE UNIQUE INDEX "ProformaLink_one_active" ON "ProformaLink"("proformaId") WHERE "revokedAt" IS NULL;
ALTER TABLE "ProformaLink"
  ADD CONSTRAINT "ProformaLink_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  -- Cascade only ever matters for a draft whose first send failed.
  ADD CONSTRAINT "ProformaLink_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ProformaLink_revoked" CHECK (("revokedAt" IS NULL) = ("revokedById" IS NULL));

-- 4. The work an online acceptance leaves behind: make, issue and email the first proforma.
CREATE TYPE "AutoProformaStatus" AS ENUM ('PENDING', 'DONE', 'NEEDS_ATTENTION');
CREATE TYPE "AutoProformaReason" AS ENUM (
  'STAFF', 'ALREADY_PAID', 'ALREADY_SENT', 'ZERO_TOTAL', 'DEAL_CLOSED', 'PAID_BEFORE_EMAIL',
  'ALREADY_DRAFT', 'NO_WAY_TO_PAY', 'NUMBERING', 'MAKE_FAILED',
  'NO_RECIPIENT', 'MAIL_OFF', 'MAIL_FAILED', 'MAIL_UNKNOWN');
CREATE TABLE "AutoProforma" (
    "quotationId" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "status" "AutoProformaStatus" NOT NULL DEFAULT 'PENDING',
    "reason" "AutoProformaReason",
    -- The proforma this row made. Null before that, or after staff deleted the draft.
    "proformaId" UUID,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMPTZ(3) NOT NULL,
    "leaseId" UUID,
    "leasedUntil" TIMESTAMPTZ(3),
    -- Committed just before the mail server is spoken to. Set without "emailedAt": the outcome is not known.
    "emailStartedAt" TIMESTAMPTZ(3),
    "emailedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "AutoProforma_pkey" PRIMARY KEY ("quotationId")
);
CREATE UNIQUE INDEX "AutoProforma_proformaId_key" ON "AutoProforma"("proformaId");
CREATE INDEX "AutoProforma_dealId_idx" ON "AutoProforma"("dealId");
CREATE INDEX "AutoProforma_companyId_idx" ON "AutoProforma"("companyId");
CREATE INDEX "AutoProforma_status_runAfter_idx" ON "AutoProforma"("status", "runAfter");
ALTER TABLE "AutoProforma"
  ADD CONSTRAINT "AutoProforma_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "AutoProforma_outcome" CHECK (
    ("status" = 'PENDING' AND "reason" IS NULL)
    OR ("status" = 'DONE' AND "reason" IS NULL AND "emailedAt" IS NOT NULL)
    OR ("status" = 'DONE' AND "reason" IS NOT NULL AND "reason" IN
        ('STAFF', 'ALREADY_PAID', 'ALREADY_SENT', 'ZERO_TOTAL', 'DEAL_CLOSED', 'PAID_BEFORE_EMAIL'))
    OR ("status" = 'NEEDS_ATTENTION' AND "reason" IS NOT NULL AND "reason" IN
        ('ALREADY_DRAFT', 'NO_WAY_TO_PAY', 'NUMBERING', 'MAKE_FAILED', 'NO_RECIPIENT',
         'MAIL_OFF', 'MAIL_FAILED', 'MAIL_UNKNOWN'))),
  ADD CONSTRAINT "AutoProforma_lease" CHECK (
    (("leaseId" IS NULL) = ("leasedUntil" IS NULL))
    AND ("status" = 'PENDING' OR "leaseId" IS NULL)),
  ADD CONSTRAINT "AutoProforma_email" CHECK ("emailedAt" IS NULL OR "emailStartedAt" IS NOT NULL),
  ADD CONSTRAINT "AutoProforma_attempts" CHECK ("attempts" >= 0);

-- 5. A payment attempt belongs to a quotation (made before this feature) or to a proforma.
ALTER TABLE "OnlinePayment" ALTER COLUMN "quotationId" DROP NOT NULL;
ALTER TABLE "OnlinePayment" ADD COLUMN "proformaId" UUID;
ALTER TABLE "OnlinePayment"
  ADD CONSTRAINT "OnlinePayment_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  -- num_nonnulls never returns NULL, so this cannot pass on NULL.
  ADD CONSTRAINT "OnlinePayment_one_subject" CHECK (num_nonnulls("quotationId", "proformaId") = 1);
CREATE INDEX "OnlinePayment_proformaId_createdAt_idx" ON "OnlinePayment"("proformaId", "createdAt");
-- "OnlinePayment_one_running" on ("quotationId", "livemode") stays: NULLs are distinct in a unique
-- index, so proforma rows never collide there. Proformas get their own.
CREATE UNIQUE INDEX "OnlinePayment_one_running_proforma" ON "OnlinePayment"("proformaId", "livemode")
  WHERE "status" IN ('OPEN', 'PROCESSING');

-- As before, with "proformaId" in the fixed list. The trigger itself does not change.
CREATE OR REPLACE FUNCTION "online_payment_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'online payments cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."companyId" IS DISTINCT FROM OLD."companyId"
     OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
     OR NEW."proformaId" IS DISTINCT FROM OLD."proformaId"
     OR NEW."gateway" IS DISTINCT FROM OLD."gateway"
     OR NEW."livemode" IS DISTINCT FROM OLD."livemode"
     OR NEW."amount" IS DISTINCT FROM OLD."amount"
     OR NEW."currency" IS DISTINCT FROM OLD."currency"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'online payment % identity and amount are fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."providerSessionId" IS NOT NULL AND NEW."providerSessionId" IS DISTINCT FROM OLD."providerSessionId" THEN
    RAISE EXCEPTION 'online payment % provider session is fixed once set', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" = 'PAID' AND (
       NEW."status" IS DISTINCT FROM OLD."status"
    OR NEW."paidAt" IS DISTINCT FROM OLD."paidAt"
    OR NEW."receivedAmount" IS DISTINCT FROM OLD."receivedAmount"
    OR NEW."receivedCurrency" IS DISTINCT FROM OLD."receivedCurrency"
    OR NEW."providerPaymentId" IS DISTINCT FROM OLD."providerPaymentId") THEN
    RAISE EXCEPTION 'online payment % is paid and fixed', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
