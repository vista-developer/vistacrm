-- Online payments (feature 19b part B, plan section 3.2).
-- Hand-written; applied with migrate deploy.

-- CreateEnum
CREATE TYPE "PaymentGatewayKind" AS ENUM ('STRIPE');

-- CreateEnum
CREATE TYPE "OnlinePaymentStatus" AS ENUM ('OPEN', 'PROCESSING', 'PAID', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OnlinePaymentIssue" AS ENUM ('AMOUNT_MISMATCH', 'DUPLICATE', 'DEAL_CLOSED');

-- AlterEnum. The new value is not used in this migration (PostgreSQL forbids that in the same transaction).
ALTER TYPE "NotificationKind" ADD VALUE 'PAYMENT_RECEIVED';

-- AlterTable. Existing links keep the old behaviour: payment allowed.
ALTER TABLE "QuotationLink" ADD COLUMN "allowPayment" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "OnlinePayment" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "gateway" "PaymentGatewayKind" NOT NULL DEFAULT 'STRIPE',
    "status" "OnlinePaymentStatus" NOT NULL DEFAULT 'OPEN',
    "livemode" BOOLEAN NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "providerSessionId" TEXT,
    "providerPaymentId" TEXT,
    "receivedAmount" DECIMAL(14,2),
    "receivedCurrency" CHAR(3),
    "paidAt" TIMESTAMPTZ(3),
    "issue" "OnlinePaymentIssue",
    "checkedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "OnlinePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OnlinePayment_providerSessionId_key" ON "OnlinePayment"("providerSessionId");

-- CreateIndex
CREATE INDEX "OnlinePayment_quotationId_createdAt_idx" ON "OnlinePayment"("quotationId", "createdAt");

-- CreateIndex
CREATE INDEX "OnlinePayment_companyId_status_idx" ON "OnlinePayment"("companyId", "status");

-- CreateIndex
CREATE INDEX "OnlinePayment_status_checkedAt_idx" ON "OnlinePayment"("status", "checkedAt");

-- AddForeignKey
ALTER TABLE "OnlinePayment" ADD CONSTRAINT "OnlinePayment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlinePayment" ADD CONSTRAINT "OnlinePayment_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- At most one running checkout per quotation and mode. No unique index on PAID: a second payment must
-- be recorded and flagged, never refused.
CREATE UNIQUE INDEX "OnlinePayment_one_running" ON "OnlinePayment"("quotationId", "livemode")
  WHERE "status" IN ('OPEN', 'PROCESSING');

-- Every nullable column is tested with its own IS [NOT] NULL, so no CHECK can evaluate to NULL and pass.
ALTER TABLE "OnlinePayment"
  ADD CONSTRAINT "OnlinePayment_amount" CHECK ("amount" > 0 AND "currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "OnlinePayment_received" CHECK (
    (("receivedAmount" IS NULL) = ("receivedCurrency" IS NULL))
    AND ("receivedAmount" IS NULL OR "receivedAmount" >= 0)
    AND ("receivedCurrency" IS NULL OR "receivedCurrency" ~ '^[A-Z]{3}$')),
  ADD CONSTRAINT "OnlinePayment_paid" CHECK (
    (("status" = 'PAID') = ("paidAt" IS NOT NULL))
    AND (("status" = 'PAID') = ("receivedAmount" IS NOT NULL))
    AND ("issue" IS NULL OR "status" = 'PAID'));

-- A payment attempt is a financial record: never deleted. Identity and money asked for never change;
-- the provider session is set once; once PAID the outcome is fixed. The settle update that sets PAID
-- (status, paidAt, receivedAmount, receivedCurrency, providerPaymentId, issue) passes, because the
-- fixed-after-PAID rules look at OLD.status. EXPIRED and FAILED may still become PAID.
CREATE FUNCTION "online_payment_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'online payments cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."id" IS DISTINCT FROM OLD."id"
     OR NEW."companyId" IS DISTINCT FROM OLD."companyId"
     OR NEW."quotationId" IS DISTINCT FROM OLD."quotationId"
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
CREATE TRIGGER "OnlinePayment_guard" BEFORE UPDATE OR DELETE ON "OnlinePayment"
  FOR EACH ROW EXECUTE FUNCTION "online_payment_guard"();
