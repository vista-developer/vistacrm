-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "billingCycleId" UUID,
    "source" "PaymentSource" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "paidOn" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "proformaId" UUID,
    "quotationId" UUID,
    "onlinePaymentId" UUID,
    "testMode" BOOLEAN NOT NULL DEFAULT false,
    "proofStorageKey" TEXT,
    "proofFileName" TEXT,
    "proofMimeType" TEXT,
    "proofSize" INTEGER,
    "recordedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "voidedById" UUID,
    "voidReason" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxInvoice" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "billingCycleId" UUID NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "vatAmount" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "source" "TaxInvoiceSource" NOT NULL DEFAULT 'MANUAL_TALLY',
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(3),
    "sentById" UUID,
    "voidedAt" TIMESTAMPTZ(3),
    "voidedById" UUID,
    "voidReason" TEXT,

    CONSTRAINT "TaxInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_onlinePaymentId_key" ON "Payment"("onlinePaymentId");
CREATE UNIQUE INDEX "Payment_proofStorageKey_key" ON "Payment"("proofStorageKey");
CREATE INDEX "Payment_companyId_paidOn_idx" ON "Payment"("companyId", "paidOn");
CREATE INDEX "Payment_billingCycleId_idx" ON "Payment"("billingCycleId");
CREATE INDEX "Payment_dealId_idx" ON "Payment"("dealId");
CREATE INDEX "Payment_proformaId_idx" ON "Payment"("proformaId");
CREATE INDEX "Payment_quotationId_idx" ON "Payment"("quotationId");
CREATE INDEX "Payment_recordedById_idx" ON "Payment"("recordedById");
CREATE INDEX "Payment_voidedById_idx" ON "Payment"("voidedById");
CREATE UNIQUE INDEX "TaxInvoice_storageKey_key" ON "TaxInvoice"("storageKey");
CREATE INDEX "TaxInvoice_billingCycleId_idx" ON "TaxInvoice"("billingCycleId");
CREATE INDEX "TaxInvoice_companyId_issueDate_idx" ON "TaxInvoice"("companyId", "issueDate");
CREATE INDEX "TaxInvoice_uploadedById_idx" ON "TaxInvoice"("uploadedById");
CREATE INDEX "TaxInvoice_sentById_idx" ON "TaxInvoice"("sentById");
CREATE INDEX "TaxInvoice_voidedById_idx" ON "TaxInvoice"("voidedById");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "BillingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_proformaId_fkey" FOREIGN KEY ("proformaId") REFERENCES "ProformaInvoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_onlinePaymentId_fkey" FOREIGN KEY ("onlinePaymentId") REFERENCES "OnlinePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_billingCycleId_fkey" FOREIGN KEY ("billingCycleId") REFERENCES "BillingCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TaxInvoice" ADD CONSTRAINT "TaxInvoice_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Raw SQL: CHECK constraints (every branch tests IS NOT NULL before comparing, so none evaluates to NULL).
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount" CHECK ("amount" > 0 AND "currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "Payment_source" CHECK (
    ("source" = 'MANUAL' AND "billingCycleId" IS NOT NULL AND "recordedById" IS NOT NULL AND "onlinePaymentId" IS NULL)
    OR ("source" = 'PROFORMA_MARK' AND "proformaId" IS NOT NULL AND "recordedById" IS NOT NULL AND "onlinePaymentId" IS NULL)
    OR ("source" = 'ONLINE' AND "onlinePaymentId" IS NOT NULL AND "method" = 'CARD' AND "recordedById" IS NULL
        AND num_nonnulls("proformaId", "quotationId") = 1)),
  ADD CONSTRAINT "Payment_test" CHECK ("testMode" = false OR "source" = 'ONLINE'),
  ADD CONSTRAINT "Payment_proof" CHECK (
    ("proofStorageKey" IS NULL AND "proofFileName" IS NULL AND "proofMimeType" IS NULL AND "proofSize" IS NULL)
    OR ("proofStorageKey" IS NOT NULL AND "proofFileName" IS NOT NULL AND "proofMimeType" IS NOT NULL
        AND "proofSize" IS NOT NULL AND "proofSize" BETWEEN 1 AND 10485760)),
  ADD CONSTRAINT "Payment_void" CHECK (
    ("voidedAt" IS NULL AND "voidedById" IS NULL AND "voidReason" IS NULL)
    OR ("voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL AND "voidReason" IS NOT NULL)),
  ADD CONSTRAINT "Payment_attached" CHECK ("attachedAt" IS NULL OR "billingCycleId" IS NOT NULL);

-- One live "Mark as paid" per proforma.
CREATE UNIQUE INDEX "Payment_one_live_mark" ON "Payment"("proformaId")
  WHERE "source" = 'PROFORMA_MARK' AND "voidedAt" IS NULL;

ALTER TABLE "TaxInvoice"
  ADD CONSTRAINT "TaxInvoice_amounts" CHECK ("subtotal" >= 0 AND "vatAmount" >= 0 AND "total" = "subtotal" + "vatAmount"),
  ADD CONSTRAINT "TaxInvoice_number" CHECK (length(btrim("invoiceNumber")) BETWEEN 1 AND 50),
  ADD CONSTRAINT "TaxInvoice_file" CHECK ("mimeType" = 'application/pdf' AND "size" BETWEEN 1 AND 10485760),
  ADD CONSTRAINT "TaxInvoice_void" CHECK (
    ("voidedAt" IS NULL AND "voidedById" IS NULL AND "voidReason" IS NULL)
    OR ("voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL AND "voidReason" IS NOT NULL));

-- One live tax invoice number per company, ignoring case.
CREATE UNIQUE INDEX "TaxInvoice_one_number" ON "TaxInvoice"("companyId", lower("invoiceNumber"))
  WHERE "voidedAt" IS NULL;

-- A period's status must agree with what was paid (a waived period may hold any paid amount).
ALTER TABLE "BillingCycle"
  ADD CONSTRAINT "BillingCycle_status_paid" CHECK (
    ("status" = 'UNPAID' AND "paidAmount" = 0)
    OR ("status" = 'PARTIAL' AND "paidAmount" > 0 AND "paidAmount" < "amount")
    OR ("status" = 'PAID' AND "paidAmount" = "amount")
    OR "status" = 'WAIVED');

-- Payment is append-only: no delete; later writes only attach a waiting payment to its period once and
-- void it once. Every other column stays as inserted.
CREATE FUNCTION "payment_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payment rows cannot be deleted';
  END IF;
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'Payment rows cannot be truncated';
  END IF;
  IF (NEW."id", NEW."companyId", NEW."dealId", NEW."source", NEW."amount", NEW."currency", NEW."paidOn",
      NEW."method", NEW."reference", NEW."note", NEW."proformaId", NEW."quotationId", NEW."onlinePaymentId",
      NEW."testMode", NEW."proofStorageKey", NEW."proofFileName", NEW."proofMimeType", NEW."proofSize",
      NEW."recordedById", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."companyId", OLD."dealId", OLD."source", OLD."amount", OLD."currency", OLD."paidOn",
      OLD."method", OLD."reference", OLD."note", OLD."proformaId", OLD."quotationId", OLD."onlinePaymentId",
      OLD."testMode", OLD."proofStorageKey", OLD."proofFileName", OLD."proofMimeType", OLD."proofSize",
      OLD."recordedById", OLD."createdAt") THEN
    RAISE EXCEPTION 'Payment rows cannot be changed';
  END IF;
  -- The period and attach time may go from null to a value, once.
  IF OLD."billingCycleId" IS NOT NULL AND NEW."billingCycleId" IS DISTINCT FROM OLD."billingCycleId" THEN
    RAISE EXCEPTION 'A payment period cannot be changed';
  END IF;
  IF OLD."attachedAt" IS NOT NULL AND NEW."attachedAt" IS DISTINCT FROM OLD."attachedAt" THEN
    RAISE EXCEPTION 'A payment attach time cannot be changed';
  END IF;
  -- The void columns may go from null to set, once.
  IF OLD."voidedAt" IS NOT NULL AND (NEW."voidedAt", NEW."voidedById", NEW."voidReason")
     IS DISTINCT FROM (OLD."voidedAt", OLD."voidedById", OLD."voidReason") THEN
    RAISE EXCEPTION 'A payment can be removed only once';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Payment_guard" BEFORE UPDATE OR DELETE ON "Payment"
  FOR EACH ROW EXECUTE FUNCTION "payment_guard"();
CREATE TRIGGER "Payment_no_truncate" BEFORE TRUNCATE ON "Payment"
  FOR EACH STATEMENT EXECUTE FUNCTION "payment_guard"();

-- TaxInvoice: no delete; only the send columns and (once) the void columns may change.
CREATE FUNCTION "tax_invoice_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Tax invoice rows cannot be deleted';
  END IF;
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'Tax invoice rows cannot be truncated';
  END IF;
  IF (NEW."id", NEW."companyId", NEW."billingCycleId", NEW."invoiceNumber", NEW."issueDate", NEW."currency",
      NEW."subtotal", NEW."vatAmount", NEW."total", NEW."source", NEW."storageKey", NEW."fileName",
      NEW."mimeType", NEW."size", NEW."uploadedById", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."companyId", OLD."billingCycleId", OLD."invoiceNumber", OLD."issueDate", OLD."currency",
      OLD."subtotal", OLD."vatAmount", OLD."total", OLD."source", OLD."storageKey", OLD."fileName",
      OLD."mimeType", OLD."size", OLD."uploadedById", OLD."createdAt") THEN
    RAISE EXCEPTION 'Tax invoice rows cannot be changed';
  END IF;
  IF OLD."voidedAt" IS NOT NULL AND (NEW."voidedAt", NEW."voidedById", NEW."voidReason")
     IS DISTINCT FROM (OLD."voidedAt", OLD."voidedById", OLD."voidReason") THEN
    RAISE EXCEPTION 'A tax invoice can be voided only once';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "TaxInvoice_guard" BEFORE UPDATE OR DELETE ON "TaxInvoice"
  FOR EACH ROW EXECUTE FUNCTION "tax_invoice_guard"();
CREATE TRIGGER "TaxInvoice_no_truncate" BEFORE TRUNCATE ON "TaxInvoice"
  FOR EACH STATEMENT EXECUTE FUNCTION "tax_invoice_guard"();
